from flask import Blueprint, jsonify, request
from sqlalchemy import or_
from app.extensions import db
from app.models import Order
from app.routes.admin_auth import admin_required

admin_orders_bp = Blueprint("admin_orders", __name__, url_prefix="/api/admin")

VALID_ADMIN_ORDER_STATUSES = (
    "pending_payment",
    "paid",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
)


@admin_orders_bp.get("/orders")
@admin_required
def list_admin_orders():
    query = db.session.query(Order)

    status = (request.args.get("status") or "").strip().lower()
    if status and status != "all":
        if status not in VALID_ADMIN_ORDER_STATUSES:
            return jsonify({"error": "Invalid order status filter."}), 400
        query = query.filter(Order.status == status)

    search = (request.args.get("q") or request.args.get("search") or "").strip()
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(
                Order.order_code.ilike(pattern),
                Order.recipient_name.ilike(pattern),
                Order.recipient_phone.ilike(pattern),
                Order.recipient_email.ilike(pattern),
                Order.shipping_address.ilike(pattern),
            )
        )

    orders = query.order_by(Order.created_at.desc(), Order.id.desc()).all()
    return jsonify({"orders": [order.to_dict() for order in orders], "total": len(orders)}), 200


@admin_orders_bp.get("/orders/<string:order_code>")
@admin_required
def get_admin_order(order_code: str):
    order = db.session.query(Order).filter_by(order_code=order_code).first()
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    return jsonify({"order": order.to_dict()}), 200


@admin_orders_bp.patch("/orders/<string:order_code>/status")
@admin_required
def update_admin_order_status(order_code: str):
    order = db.session.query(Order).filter_by(order_code=order_code).first()
    if order is None:
        return jsonify({"error": "Order not found"}), 404

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    new_status = str(payload.get("status") or "").strip().lower()
    if new_status not in VALID_ADMIN_ORDER_STATUSES:
        return (
            jsonify(
                {
                    "error": (
                        "Invalid status. Allowed values: "
                        + ", ".join(VALID_ADMIN_ORDER_STATUSES)
                    )
                }
            ),
            400,
        )

    order.status = new_status
    db.session.commit()
    return jsonify({"order": order.to_dict()}), 200
