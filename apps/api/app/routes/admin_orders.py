from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import and_, func, or_
from app.extensions import db
from app.models import Order, Payment
from app.routes.admin_auth import admin_required
from app.services.notifications import emit_order_status_signal
from app.services.orders import (
    OrderValidationError,
    VALID_ORDER_STATUSES,
    expire_stale_khqr_orders,
    update_order_status,
)
from app.services.pagination import paginate_query

admin_orders_bp = Blueprint("admin_orders", __name__, url_prefix="/api/admin")

VALID_ADMIN_ORDER_STATUSES = VALID_ORDER_STATUSES


def _summarize_orders(query) -> dict:
    def total_usd(filtered) -> float:
        return float(
            filtered.with_entities(func.coalesce(func.sum(Order.total), 0)).scalar()
        )

    paid = query.filter(
        Order.status != "cancelled",
        Order.payments.any(Payment.status == "paid"),
    )
    unpaid_cod = query.filter(
        Order.status.in_(("processing", "shipped")),
        Order.payments.any(and_(Payment.method == "cod", Payment.status == "pending")),
    )
    return {
        "pendingPayment": query.filter(Order.status == "pending_payment").count(),
        "paidRevenue": total_usd(paid),
        "unpaidCodTotal": total_usd(unpaid_cod),
        "unpaidCodCount": unpaid_cod.count(),
    }


@admin_orders_bp.get("/orders")
@admin_required
def list_admin_orders():
    expire_stale_khqr_orders()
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

    summary = _summarize_orders(query)
    query = query.order_by(Order.created_at.desc(), Order.id.desc())
    try:
        orders, meta = paginate_query(query, request.args)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return (
        jsonify(
            {
                "orders": [order.to_dict() for order in orders],
                "summary": summary,
                **meta,
            }
        ),
        200,
    )


@admin_orders_bp.get("/orders/<string:order_code>")
@admin_required
def get_admin_order(order_code: str):
    expire_stale_khqr_orders()
    order = db.session.query(Order).filter_by(order_code=order_code).first()
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    return jsonify({"order": order.to_dict(include_receipt_token=True)}), 200


@admin_orders_bp.patch("/orders/<string:order_code>/status")
@admin_required
def update_admin_order_status(order_code: str):
    expire_stale_khqr_orders()
    query = db.session.query(Order).filter_by(order_code=order_code)
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update()
    order = query.first()
    if order is None:
        return jsonify({"error": "Order not found"}), 404

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    try:
        updated = update_order_status(order, str(payload.get("status") or ""))
    except OrderValidationError as exc:
        db.session.rollback()
        return jsonify({"error": exc.message}), exc.status_code

    emit_order_status_signal(updated, current_app.config)
    return jsonify({"order": updated.to_dict(include_receipt_token=True)}), 200
