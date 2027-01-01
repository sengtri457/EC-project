import re
import time
from datetime import datetime, timedelta, timezone
from functools import wraps
from urllib.parse import urlsplit
from flask import Blueprint, current_app, g, jsonify, request, session
from sqlalchemy import func
from app.extensions import db
from app.models import Customer, Order
from app.services.orders import (
    TELEGRAM_PATTERN,
    VALID_ORDER_STATUSES,
    expire_stale_khqr_orders,
)
from app.services.pagination import paginate_query
from app.services.phone import (
    CAMBODIA_PHONE_ERROR,
    is_valid_cambodia_phone,
    phones_match,
)

customer_auth_bp = Blueprint("customer_auth", __name__, url_prefix="/api/auth")

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_LOGIN_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 900
_LOGIN_ATTEMPTS: dict[tuple[str, str], list[float]] = {}
_UNSAFE_METHODS = ("POST", "PUT", "PATCH", "DELETE")


def _extract_origin(header_value: str) -> str:
    parsed = urlsplit(header_value.strip())
    if not parsed.scheme or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}".rstrip("/")


def _is_allowed_origin() -> bool:
    if request.method not in _UNSAFE_METHODS:
        return True
    raw_origin = request.headers.get("Origin") or request.headers.get("Referer")
    if not raw_origin:
        return True
    origin = _extract_origin(raw_origin)
    allowed = {o.rstrip("/") for o in current_app.config.get("CORS_ORIGINS", [])}
    return origin in allowed


def _prune_attempts(key: tuple[str, str], now: float) -> list[float]:
    cutoff = now - LOGIN_WINDOW_SECONDS
    recent = [ts for ts in _LOGIN_ATTEMPTS.get(key, []) if ts >= cutoff]
    if recent:
        _LOGIN_ATTEMPTS[key] = recent
    else:
        _LOGIN_ATTEMPTS.pop(key, None)
    return recent


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc)
    return dt.replace(tzinfo=timezone.utc)


def get_authenticated_customer() -> Customer | None:
    customer_id = session.get("customer_id")
    if not customer_id:
        return None
    customer = db.session.get(Customer, customer_id)
    if customer is None or not customer.has_account:
        session.pop("customer_id", None)
        return None
    return customer


def _set_customer_session(customer_id: int) -> None:
    # Keep admin_id intact when storefront and admin are tested in one browser.
    if "admin_id" not in session:
        session.clear()
    session["customer_id"] = customer_id
    session.permanent = True


def _clear_customer_session() -> None:
    session.pop("customer_id", None)
    if "admin_id" not in session:
        session.clear()


def _validate_and_apply_address(customer: Customer, raw_address) -> None:
    if raw_address is None:
        customer.default_city_province = None
        customer.default_khan_district = None
        customer.default_sangkat_commune = None
        customer.default_street_address = None
        customer.default_landmark = None
        return

    if not isinstance(raw_address, dict):
        raise ValueError("address must be an object.")

    city = str(raw_address.get("cityProvince") or "").strip()[:80]
    khan = str(raw_address.get("khanDistrict") or "").strip()[:120]
    sangkat = str(raw_address.get("sangkatCommune") or "").strip()[:120]
    street = str(raw_address.get("streetAddress") or "").strip()[:255]
    landmark = str(raw_address.get("landmark") or "").strip()[:255]

    if not any((city, khan, sangkat, street, landmark)):
        customer.default_city_province = None
        customer.default_khan_district = None
        customer.default_sangkat_commune = None
        customer.default_street_address = None
        customer.default_landmark = None
        return

    if street and len(street) < 3:
        raise ValueError("Street address must be at least 3 characters.")

    effective_city = city or "Phnom Penh"
    if street and effective_city.lower() == "phnom penh" and not khan:
        raise ValueError("Please select your Khan / District in Phnom Penh.")

    customer.default_city_province = effective_city
    customer.default_khan_district = khan or None
    customer.default_sangkat_commune = sangkat or None
    customer.default_street_address = street or None
    customer.default_landmark = landmark or None


def customer_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not _is_allowed_origin():
            return jsonify({"error": "Origin not allowed"}), 403

        customer = get_authenticated_customer()
        if customer is None:
            return jsonify({"error": "Authentication required"}), 401

        g.customer = customer
        return view(*args, **kwargs)

    return wrapped


@customer_auth_bp.post("/register")
def customer_register():
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    name = str(payload.get("name") or "").strip()
    email = str(payload.get("email") or "").strip().lower()
    phone = str(payload.get("phone") or "").strip()
    telegram = str(payload.get("telegram") or "").strip()
    password = payload.get("password")

    if len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters.", "field": "name"}), 400
    if not email or not EMAIL_PATTERN.match(email):
        return jsonify({"error": "Please provide a valid email address.", "field": "email"}), 400

    if not is_valid_cambodia_phone(phone):
        return jsonify({"error": CAMBODIA_PHONE_ERROR, "field": "phone"}), 400
    if not isinstance(password, str) or len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters.", "field": "password"}), 400
    if not password.strip():
        return jsonify({"error": "Password cannot be only spaces.", "field": "password"}), 400

    existing = db.session.query(Customer).filter_by(email=email).first()
    if existing is not None and existing.has_account:
        return (
            jsonify(
                {
                    "error": "An account with this email already exists. Please sign in.",
                    "field": "email",
                }
            ),
            409,
        )

    now = datetime.now(timezone.utc)
    if existing is not None:
        phone_matches = phones_match(existing.phone, phone)
        if phone_matches:
            # Matching normalized phone allows claiming prior guest order history.
            registered_at = _as_utc(existing.created_at)
        else:
            # Hide pre-existing guest orders when phone ownership does not match.
            latest_order_at = (
                db.session.query(func.max(Order.created_at))
                .filter(Order.customer_id == existing.id)
                .scalar()
            )
            if latest_order_at is not None:
                registered_at = max(now, _as_utc(latest_order_at) + timedelta(microseconds=1))
            else:
                registered_at = now

        customer = existing
        customer.full_name = name[:160]
        customer.phone = phone[:40]
        if telegram:
            customer.telegram = telegram[:80]
        customer.registered_at = registered_at
    else:
        customer = Customer(
            full_name=name[:160],
            email=email[:255],
            phone=phone[:40],
            telegram=telegram[:80] if telegram else None,
            registered_at=now,
        )
        db.session.add(customer)

    if "address" in payload:
        try:
            _validate_and_apply_address(customer, payload.get("address"))
        except ValueError as exc:
            db.session.rollback()
            return jsonify({"error": str(exc), "field": "address"}), 400

    customer.set_password(password)
    db.session.commit()

    _set_customer_session(customer.id)
    return jsonify({"user": customer.to_dict(include_address=True)}), 201


@customer_auth_bp.post("/login")
def customer_login():
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Email and password are required."}), 400

    email = str(payload.get("email") or "").strip().lower()
    password = payload.get("password")
    if not email or not isinstance(password, str) or not password:
        return jsonify({"error": "Email and password are required."}), 400

    attempt_key = (request.remote_addr or "local", email)
    now = time.monotonic()
    recent = _prune_attempts(attempt_key, now)
    if len(recent) >= MAX_LOGIN_ATTEMPTS:
        return (
            jsonify({"error": "Too many failed login attempts. Try again later."}),
            429,
        )

    customer = db.session.query(Customer).filter_by(email=email).first()
    if customer is None or not customer.check_password(password):
        recent.append(now)
        _LOGIN_ATTEMPTS[attempt_key] = recent
        return jsonify({"error": "Invalid email or password."}), 401

    _LOGIN_ATTEMPTS.pop(attempt_key, None)
    _set_customer_session(customer.id)
    return jsonify({"user": customer.to_dict(include_address=True)}), 200


@customer_auth_bp.post("/logout")
@customer_required
def customer_logout():
    _clear_customer_session()
    return jsonify({"ok": True}), 200


@customer_auth_bp.get("/me")
@customer_required
def customer_me():
    return jsonify({"user": g.customer.to_dict(include_address=True)}), 200


@customer_auth_bp.patch("/profile")
@customer_required
def customer_update_profile():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    customer: Customer = g.customer

    if "name" in payload:
        name = str(payload.get("name") or "").strip()
        if len(name) < 2:
            return jsonify({"error": "Full name must be at least 2 characters.", "field": "name"}), 400
        customer.full_name = name[:160]

    if "phone" in payload:
        phone = str(payload.get("phone") or "").strip()
        if not is_valid_cambodia_phone(phone):
            return jsonify({"error": CAMBODIA_PHONE_ERROR, "field": "phone"}), 400
        customer.phone = phone[:40]

    if "telegram" in payload:
        telegram = str(payload.get("telegram") or "").strip()
        if telegram and not TELEGRAM_PATTERN.match(telegram):
            db.session.rollback()
            return (
                jsonify(
                    {
                        "error": "Enter a valid Telegram username (3 to 64 letters, numbers, or underscores).",
                        "field": "telegram",
                    }
                ),
                400,
            )
        customer.telegram = telegram or None

    if "address" in payload:
        try:
            _validate_and_apply_address(customer, payload.get("address"))
        except ValueError as exc:
            db.session.rollback()
            return jsonify({"error": str(exc), "field": "address"}), 400

    db.session.commit()
    return jsonify({"user": customer.to_dict(include_address=True)}), 200


@customer_auth_bp.post("/change-password")
@customer_required
def customer_change_password():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    current_password = payload.get("currentPassword")
    new_password = payload.get("newPassword")

    if not isinstance(current_password, str) or not current_password:
        return jsonify({"error": "Current password is required.", "field": "currentPassword"}), 400
    if not g.customer.check_password(current_password):
        return jsonify({"error": "Current password is incorrect.", "field": "currentPassword"}), 401
    if not isinstance(new_password, str) or len(new_password) < 8:
        return jsonify({"error": "New password must be at least 8 characters.", "field": "newPassword"}), 400
    if not new_password.strip():
        return jsonify({"error": "New password cannot be only spaces.", "field": "newPassword"}), 400
    if new_password == current_password:
        return (
            jsonify(
                {
                    "error": "New password must be different from your current password.",
                    "field": "newPassword",
                }
            ),
            400,
        )

    g.customer.set_password(new_password)
    db.session.commit()
    return jsonify({"ok": True}), 200


@customer_auth_bp.get("/orders")
@customer_required
def customer_orders():
    expire_stale_khqr_orders()
    customer: Customer = g.customer

    base_query = db.session.query(Order).filter(Order.customer_id == customer.id)
    if customer.registered_at is not None:
        base_query = base_query.filter(Order.created_at >= customer.registered_at)

    all_statuses = [row[0] for row in base_query.with_entities(Order.status).all()]
    summary = {
        "total": len(all_statuses),
        "pendingPayment": sum(1 for st in all_statuses if st == "pending_payment"),
        "active": sum(1 for st in all_statuses if st in ("paid", "processing", "shipped")),
        "delivered": sum(1 for st in all_statuses if st == "delivered"),
    }

    filtered_query = base_query
    status_filter = (request.args.get("status") or "").strip().lower()
    if status_filter and status_filter != "all":
        if status_filter not in VALID_ORDER_STATUSES:
            return jsonify({"error": "Invalid order status filter."}), 400
        filtered_query = filtered_query.filter(Order.status == status_filter)

    filtered_query = filtered_query.order_by(Order.created_at.desc(), Order.id.desc())
    try:
        orders, meta = paginate_query(filtered_query, request.args)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return (
        jsonify(
            {
                "orders": [order.to_dict(include_receipt_token=True) for order in orders],
                "summary": summary,
                **meta,
            }
        ),
        200,
    )
