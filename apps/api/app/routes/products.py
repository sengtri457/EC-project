from flask import Blueprint, jsonify, request
from sqlalchemy import and_, or_
from sqlalchemy.orm import aliased, selectinload
from app.extensions import db
from app.models import Capsule, Category, Product
from app.services.orders import expire_stale_khqr_orders
from app.services.pagination import paginate_query

products_bp = Blueprint("products", __name__, url_prefix="/api")


def _product_eager_options():
    return (
        selectinload(Product.category_rel).selectinload(Category.parent),
        selectinload(Product.capsule),
        selectinload(Product.size_rows),
    )


@products_bp.get("/products")
def list_products():
    cat_alias = aliased(Category)
    parent_alias = aliased(Category)

    query = (
        db.session.query(Product)
        .options(*_product_eager_options())
        .outerjoin(cat_alias, Product.category_id == cat_alias.id)
        .outerjoin(parent_alias, cat_alias.parent_id == parent_alias.id)
        .filter(Product.status == "active")
    )

    search = (request.args.get("q") or request.args.get("search") or "").strip()
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(
                Product.title.ilike(pattern),
                Product.description.ilike(pattern),
                Product.fabric.ilike(pattern),
                cat_alias.name.ilike(pattern),
                cat_alias.slug.ilike(pattern),
                parent_alias.name.ilike(pattern),
                parent_alias.slug.ilike(pattern),
            )
        )

    audience = (request.args.get("audience") or "").strip().lower()
    if audience and audience != "all":
        query = query.filter(
            or_(Product.audience == audience, Product.audience == "unisex")
        )

    dept = (request.args.get("dept") or request.args.get("department") or "").strip().lower()
    if dept and dept != "all":
        query = query.filter(
            or_(
                parent_alias.slug == dept,
                and_(cat_alias.parent_id.is_(None), cat_alias.slug == dept),
            )
        )

    subcategory = (request.args.get("subcategory") or "").strip().lower()
    if subcategory and subcategory != "all":
        query = query.filter(
            and_(cat_alias.parent_id.is_not(None), cat_alias.slug == subcategory)
        )

    capsule_slug = (request.args.get("capsule") or "").strip().lower()
    if capsule_slug and capsule_slug != "all":
        query = query.join(Capsule, Product.capsule_id == Capsule.id).filter(
            Capsule.slug == capsule_slug
        )

    sort = (request.args.get("sort") or "").strip().lower()
    if sort == "price-asc":
        query = query.order_by(Product.price.asc(), Product.id.asc())
    elif sort == "price-desc":
        query = query.order_by(Product.price.desc(), Product.id.asc())
    else:
        query = query.order_by(Product.id.asc())

    try:
        products, meta = paginate_query(query, request.args)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify({"products": [p.to_dict() for p in products], **meta}), 200


@products_bp.get("/products/<int:product_id>")
def get_product(product_id: int):
    product = (
        db.session.query(Product)
        .options(*_product_eager_options())
        .filter(Product.id == product_id, Product.status == "active")
        .first()
    )
    if product is None:
        return jsonify({"error": "Product not found"}), 404
    return jsonify({"product": product.to_dict()}), 200


@products_bp.get("/capsules")
def list_capsules():
    capsules = (
        db.session.query(Capsule)
        .order_by(Capsule.sort_order.asc(), Capsule.id.asc())
        .all()
    )
    active_products = (
        db.session.query(Product)
        .options(*_product_eager_options())
        .filter(Product.status == "active", Product.capsule_id.is_not(None))
        .order_by(Product.id.asc())
        .all()
    )

    products_by_capsule: dict[int, list[Product]] = {}
    for product in active_products:
        products_by_capsule.setdefault(product.capsule_id, []).append(product)

    payload = []
    for cap in capsules:
        cap_products = products_by_capsule.get(cap.id, [])
        payload.append(
            {
                "capsule": {
                    "id": cap.slug,
                    "dbId": cap.id,
                    "slug": cap.slug,
                    "name": cap.name,
                    "subtitle": cap.subtitle or "",
                    "badge": cap.badge or "",
                    "sortOrder": cap.sort_order,
                    "productIds": [p.id for p in cap_products],
                },
                "products": [p.to_dict() for p in cap_products],
            }
        )

    return jsonify({"capsules": payload}), 200


@products_bp.post("/cart/validate")
def validate_cart():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        return jsonify({"error": "items must be a list"}), 400

    expire_stale_khqr_orders()
    raw_items = payload["items"]

    product_ids = sorted(
        {
            item["productId"]
            for item in raw_items
            if isinstance(item, dict)
            and isinstance(item.get("productId"), int)
            and not isinstance(item.get("productId"), bool)
        }
    )

    products_by_id: dict[int, Product] = {}
    if product_ids:
        products = (
            db.session.query(Product)
            .options(selectinload(Product.size_rows))
            .filter(Product.id.in_(product_ids))
            .all()
        )
        products_by_id = {p.id: p for p in products}

    results = []
    for entry in raw_items:
        if not isinstance(entry, dict):
            results.append(
                {
                    "productId": None,
                    "size": None,
                    "available": False,
                    "reason": "missing",
                    "livePrice": None,
                    "availableStock": 0,
                    "title": None,
                }
            )
            continue

        product_id = entry.get("productId")
        raw_size = entry.get("size")
        requested_size = (
            str(raw_size).strip() if isinstance(raw_size, str) and raw_size.strip() else None
        )
        quantity = entry.get("quantity")

        if (
            not isinstance(product_id, int)
            or isinstance(product_id, bool)
            or product_id not in products_by_id
        ):
            results.append(
                {
                    "productId": product_id if isinstance(product_id, int) else None,
                    "size": requested_size,
                    "available": False,
                    "reason": "missing",
                    "livePrice": None,
                    "availableStock": 0,
                    "title": None,
                }
            )
            continue

        product = products_by_id[product_id]
        live_price = float(product.price)

        if product.status != "active":
            results.append(
                {
                    "productId": product.id,
                    "size": requested_size,
                    "available": False,
                    "reason": "inactive",
                    "livePrice": live_price,
                    "availableStock": 0,
                    "title": product.title,
                }
            )
            continue

        if (
            not isinstance(quantity, int)
            or isinstance(quantity, bool)
            or quantity <= 0
        ):
            results.append(
                {
                    "productId": product.id,
                    "size": requested_size,
                    "available": False,
                    "reason": "invalid_quantity",
                    "livePrice": live_price,
                    "availableStock": product.stock,
                    "title": product.title,
                }
            )
            continue

        size_rows = product.size_rows or []
        if size_rows:
            if not requested_size:
                results.append(
                    {
                        "productId": product.id,
                        "size": None,
                        "available": False,
                        "reason": "invalid_size",
                        "livePrice": live_price,
                        "availableStock": product.stock,
                        "title": product.title,
                    }
                )
                continue

            matched = next(
                (r for r in size_rows if r.size_label.lower() == requested_size.lower()),
                None,
            )
            if matched is None:
                results.append(
                    {
                        "productId": product.id,
                        "size": requested_size,
                        "available": False,
                        "reason": "invalid_size",
                        "livePrice": live_price,
                        "availableStock": 0,
                        "title": product.title,
                    }
                )
                continue

            available_stock = min(matched.stock, product.stock)
            if available_stock < quantity:
                results.append(
                    {
                        "productId": product.id,
                        "size": matched.size_label,
                        "available": False,
                        "reason": "insufficient_stock",
                        "livePrice": live_price,
                        "availableStock": available_stock,
                        "title": product.title,
                    }
                )
                continue

            results.append(
                {
                    "productId": product.id,
                    "size": matched.size_label,
                    "available": True,
                    "reason": None,
                    "livePrice": live_price,
                    "availableStock": available_stock,
                    "title": product.title,
                }
            )
            continue

        available_stock = product.stock
        if available_stock < quantity:
            results.append(
                {
                    "productId": product.id,
                    "size": requested_size,
                    "available": False,
                    "reason": "insufficient_stock",
                    "livePrice": live_price,
                    "availableStock": available_stock,
                    "title": product.title,
                }
            )
            continue

        results.append(
            {
                "productId": product.id,
                "size": requested_size,
                "available": True,
                "reason": None,
                "livePrice": live_price,
                "availableStock": available_stock,
                "title": product.title,
            }
        )

    return (
        jsonify({"items": results, "hasIssues": any(not r["available"] for r in results)}),
        200,
    )
