import time
from flask import Blueprint, jsonify, request
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import NewsletterSubscriber
from app.routes.customer_auth import EMAIL_PATTERN, _is_allowed_origin

newsletter_bp = Blueprint("newsletter", __name__, url_prefix="/api")

MAX_SUBSCRIBE_ATTEMPTS = 10
SUBSCRIBE_WINDOW_SECONDS = 900
_SUBSCRIBE_ATTEMPTS: dict[str, list[float]] = {}


def _is_rate_limited(client_key: str) -> bool:
    now = time.monotonic()
    recent = [
        ts
        for ts in _SUBSCRIBE_ATTEMPTS.get(client_key, [])
        if ts >= now - SUBSCRIBE_WINDOW_SECONDS
    ]
    limited = len(recent) >= MAX_SUBSCRIBE_ATTEMPTS
    if not limited:
        recent.append(now)
    _SUBSCRIBE_ATTEMPTS[client_key] = recent
    return limited


@newsletter_bp.post("/newsletter")
def subscribe_to_newsletter():
    if not _is_allowed_origin():
        return jsonify({"error": "Origin not allowed"}), 403
    if _is_rate_limited(request.remote_addr or "local"):
        return jsonify({"error": "Too many attempts. Please try again later."}), 429

    payload = request.get_json(silent=True)
    raw_email = payload.get("email") if isinstance(payload, dict) else None
    email = raw_email.strip().lower() if isinstance(raw_email, str) else ""
    if len(email) > 255 or not EMAIL_PATTERN.match(email):
        return (
            jsonify({"error": "Please provide a valid email address.", "field": "email"}),
            400,
        )

    db.session.add(NewsletterSubscriber(email=email))
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"ok": True, "alreadySubscribed": True}), 200
    return jsonify({"ok": True, "alreadySubscribed": False}), 201
