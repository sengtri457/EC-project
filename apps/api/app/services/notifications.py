import hashlib
import hmac
import html
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit
import requests
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from app.extensions import db
from app.models import AdminAlert, Order

logger = logging.getLogger(__name__)

TELEGRAM_TIMEOUT_SECONDS = 3.5
SUPABASE_BROADCAST_TIMEOUT_SECONDS = 3.0
ADMIN_ALERT_EVENT_NAME = "admin_alert"
MAX_TELEGRAM_LINE_ITEMS = 6

EVENT_TITLES = {
    "order_created": "New order",
    "payment_confirmed": "Payment confirmed",
}


def is_telegram_configured(config: dict) -> bool:
    token = str(config.get("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_ids = config.get("TELEGRAM_ADMIN_CHAT_IDS") or []
    return bool(token and chat_ids)


def is_supabase_realtime_configured(config: dict) -> bool:
    url = str(config.get("SUPABASE_URL") or "").strip()
    publishable = str(config.get("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    secret = str(config.get("SUPABASE_SECRET_KEY") or "").strip()
    return bool(url and publishable and secret)


def get_admin_alerts_topic(config: dict) -> str:
    explicit = str(config.get("SUPABASE_ADMIN_ALERTS_TOPIC") or "").strip()
    if explicit:
        return explicit
    secret = str(config.get("SECRET_KEY") or "dev-secret-change-me").encode("utf-8")
    digest = hmac.new(secret, b"supabase-admin-alerts-v1", hashlib.sha256).hexdigest()
    return f"admin-alerts-{digest[:24]}"


def _build_admin_order_url(order_code: str, app_public_url: str) -> str:
    cleaned = (app_public_url or "").strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urlsplit(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    return f"{cleaned}/admin/orders/{quote(order_code, safe='')}"


def _esc(value: str | None) -> str:
    return html.escape(str(value or ""), quote=False)


def _format_alert_summary(order: Order, event_type: str) -> tuple[str, str]:
    payment = order.latest_payment
    method = (payment.method if payment is not None else "unknown").upper()
    total_usd = f"${float(order.total):.2f}"
    total_khr = f"{int(order.total_khr or 0):,} KHR"
    title_prefix = EVENT_TITLES.get(event_type, "Order update")
    title = f"{title_prefix}: {order.order_code}"
    if event_type == "payment_confirmed":
        message = (
            f"{order.recipient_name} confirmed {method} payment of "
            f"{total_usd} ({total_khr})."
        )
    else:
        message = (
            f"{order.recipient_name} placed a {method} order for "
            f"{total_usd} ({total_khr})."
        )
    return title[:160], message


def format_order_telegram_html(
    order: Order,
    event_type: str,
    app_public_url: str = "",
) -> str:
    payment = order.latest_payment
    method = (payment.method if payment is not None else "unknown").upper()
    heading = "Payment Confirmed" if event_type == "payment_confirmed" else "New Order"
    lines = [
        f"<b>{heading}: {_esc(order.order_code)}</b>",
        f"Status: {_esc(order.status)} | Payment: {_esc(method)}",
        f"Total: <b>${float(order.total):.2f}</b> ({int(order.total_khr or 0):,} KHR)",
        "",
        f"Customer: {_esc(order.recipient_name)}",
        f"Phone: {_esc(order.recipient_phone)}",
    ]
    if order.recipient_telegram:
        lines.append(f"Telegram: {_esc(order.recipient_telegram)}")
    lines.append(f"Destination: {_esc(order.city_province)}")

    items = list(order.items or [])
    if items:
        lines.append("")
        lines.append("<b>Items</b>")
        for item in items[:MAX_TELEGRAM_LINE_ITEMS]:
            size_part = f" ({_esc(item.size_label)})" if item.size_label else ""
            lines.append(
                f"- {_esc(item.product_name)}{size_part} x{item.quantity} "
                f"(${float(item.line_total):.2f})"
            )
        remaining = len(items) - MAX_TELEGRAM_LINE_ITEMS
        if remaining > 0:
            lines.append(f"- and {remaining} more item(s)")

    if order.order_notes:
        lines.append("")
        lines.append(f"Note: {_esc(order.order_notes[:300])}")

    admin_url = _build_admin_order_url(order.order_code, app_public_url)
    if admin_url:
        lines.append("")
        lines.append(f'<a href="{html.escape(admin_url, quote=True)}">Open in Admin Portal</a>')

    return "\n".join(lines)


def send_telegram_message(text_html: str, config: dict) -> tuple[bool, str | None]:
    token = str(config.get("TELEGRAM_BOT_TOKEN") or "").strip()
    chat_ids = list(config.get("TELEGRAM_ADMIN_CHAT_IDS") or [])
    if not token or not chat_ids:
        return False, "Telegram bot credentials are not configured."

    endpoint = f"https://api.telegram.org/bot{token}/sendMessage"
    errors: list[str] = []
    sent_any = False

    for chat_id in chat_ids:
        try:
            response = requests.post(
                endpoint,
                json={
                    "chat_id": chat_id,
                    "text": text_html,
                    "parse_mode": "HTML",
                    "disable_web_page_preview": True,
                },
                timeout=TELEGRAM_TIMEOUT_SECONDS,
            )
            if response.ok:
                sent_any = True
            else:
                errors.append(f"chat {chat_id}: HTTP {response.status_code}")
        except requests.RequestException as exc:
            # requests puts the full URL, including the bot token, in its errors.
            errors.append(f"chat {chat_id}: {exc}".replace(token, "[token]"))

    if sent_any and not errors:
        return True, None
    error_summary = "; ".join(errors)[:255] if errors else "Telegram send failed."
    logger.warning("Telegram alert delivery issue: %s", error_summary)
    return sent_any, error_summary


def publish_supabase_admin_signal(
    event_name: str,
    payload: dict,
    config: dict,
) -> bool:
    supabase_url = str(config.get("SUPABASE_URL") or "").strip().rstrip("/")
    secret_key = str(config.get("SUPABASE_SECRET_KEY") or "").strip()
    if not supabase_url or not secret_key:
        return False

    headers = {
        "apikey": secret_key,
        "Content-Type": "application/json",
    }
    # Legacy JWT service_role keys accept Authorization Bearer; opaque sb_secret_ keys use apikey only.
    if secret_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {secret_key}"

    endpoint = f"{supabase_url}/realtime/v1/api/broadcast"

    try:
        response = requests.post(
            endpoint,
            headers=headers,
            json={
                "messages": [
                    {
                        "topic": get_admin_alerts_topic(config),
                        "event": event_name,
                        "payload": payload,
                    }
                ]
            },
            timeout=SUPABASE_BROADCAST_TIMEOUT_SECONDS,
        )
        if not response.ok:
            logger.warning(
                "Supabase Broadcast returned HTTP %s", response.status_code
            )
            return False
        return True
    except requests.RequestException as exc:
        logger.warning("Supabase Broadcast failed: %s", exc)
        return False


def emit_order_alert(order: Order, event_type: str, config: dict) -> AdminAlert | None:
    dedupe_key = f"{event_type}:{order.id}"
    title, message = _format_alert_summary(order, event_type)
    payment = order.latest_payment

    alert = AdminAlert(
        order_id=order.id,
        event_type=event_type,
        dedupe_key=dedupe_key,
        title=title,
        message=message,
        order_code=order.order_code,
        order_status=order.status,
        payment_method=payment.method if payment is not None else None,
        amount_usd=order.total,
        amount_khr=order.total_khr,
        customer_name=order.recipient_name,
    )
    db.session.add(alert)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return None
    except SQLAlchemyError:
        # The order is already saved, so a failed alert must not fail the request.
        db.session.rollback()
        logger.exception("Could not save admin alert %s", dedupe_key)
        return None

    # Keep broadcast payload free of PII; browser re-fetches full data via Flask cookie session.
    signal_payload = {
        "alertId": alert.id,
        "eventType": event_type,
        "orderCode": order.order_code,
        "status": order.status,
        "createdAt": alert.created_at.isoformat() if alert.created_at else None,
    }
    should_send_telegram = is_telegram_configured(config)
    telegram_html = (
        format_order_telegram_html(
            order,
            event_type,
            app_public_url=str(config.get("APP_PUBLIC_URL") or ""),
        )
        if should_send_telegram
        else ""
    )

    tg_result: tuple[bool, str | None] | None = None
    # Wait for both bounded HTTP calls before returning so Vercel serverless does not drop them.
    with ThreadPoolExecutor(max_workers=2) as executor:
        tg_future = (
            executor.submit(send_telegram_message, telegram_html, config)
            if should_send_telegram
            else None
        )
        sb_future = executor.submit(
            publish_supabase_admin_signal,
            ADMIN_ALERT_EVENT_NAME,
            signal_payload,
            config,
        )
        if tg_future is not None:
            tg_result = tg_future.result()
        sb_future.result()

    if tg_result is not None:
        sent_ok, err = tg_result
        if sent_ok:
            alert.telegram_sent_at = datetime.now(timezone.utc)
        alert.telegram_error = err
        try:
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
            logger.exception("Could not save Telegram result for %s", dedupe_key)

    return alert


def emit_order_status_signal(order: Order, config: dict) -> bool:
    payload = {
        "alertId": None,
        "eventType": "order_status_updated",
        "orderCode": order.order_code,
        "status": order.status,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    return publish_supabase_admin_signal(ADMIN_ALERT_EVENT_NAME, payload, config)
