from flask import Blueprint, jsonify, request
from sqlalchemy import and_, or_
from sqlalchemy.orm import aliased, selectinload
from app.extensions import db
from app.models import Capsule, Category, Product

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

    products = query.all()
    return jsonify({"products": [p.to_dict() for p in products], "total": len(products)}), 200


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
