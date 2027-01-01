from decimal import Decimal
from unittest.mock import MagicMock
import requests
from app.config import build_config
from app.extensions import db
from app.models import AdminAlert, Customer, Order, OrderItem, Payment
from app.services import notifications as notif_service


def test_build_config_parses_telegram_and_supabase_env(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "1001, 1002 ,")
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_ID", raising=False)
    monkeypatch.setenv("APP_PUBLIC_URL", "https://clothesdev.example.com/")
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co/")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "legacy-anon-token")
    monkeypatch.delenv("SUPABASE_SECRET_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "legacy-service-token")
    monkeypatch.setenv("SUPABASE_ADMIN_ALERTS_TOPIC", "custom-admin-topic")

    cfg = build_config()
    assert cfg["TELEGRAM_BOT_TOKEN"] == "123456:TEST_TOKEN"
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["1001", "1002"]
    assert cfg["APP_PUBLIC_URL"] == "https://clothesdev.example.com"
    assert cfg["SUPABASE_URL"] == "https://demo.supabase.co"
    assert cfg["SUPABASE_PUBLISHABLE_KEY"] == "legacy-anon-token"
    assert cfg["SUPABASE_SECRET_KEY"] == "legacy-service-token"
    assert cfg["SUPABASE_ADMIN_ALERTS_TOPIC"] == "custom-admin-topic"


def test_build_config_supports_single_chat_id_fallback(monkeypatch):
    monkeypatch.delenv("TELEGRAM_ADMIN_CHAT_IDS", raising=False)
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_ID", "999888")

    cfg = build_config()
    assert cfg["TELEGRAM_ADMIN_CHAT_IDS"] == ["999888"]


def _create_sample_order(
    *,
    name: str = "Dara <script>alert(1)</script>",
    payment_method: str = "khqr",
    status: str = "pending_payment",
) -> Order:
    customer = Customer(
        full_name=name,
        email="dara-notif@example.com",
        phone="012345678",
        telegram="@dara_kh",
    )
    db.session.add(customer)
    db.session.flush()

    order = Order(
        order_code="ORD-20261230-NOTIF01",
        tracking_number="TRK-NOTIF01",
        customer_id=customer.id,
        recipient_name=name,
        recipient_email=customer.email,
        recipient_phone=customer.phone,
        recipient_telegram=customer.telegram,
        shipping_address="House #10, Phnom Penh",
        city_province="Phnom Penh",
        order_notes="Call <b>before</b> arrival",
        shipping_method="phnom_penh_express",
        status=status,
        subtotal=Decimal("40.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("40.00"),
        total_khr=164000,
    )
    order.items.append(
        OrderItem(
            product_name="Heavyweight <b>Tee</b>",
            product_thumbnail="/img.webp",
            size_label="L",
            unit_price=Decimal("40.00"),
            quantity=1,
            line_total=Decimal("40.00"),
        )
    )
    order.payments.append(
        Payment(
            method=payment_method,
            provider="bakong_khqr" if payment_method == "khqr" else "cash_on_delivery",
            status="paid" if status == "paid" else "pending",
            amount_usd=Decimal("40.00"),
            amount_khr=164000,
            currency="KHR",
        )
    )
    db.session.add(order)
    db.session.commit()
    return order


def test_format_order_telegram_html_escapes_user_fields(app):
    order = _create_sample_order()
    html_text = notif_service.format_order_telegram_html(
        order,
        "order_created",
        app_public_url="https://shop.example.com",
    )
    assert "ORD-20261230-NOTIF01" in html_text
    assert "<script>" not in html_text
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_text
    assert "Heavyweight &lt;b&gt;Tee&lt;/b&gt;" in html_text
    assert "Call &lt;b&gt;before&lt;/b&gt; arrival" in html_text
    assert "https://shop.example.com/admin/orders/ORD-20261230-NOTIF01" in html_text


def test_emit_order_alert_is_idempotent_and_sends_zero_pii_broadcast(app, monkeypatch):
    order = _create_sample_order()
    calls = []

    def fake_post(url, json=None, headers=None, timeout=None):
        calls.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        resp = MagicMock()
        resp.ok = True
        resp.status_code = 200
        resp.text = "{}"
        return resp

    monkeypatch.setattr(requests, "post", fake_post)
    config = {
        "SECRET_KEY": "test-secret",
        "APP_PUBLIC_URL": "https://shop.example.com",
        "TELEGRAM_BOT_TOKEN": "123:abc",
        "TELEGRAM_ADMIN_CHAT_IDS": ["111", "222"],
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_demo",
        "SUPABASE_SECRET_KEY": "sb_secret_demo",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "",
    }

    first = notif_service.emit_order_alert(order, "order_created", config)
    second = notif_service.emit_order_alert(order, "order_created", config)

    assert first is not None
    assert second is None
    assert db.session.query(AdminAlert).count() == 1
    assert first.telegram_sent_at is not None
    assert first.telegram_error is None

    tg_calls = [c for c in calls if "api.telegram.org" in c["url"]]
    sb_calls = [c for c in calls if "supabase.co/realtime/v1/api/broadcast" in c["url"]]
    assert len(tg_calls) == 2
    assert len(sb_calls) == 1

    sb_headers = sb_calls[0]["headers"]
    assert sb_headers["apikey"] == "sb_secret_demo"
    assert "Authorization" not in sb_headers

    sb_payload = sb_calls[0]["json"]["messages"][0]["payload"]
    assert set(sb_payload.keys()) == {
        "alertId",
        "eventType",
        "orderCode",
        "status",
        "createdAt",
    }
    assert "dara-notif@example.com" not in str(sb_payload)
    assert "012345678" not in str(sb_payload)


def test_supabase_broadcast_adds_bearer_header_for_legacy_jwt_key(monkeypatch):
    captured = {}

    def fake_post(url, json=None, headers=None, timeout=None):
        captured["headers"] = headers
        resp = MagicMock()
        resp.ok = True
        resp.status_code = 202
        return resp

    monkeypatch.setattr(requests, "post", fake_post)
    config = {
        "SECRET_KEY": "test-secret",
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_SECRET_KEY": "eyJhbGciOiJIUzI1NiJ9.legacy.sig",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "topic-1",
    }

    ok = notif_service.publish_supabase_admin_signal(
        "admin_alert",
        {"eventType": "order_created"},
        config,
    )
    assert ok is True
    assert captured["headers"]["apikey"] == "eyJhbGciOiJIUzI1NiJ9.legacy.sig"
    assert (
        captured["headers"]["Authorization"]
        == "Bearer eyJhbGciOiJIUzI1NiJ9.legacy.sig"
    )


def test_emit_order_alert_records_telegram_error_without_raising(app, monkeypatch):
    order = _create_sample_order()

    def failing_post(url, json=None, headers=None, timeout=None):
        raise requests.Timeout(f"{url} timed out")

    monkeypatch.setattr(requests, "post", failing_post)
    config = {
        "SECRET_KEY": "test-secret",
        "TELEGRAM_BOT_TOKEN": "123:abc",
        "TELEGRAM_ADMIN_CHAT_IDS": ["111"],
        "SUPABASE_URL": "https://proj.supabase.co",
        "SUPABASE_SECRET_KEY": "sb_secret_demo",
        "SUPABASE_ADMIN_ALERTS_TOPIC": "",
    }

    alert = notif_service.emit_order_alert(order, "order_created", config)
    assert alert is not None
    assert alert.telegram_sent_at is None
    assert alert.telegram_error is not None
    assert "timed out" in alert.telegram_error.lower()
    assert "123:abc" not in alert.telegram_error


def test_emit_order_alert_survives_database_error(app):
    order = _create_sample_order()
    AdminAlert.__table__.drop(db.engine)

    assert notif_service.emit_order_alert(order, "order_created", app.config) is None
    assert order.order_code == "ORD-20261230-NOTIF01"
