import secrets
import time
from datetime import datetime, timezone
from flask import Blueprint, current_app, jsonify, request, session
from app.extensions import db
from app.models import AdminUser, Order
from app.routes.customer_auth import (
    _as_utc,
    _is_allowed_origin,
    get_authenticated_customer,
)
from app.services.khqr import check_bakong_payment
from app.services.notifications import emit_order_alert
from app.services.orders import (
    OrderValidationError,
    build_khqr_payload_for_order,
    cancel_customer_order,
    create_order,
    expire_stale_khqr_orders,
    get_order_by_code,
    verify_order_receipt_token,
)
from app.services.phone import phones_match

orders_bp = Blueprint("orders", __name__, url_prefix="/api")

MAX_LOOKUP_ATTEMPTS = 10
LOOKUP_WINDOW_SECONDS = 900
_LOOKUP_ATTEMPTS: dict[str, list[float]] = {}


def _prune_lookup_attempts(client_key: str, now: float) -> list[float]:
    cutoff = now - LOOKUP_WINDOW_SECONDS
    recent = [ts for ts in _LOOKUP_ATTEMPTS.get(client_key, []) if ts >= cutoff]
    if recent:
        _LOOKUP_ATTEMPTS[client_key] = recent
    else:
        _LOOKUP_ATTEMPTS.pop(client_key, None)
    return recent


def _get_order_for_update(order_code: str) -> Order | None:
    query = db.session.query(Order).filter_by(order_code=order_code)
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update()
    return query.first()


def _has_order_access(order) -> bool:
    admin_id = session.get("admin_id")
    if admin_id and db.session.get(AdminUser, admin_id) is not None:
        return True
    customer = get_authenticated_customer()
    if customer is not None and customer.id == order.customer_id:
        if customer.registered_at is None or _as_utc(order.created_at) >= _as_utc(
            customer.registered_at
        ):
            return True
    provided = request.args.get("token") or request.headers.get("X-Receipt-Token")
    return verify_order_receipt_token(order, provided)


@orders_bp.get("/checkout/config")
def get_checkout_config():
    allow_demo_card = bool(current_app.config.get("ALLOW_DEMO_CARD_PAYMENT", False))
    allow_demo_confirm = bool(current_app.config.get("KHQR_ALLOW_DEMO_CONFIRM", False))
    khqr_mode = (
        "live" if (current_app.config.get("BAKONG_API_TOKEN") or "").strip() else "demo"
    )
    return (
        jsonify(
            {
                "allowDemoCard": allow_demo_card,
                "allowDemoAutofill": allow_demo_card or allow_demo_confirm,
                "khqrMode": khqr_mode,
                "allowDemoConfirm": allow_demo_confirm,
                "supportedKhqrCurrencies": ["USD", "KHR"],
            }
        ),
        200,
    )


@orders_bp.post("/orders")
def post_order():
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    payload = request.get_json(silent=True)
    try:
        result = create_order(
            payload,
            current_app.config,
            authenticated_customer=get_authenticated_customer(),
            idempotency_key=request.headers.get("Idempotency-Key"),
        )
    except OrderValidationError as exc:
        db.session.rollback()
        body = {"error": exc.message}
        if exc.field:
            body["field"] = exc.field
        return jsonify(body), exc.status_code
    status_code = 200 if result.get("idempotentReplay") else 201
    return jsonify(result), status_code


@orders_bp.post("/orders/lookup")
def lookup_order():
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    client_key = request.remote_addr or "local"
    now = time.monotonic()
    recent = _prune_lookup_attempts(client_key, now)
    if len(recent) >= MAX_LOOKUP_ATTEMPTS:
        return (
            jsonify(
                {"error": "Too many order lookup attempts. Please try again later."}
            ),
            429,
        )
    recent.append(now)
    _LOOKUP_ATTEMPTS[client_key] = recent

    expire_stale_khqr_orders()
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    order_code = str(payload.get("orderCode") or "").strip().upper()
    contact = str(payload.get("contact") or "").strip()
    if not order_code or not contact:
        return (
            jsonify(
                {"error": "Order reference and email or phone are required."}
            ),
            400,
        )

    order = get_order_by_code(order_code)
    matched = False
    if order is not None:
        if "@" in contact and order.recipient_email:
            matched = secrets.compare_digest(
                contact.lower(), order.recipient_email.strip().lower()
            )
        else:
            matched = phones_match(contact, order.recipient_phone)

    if order is None or not matched:
        return (
            jsonify(
                {
                    "error": "No matching order found. Please check your order reference and email or phone."
                }
            ),
            404,
        )

    response = {"order": order.to_dict(), "receiptToken": order.receipt_token}
    khqr = build_khqr_payload_for_order(order, current_app.config)
    if khqr is not None:
        response["khqr"] = khqr
    return jsonify(response), 200


@orders_bp.get("/orders/<string:order_code>")
def get_order(order_code: str):
    expire_stale_khqr_orders()
    order = get_order_by_code(order_code)
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    if not _has_order_access(order):
        return jsonify({"error": "Valid receipt token required."}), 403

    response = {"order": order.to_dict()}
    khqr = build_khqr_payload_for_order(order, current_app.config)
    if khqr is not None:
        response["khqr"] = khqr
    return jsonify(response), 200


@orders_bp.post("/orders/<string:order_code>/cancel")
def cancel_order(order_code: str):
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    expire_stale_khqr_orders()
    order = _get_order_for_update(order_code)
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    if not _has_order_access(order):
        return jsonify({"error": "Valid receipt token required."}), 403

    try:
        updated = cancel_customer_order(order)
    except OrderValidationError as exc:
        db.session.rollback()
        body = {"error": exc.message}
        if exc.field:
            body["field"] = exc.field
        return jsonify(body), exc.status_code

    return jsonify({"cancelled": True, "order": updated.to_dict()}), 200


@orders_bp.post("/orders/<string:order_code>/khqr/verify")
def verify_order_khqr(order_code: str):
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    expire_stale_khqr_orders()
    order = _get_order_for_update(order_code)
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    if not _has_order_access(order):
        return jsonify({"error": "Valid receipt token required."}), 403

    payment = order.latest_payment
    if payment is None or payment.method != "khqr" or not payment.khqr_md5:
        return jsonify({"error": "Order does not use KHQR payment"}), 400

    if order.status == "cancelled" or payment.status == "expired":
        return jsonify({"error": "Order is cancelled or payment has expired."}), 409

    if payment.status == "paid":
        return (
            jsonify(
                {
                    "paid": True,
                    "verification": {"configured": True, "paid": True, "status": "PAID"},
                    "order": order.to_dict(),
                }
            ),
            200,
        )

    verification = check_bakong_payment(
        payment.khqr_md5,
        api_base_url=current_app.config["BAKONG_API_BASE_URL"],
        api_token=current_app.config["BAKONG_API_TOKEN"],
    )
    if verification.get("paid"):
        payment.status = "paid"
        payment.paid_at = datetime.now(timezone.utc)
        order.status = "paid"
        db.session.commit()
        emit_order_alert(order, "payment_confirmed", current_app.config)

    return (
        jsonify(
            {
                "paid": bool(verification.get("paid")),
                "verification": verification,
                "order": order.to_dict(),
            }
        ),
        200,
    )


@orders_bp.post("/orders/<string:order_code>/khqr/confirm-demo")
def confirm_order_khqr_demo(order_code: str):
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    if not current_app.config.get("KHQR_ALLOW_DEMO_CONFIRM", False):
        return jsonify({"error": "Demo KHQR confirmation is disabled"}), 403

    expire_stale_khqr_orders()
    order = _get_order_for_update(order_code)
    if order is None:
        return jsonify({"error": "Order not found"}), 404
    if not _has_order_access(order):
        return jsonify({"error": "Valid receipt token required."}), 403

    payment = order.latest_payment
    if payment is None or payment.method != "khqr":
        return jsonify({"error": "Order does not use KHQR payment"}), 400

    if order.status == "cancelled" or payment.status == "expired":
        return jsonify({"error": "Order is cancelled or payment has expired."}), 409

    if payment.status != "paid":
        payment.status = "paid"
        payment.external_ref = payment.external_ref or f"DEMO-{order.order_code}"
        payment.paid_at = datetime.now(timezone.utc)
        order.status = "paid"
        db.session.commit()
        emit_order_alert(order, "payment_confirmed", current_app.config)

    return jsonify({"confirmed": True, "order": order.to_dict()}), 200
