from datetime import datetime, timezone
from flask import Blueprint, current_app, jsonify, request
from app.extensions import db
from app.models import AdminAlert
from app.routes.admin_auth import admin_required
from app.services import notifications as notif_service

admin_alerts_bp = Blueprint("admin_alerts", __name__, url_prefix="/api/admin/alerts")


def _unread_count() -> int:
    return db.session.query(AdminAlert).filter_by(is_read=False).count()


@admin_alerts_bp.get("")
@admin_required
def list_admin_alerts():
    raw_limit = request.args.get("limit", "25").strip()
    try:
        limit = int(raw_limit)
    except ValueError:
        return jsonify({"error": "limit must be an integer."}), 400
    if limit < 1 or limit > 50:
        return jsonify({"error": "limit must be between 1 and 50."}), 400

    unread_only = (request.args.get("unread_only") or "").strip().lower() in (
        "1",
        "true",
        "yes",
    )
    query = db.session.query(AdminAlert)
    if unread_only:
        query = query.filter_by(is_read=False)

    total = query.count()
    alerts = (
        query.order_by(AdminAlert.created_at.desc(), AdminAlert.id.desc())
        .limit(limit)
        .all()
    )
    return (
        jsonify(
            {
                "alerts": [alert.to_dict() for alert in alerts],
                "total": total,
                "unreadCount": _unread_count(),
                "telegramConfigured": notif_service.is_telegram_configured(
                    current_app.config
                ),
                "realtimeEnabled": notif_service.is_supabase_realtime_configured(
                    current_app.config
                ),
            }
        ),
        200,
    )


@admin_alerts_bp.get("/realtime-config")
@admin_required
def get_admin_alerts_realtime_config():
    enabled = notif_service.is_supabase_realtime_configured(current_app.config)
    if not enabled:
        return (
            jsonify(
                {
                    "enabled": False,
                    "supabaseUrl": None,
                    "supabaseKey": None,
                    "channelTopic": None,
                    "eventName": notif_service.ADMIN_ALERT_EVENT_NAME,
                }
            ),
            200,
        )

    return (
        jsonify(
            {
                "enabled": True,
                "supabaseUrl": current_app.config["SUPABASE_URL"],
                "supabaseKey": current_app.config["SUPABASE_PUBLISHABLE_KEY"],
                "channelTopic": notif_service.get_admin_alerts_topic(
                    current_app.config
                ),
                "eventName": notif_service.ADMIN_ALERT_EVENT_NAME,
            }
        ),
        200,
    )


@admin_alerts_bp.patch("/<int:alert_id>/read")
@admin_required
def mark_admin_alert_read(alert_id: int):
    alert = db.session.get(AdminAlert, alert_id)
    if alert is None:
        return jsonify({"error": "Alert not found"}), 404

    if not alert.is_read:
        alert.is_read = True
        alert.read_at = datetime.now(timezone.utc)
        db.session.commit()

    return jsonify({"alert": alert.to_dict(), "unreadCount": _unread_count()}), 200


@admin_alerts_bp.post("/read-all")
@admin_required
def mark_all_admin_alerts_read():
    now = datetime.now(timezone.utc)
    updated = (
        db.session.query(AdminAlert)
        .filter_by(is_read=False)
        .update({"is_read": True, "read_at": now}, synchronize_session=False)
    )
    db.session.commit()
    return jsonify({"updated": int(updated), "unreadCount": 0}), 200


@admin_alerts_bp.post("/test-telegram")
@admin_required
def send_test_telegram_alert():
    if not notif_service.is_telegram_configured(current_app.config):
        return (
            jsonify({"error": "Telegram bot token and admin chat IDs are not configured."}),
            400,
        )

    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    sent_ok, err = notif_service.send_telegram_message(
        f"<b>ClothesDev Test Alert</b>\nTelegram admin notifications are active ({timestamp}).",
        current_app.config,
    )
    if not sent_ok:
        return jsonify({"error": err or "Telegram rejected the test message."}), 502
    return jsonify({"ok": True}), 200
