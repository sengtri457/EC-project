import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from flask import Blueprint, jsonify, request
from sqlalchemy import or_
from sqlalchemy.orm import selectinload
from app.extensions import db
from app.models import Capsule, Category, Product, ProductSize
from app.models.product import distribute_stock_across_sizes
from app.routes.admin_auth import admin_required
from app.services.pagination import paginate_query

admin_products_bp = Blueprint("admin_products", __name__, url_prefix="/api/admin")

VALID_PRODUCT_STATUSES = ("active", "inactive")
VALID_AUDIENCES = ("men", "women", "kids", "unisex")
# Upper bound of the Numeric(10, 2) price column.
MAX_PRICE = Decimal("99999999.99")
LOW_STOCK_THRESHOLD = 5
NON_ALNUM_PATTERN = re.compile(r"[^a-z0-9]+")


def _product_eager_options():
    return (
        selectinload(Product.category_rel).selectinload(Category.parent),
        selectinload(Product.capsule),
        selectinload(Product.size_rows),
    )


def _slugify(value: str) -> str:
    slug = NON_ALNUM_PATTERN.sub("-", value.lower()).strip("-")
    return slug[:160] or "product"


def _generate_unique_slug(source: str, exclude_id: int | None = None) -> str:
    base = _slugify(source)
    candidate = base
    suffix = 2
    while True:
        query = db.session.query(Product.id).filter(Product.slug == candidate)
        if exclude_id is not None:
            query = query.filter(Product.id != exclude_id)
        if query.first() is None:
            return candidate
        candidate = f"{base[:155]}-{suffix}"
        suffix += 1


def _validate_image_url(value) -> str:
    url = str(value or "").strip()
    if not url:
        raise ValueError("Image URL is required.")
    if not (url.startswith("/") or url.startswith("http://") or url.startswith("https://")):
        raise ValueError("Image URL must start with '/', 'http://', or 'https://'.")
    return url[:1024]


def _parse_price(value) -> Decimal:
    if isinstance(value, bool) or value is None or str(value).strip() == "":
        raise ValueError("Price is required.")
    try:
        price = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError) as exc:
        raise ValueError("Price must be a valid number.") from exc
    if not price.is_finite():
        raise ValueError("Price must be a valid number.")
    if price <= 0:
        raise ValueError("Price must be greater than zero.")
    if price > MAX_PRICE:
        raise ValueError(f"Price must be {MAX_PRICE} or less.")
    return price


def _parse_stock(value) -> int:
    if isinstance(value, bool) or value is None or str(value).strip() == "":
        raise ValueError("Stock quantity is required.")
    if isinstance(value, int):
        stock = value
    elif isinstance(value, str) and value.strip().lstrip("-").isdigit():
        stock = int(value.strip())
    else:
        raise ValueError("Stock quantity must be an integer.")
    if stock < 0:
        raise ValueError("Stock quantity must be zero or greater.")
    return stock


def _parse_status(value) -> str:
    status = str(value or "active").strip().lower()
    if status not in VALID_PRODUCT_STATUSES:
        raise ValueError("Status must be 'active' or 'inactive'.")
    return status


def _parse_audience(value) -> str:
    audience = str(value or "unisex").strip().lower()
    if audience not in VALID_AUDIENCES:
        raise ValueError("Audience must be one of: " + ", ".join(VALID_AUDIENCES) + ".")
    return audience


def _parse_sizes(value) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError("Sizes must be a list of labels.")
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in value:
        label = str(raw).strip()[:20]
        if not label:
            continue
        # Checkout matches sizes case-insensitively, so "M" and "m" cannot coexist.
        key = label.casefold()
        if key in seen:
            raise ValueError(f"Duplicate size '{label}'. Size labels ignore letter case.")
        seen.add(key)
        cleaned.append(label)
    return cleaned


def _parse_size_stock(value, sizes: list[str]) -> dict[str, int] | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError("sizeStock must be an object mapping size labels to integers.")
    result: dict[str, int] = {}
    for label in sizes:
        raw_qty = value.get(label, 0)
        result[label] = _parse_stock(raw_qty)
    return result


def _resolve_category_id(payload: dict, *, provided_only: bool = False):
    if "categoryId" in payload or "category_id" in payload:
        raw_id = payload.get("categoryId", payload.get("category_id"))
        if raw_id in (None, ""):
            return True, None
        if isinstance(raw_id, bool) or not isinstance(raw_id, int):
            raise ValueError("categoryId must be an integer.")
        cat = db.session.get(Category, raw_id)
        if cat is None:
            raise ValueError(f"Category {raw_id} not found.")
        return True, cat.id

    if "subcategory" in payload:
        raw_sub = payload.get("subcategory")
        subcategory = str(raw_sub or "").strip().lower()
        if subcategory:
            cat = (
                db.session.query(Category)
                .filter(Category.slug == subcategory, Category.parent_id.is_not(None))
                .first()
            )
            if cat is None:
                cat = db.session.query(Category).filter(Category.slug == subcategory).first()
            if cat is None:
                raise ValueError(f"Subcategory '{subcategory}' not found.")
            return True, cat.id
        if raw_sub in (None, ""):
            return True, None

    if "department" in payload:
        raw_dept = payload.get("department")
        department = str(raw_dept or "").strip().lower()
        if department:
            cat = (
                db.session.query(Category)
                .filter(Category.slug == department, Category.parent_id.is_(None))
                .first()
            )
            if cat is None:
                raise ValueError(f"Department '{department}' not found.")
            return True, cat.id
        if raw_dept in (None, ""):
            return True, None

    if "category" in payload:
        raw_cat = payload.get("category")
        category_val = str(raw_cat or "").strip()
        if category_val:
            cat = (
                db.session.query(Category)
                .filter(
                    or_(
                        Category.name.ilike(category_val),
                        Category.slug == category_val.lower(),
                    )
                )
                .first()
            )
            if cat is None:
                raise ValueError(f"Category '{category_val}' not found.")
            return True, cat.id
        if raw_cat in (None, ""):
            return True, None

    if provided_only:
        return False, None
    return True, None


def _resolve_capsule_id(payload: dict):
    if "capsuleId" not in payload and "capsule_id" not in payload:
        return False, None
    raw_val = payload.get("capsuleId", payload.get("capsule_id"))
    if raw_val in (None, ""):
        return True, None
    if isinstance(raw_val, bool):
        raise ValueError("Invalid capsuleId.")
    if isinstance(raw_val, int):
        cap = db.session.get(Capsule, raw_val)
    else:
        slug = str(raw_val).strip().lower()
        cap = db.session.query(Capsule).filter_by(slug=slug).first()
    if cap is None:
        raise ValueError(f"Capsule '{raw_val}' not found.")
    return True, cap.id


def _load_product(product_id: int) -> Product | None:
    return (
        db.session.query(Product)
        .options(*_product_eager_options())
        .filter(Product.id == product_id)
        .first()
    )


@admin_products_bp.get("/taxonomies")
@admin_required
def list_admin_taxonomies():
    categories = (
        db.session.query(Category)
        .options(selectinload(Category.parent))
        .order_by(Category.parent_id.is_not(None), Category.parent_id.asc(), Category.id.asc())
        .all()
    )
    capsules = (
        db.session.query(Capsule)
        .order_by(Capsule.sort_order.asc(), Capsule.id.asc())
        .all()
    )
    return (
        jsonify(
            {
                "categories": [
                    {
                        **cat.to_dict(),
                        "parentSlug": cat.parent.slug if cat.parent is not None else None,
                    }
                    for cat in categories
                ],
                "capsules": [cap.to_dict() for cap in capsules],
            }
        ),
        200,
    )


@admin_products_bp.get("/products")
@admin_required
def list_admin_products():
    query = db.session.query(Product).options(*_product_eager_options())

    search = (request.args.get("q") or request.args.get("search") or "").strip()
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(
                Product.title.ilike(pattern),
                Product.description.ilike(pattern),
                Product.slug.ilike(pattern),
            )
        )

    status = (request.args.get("status") or "").strip().lower()
    if status in VALID_PRODUCT_STATUSES:
        query = query.filter(Product.status == status)

    active_count = query.filter(Product.status == "active").count()
    summary = {
        "active": active_count,
        "inactive": query.count() - active_count,
        "lowStock": query.filter(Product.stock <= LOW_STOCK_THRESHOLD).count(),
    }

    sort = (request.args.get("sort") or "").strip().lower()
    if sort == "id-asc":
        query = query.order_by(Product.id.asc())
    else:
        query = query.order_by(Product.id.desc())

    try:
        products, meta = paginate_query(query, request.args)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return (
        jsonify(
            {
                "products": [p.to_dict() for p in products],
                "summary": summary,
                **meta,
            }
        ),
        200,
    )


@admin_products_bp.post("/products")
@admin_required
def create_admin_product():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    title = str(payload.get("title") or payload.get("name") or "").strip()
    if not title:
        return jsonify({"error": "Product name is required."}), 400

    description = str(payload.get("description") or "").strip()
    if not description:
        return jsonify({"error": "Product description is required."}), 400

    try:
        price = _parse_price(payload.get("price"))
        stock = _parse_stock(payload.get("stock"))
        image_url = _validate_image_url(payload.get("image_url") or payload.get("thumbnail"))
        status = _parse_status(payload.get("status", "active"))
        audience = _parse_audience(payload.get("audience"))
        sizes = _parse_sizes(payload.get("sizes"))
        size_stock_map = _parse_size_stock(payload.get("sizeStock"), sizes) if sizes else None
        _, category_id = _resolve_category_id(payload, provided_only=False)
        _, capsule_id = _resolve_capsule_id(payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    raw_slug = str(payload.get("slug") or "").strip()
    slug = _generate_unique_slug(raw_slug or title)

    if size_stock_map is not None:
        allocations = [size_stock_map[label] for label in sizes]
        stock = sum(allocations)
    else:
        allocations = distribute_stock_across_sizes(stock, len(sizes))

    product = Product(
        slug=slug,
        title=title[:200],
        description=description,
        price=price,
        stock=stock,
        image_url=image_url,
        status=status,
        category_id=category_id,
        capsule_id=capsule_id,
        audience=audience,
        fabric=(str(payload.get("fabric") or "").strip()[:160] or None),
        image_width=payload.get("imageWidth") if isinstance(payload.get("imageWidth"), int) else None,
        image_height=payload.get("imageHeight") if isinstance(payload.get("imageHeight"), int) else None,
    )
    for idx, (label, qty) in enumerate(zip(sizes, allocations)):
        product.size_rows.append(
            ProductSize(size_label=label, stock=qty, sort_order=idx)
        )

    db.session.add(product)
    db.session.commit()
    return jsonify({"product": _load_product(product.id).to_dict()}), 201


@admin_products_bp.get("/products/<int:product_id>")
@admin_required
def get_admin_product(product_id: int):
    product = _load_product(product_id)
    if product is None:
        return jsonify({"error": "Product not found"}), 404
    return jsonify({"product": product.to_dict()}), 200


@admin_products_bp.put("/products/<int:product_id>")
@admin_required
def update_admin_product(product_id: int):
    product = _load_product(product_id)
    if product is None:
        return jsonify({"error": "Product not found"}), 404

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    try:
        if "title" in payload or "name" in payload:
            title = str(payload.get("title") if "title" in payload else payload.get("name") or "").strip()
            if not title:
                raise ValueError("Product name cannot be empty.")
            product.title = title[:200]

        if "description" in payload:
            description = str(payload.get("description") or "").strip()
            if not description:
                raise ValueError("Product description cannot be empty.")
            product.description = description

        if "price" in payload:
            product.price = _parse_price(payload.get("price"))

        if "stock" in payload:
            product.stock = _parse_stock(payload.get("stock"))

        if "image_url" in payload or "thumbnail" in payload:
            raw_img = payload.get("image_url") if "image_url" in payload else payload.get("thumbnail")
            product.image_url = _validate_image_url(raw_img)

        if "status" in payload:
            product.status = _parse_status(payload.get("status"))

        if "slug" in payload and str(payload.get("slug") or "").strip():
            product.slug = _generate_unique_slug(str(payload["slug"]).strip(), exclude_id=product.id)

        if "audience" in payload:
            product.audience = _parse_audience(payload.get("audience"))

        if "fabric" in payload:
            fab = str(payload.get("fabric") or "").strip()[:160]
            product.fabric = fab or None

        cat_changed, category_id = _resolve_category_id(payload, provided_only=True)
        if cat_changed:
            product.category_id = category_id

        cap_changed, capsule_id = _resolve_capsule_id(payload)
        if cap_changed:
            product.capsule_id = capsule_id

        if "sizes" in payload or "sizeStock" in payload:
            existing_stock_by_label = {
                row.size_label: row.stock for row in product.size_rows
            }
            if "sizes" in payload:
                sizes = _parse_sizes(payload.get("sizes"))
            else:
                sizes = [row.size_label for row in product.size_rows]

            size_stock_map = (
                _parse_size_stock(payload.get("sizeStock"), sizes)
                if "sizeStock" in payload and sizes
                else None
            )

            if size_stock_map is not None:
                allocations = [size_stock_map[label] for label in sizes]
                product.stock = sum(allocations)
            elif sizes and set(sizes) == set(existing_stock_by_label.keys()) and "stock" not in payload:
                allocations = [existing_stock_by_label[label] for label in sizes]
            else:
                allocations = distribute_stock_across_sizes(product.stock, len(sizes))

            # Flush deletions first so replacing labels never trips uq_product_sizes_product_label.
            product.size_rows.clear()
            db.session.flush()
            for idx, (label, qty) in enumerate(zip(sizes, allocations)):
                product.size_rows.append(
                    ProductSize(size_label=label, stock=qty, sort_order=idx)
                )
        elif "stock" in payload and product.size_rows:
            allocations = distribute_stock_across_sizes(
                product.stock, len(product.size_rows)
            )
            for row, qty in zip(product.size_rows, allocations):
                row.stock = qty
    except ValueError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 400

    db.session.commit()
    return jsonify({"product": _load_product(product.id).to_dict()}), 200


@admin_products_bp.delete("/products/<int:product_id>")
@admin_required
def delete_admin_product(product_id: int):
    product = db.session.get(Product, product_id)
    if product is None:
        return jsonify({"error": "Product not found"}), 404

    db.session.delete(product)
    db.session.commit()
    return jsonify({"deleted": True, "id": product_id}), 200
