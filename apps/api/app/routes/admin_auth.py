import time
from functools import wraps
from urllib.parse import urlsplit
from flask import Blueprint, current_app, g, jsonify, request, session
from app.extensions import db
from app.models import AdminUser

admin_auth_bp = Blueprint("admin_auth", __name__, url_prefix="/api/admin")

MAX_LOGIN_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 900
_LOGIN_ATTEMPTS: dict[tuple[str, str], list[float]] = {}
_UNSAFE_METHODS = ("POST", "PUT", "PATCH", "DELETE")


def _extract_origin(header_value: str) -> str:
    parsed = urlsplit(header_value.strip())
    if not parsed.scheme or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}".rstrip("/")


def _is_allowed_admin_origin() -> bool:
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


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not _is_allowed_admin_origin():
            return jsonify({"error": "Origin not allowed"}), 403

        admin_id = session.get("admin_id")
        if not admin_id:
            return jsonify({"error": "Authentication required"}), 401

        admin = db.session.get(AdminUser, admin_id)
        if admin is None:
            session.pop("admin_id", None)
            return jsonify({"error": "Authentication required"}), 401

        g.admin_user = admin
        return view(*args, **kwargs)

    return wrapped


@admin_auth_bp.post("/login")
def admin_login():
    if not _is_allowed_admin_origin():
        return jsonify({"error": "Origin not allowed"}), 403

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Email and password are required"}), 400

    email = str(payload.get("email") or "").strip().lower()
    password = payload.get("password")
    if not email or not isinstance(password, str) or not password:
        return jsonify({"error": "Email and password are required"}), 400

    attempt_key = (request.remote_addr or "local", email)
    now = time.monotonic()
    recent = _prune_attempts(attempt_key, now)
    if len(recent) >= MAX_LOGIN_ATTEMPTS:
        return (
            jsonify({"error": "Too many failed login attempts. Try again later."}),
            429,
        )

    admin = db.session.query(AdminUser).filter_by(email=email).first()
    if admin is None or not admin.check_password(password):
        recent.append(now)
        _LOGIN_ATTEMPTS[attempt_key] = recent
        return jsonify({"error": "Invalid email or password"}), 401

    _LOGIN_ATTEMPTS.pop(attempt_key, None)
    # Keep customer_id intact when storefront and admin are used in one browser.
    if "customer_id" not in session:
        session.clear()
    session["admin_id"] = admin.id
    session.permanent = True
    return jsonify({"admin": admin.to_dict()}), 200


@admin_auth_bp.post("/logout")
@admin_required
def admin_logout():
    session.pop("admin_id", None)
    if "customer_id" not in session:
        session.clear()
    return jsonify({"ok": True}), 200


@admin_auth_bp.get("/me")
@admin_required
def admin_me():
    return jsonify({"admin": g.admin_user.to_dict()}), 200
