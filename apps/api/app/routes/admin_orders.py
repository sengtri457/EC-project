from datetime import date, datetime, timedelta, timezone
from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import and_, func, or_
from app.extensions import db
from app.models import Order, Payment
from app.routes.admin_auth import admin_required
from app.services.notifications import emit_order_status_signal
from app.services.orders import (
    OrderValidationError,
    VALID_ORDER_STATUSES,
    VALID_PAYMENT_METHODS,
    expire_stale_khqr_orders,
    update_order_status,
)
from app.services.pagination import paginate_query

admin_orders_bp = Blueprint("admin_orders", __name__, url_prefix="/api/admin")

VALID_ADMIN_ORDER_STATUSES = VALID_ORDER_STATUSES
PHNOM_PENH_TZ = timezone(timedelta(hours=7))


def _parse_iso_date(raw_value: str, field_name: str) -> date:
    if len(raw_value) != 10:
        raise ValueError(f"Invalid {field_name} format. Expected YYYY-MM-DD.")
    try:
        return date.fromisoformat(raw_value)
    except ValueError as exc:
        raise ValueError(f"Invalid {field_name} format. Expected YYYY-MM-DD.") from exc


def _for_db_timestamp(dt: datetime) -> datetime:
    if db.engine.dialect.name == "sqlite":
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt.astimezone(timezone.utc)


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


def _count_orders_by_status(base_query) -> dict[str, int]:
    counts: dict[str, int] = {status: 0 for status in VALID_ADMIN_ORDER_STATUSES}
    rows = (
        base_query.with_entities(Order.status, func.count(Order.id))
        .group_by(Order.status)
        .all()
    )
    for status, count in rows:
        if status in counts:
            counts[status] = int(count)
    counts["all"] = sum(counts.values())
    return counts


@admin_orders_bp.get("/orders")
@admin_required
def list_admin_orders():
    expire_stale_khqr_orders()
    query = db.session.query(Order)

    payment_method = (request.args.get("payment_method") or "").strip().lower()
    if payment_method and payment_method != "all":
        if payment_method not in VALID_PAYMENT_METHODS:
            return jsonify({"error": "Invalid payment method filter."}), 400
        query = query.filter(Order.payments.any(Payment.method == payment_method))

    raw_date_from = (request.args.get("date_from") or "").strip()
    raw_date_to = (request.args.get("date_to") or "").strip()
    try:
        parsed_from = _parse_iso_date(raw_date_from, "date_from") if raw_date_from else None
        parsed_to = _parse_iso_date(raw_date_to, "date_to") if raw_date_to else None
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if parsed_from is not None and parsed_to is not None and parsed_from > parsed_to:
        return jsonify({"error": "date_from cannot be after date_to."}), 400

    if parsed_from is not None:
        start_utc = datetime(
            parsed_from.year,
            parsed_from.month,
            parsed_from.day,
            0,
            0,
            0,
            tzinfo=PHNOM_PENH_TZ,
        )
        query = query.filter(Order.created_at >= _for_db_timestamp(start_utc))

    if parsed_to is not None:
        end_utc = datetime(
            parsed_to.year,
            parsed_to.month,
            parsed_to.day,
            23,
            59,
            59,
            999999,
            tzinfo=PHNOM_PENH_TZ,
        )
        query = query.filter(Order.created_at <= _for_db_timestamp(end_utc))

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

    status_counts = _count_orders_by_status(query)

    status = (request.args.get("status") or "").strip().lower()
    if status and status != "all":
        if status not in VALID_ADMIN_ORDER_STATUSES:
            return jsonify({"error": "Invalid order status filter."}), 400
        query = query.filter(Order.status == status)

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
                "statusCounts": status_counts,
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
