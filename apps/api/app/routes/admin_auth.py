from functools import wraps
from flask import Blueprint, g, jsonify, request, session
from app.extensions import db
from app.models import AdminUser

admin_auth_bp = Blueprint("admin_auth", __name__, url_prefix="/api/admin")


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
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
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Email and password are required"}), 400

    email = str(payload.get("email") or "").strip().lower()
    password = payload.get("password")
    if not email or not isinstance(password, str) or not password:
        return jsonify({"error": "Email and password are required"}), 400

    admin = db.session.query(AdminUser).filter_by(email=email).first()
    if admin is None or not admin.check_password(password):
        return jsonify({"error": "Invalid email or password"}), 401

    session.clear()
    session["admin_id"] = admin.id
    session.permanent = True
    return jsonify({"admin": admin.to_dict()}), 200


@admin_auth_bp.post("/logout")
@admin_required
def admin_logout():
    session.clear()
    return jsonify({"ok": True}), 200


@admin_auth_bp.get("/me")
@admin_required
def admin_me():
    return jsonify({"admin": g.admin_user.to_dict()}), 200
