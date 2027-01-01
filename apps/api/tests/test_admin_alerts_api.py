from app.extensions import db
from app.models import AdminAlert
from app.seed import seed_database
from app.services import notifications as notif_service


def _seed_and_login(client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()
    resp = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
    )
    assert resp.status_code == 200


def _create_order(client):
    resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Sokha Lim",
                "email": "sokha@example.com",
                "phone": "012888999",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Daun Penh",
                "streetAddress": "House #1, St 19",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    return resp.get_json()


def test_admin_alerts_endpoints_require_auth(app, client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    seed_database()

    assert client.get("/api/admin/alerts").status_code == 401
    assert client.get("/api/admin/alerts/realtime-config").status_code == 401
    assert client.patch("/api/admin/alerts/1/read").status_code == 401
    assert client.post("/api/admin/alerts/read-all").status_code == 401
    assert client.post("/api/admin/alerts/test-telegram").status_code == 401


def test_admin_alerts_list_mark_read_and_read_all(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    first = _create_order(client)
    second = _create_order(client)

    list_resp = client.get("/api/admin/alerts")
    assert list_resp.status_code == 200
    body = list_resp.get_json()
    assert body["total"] == 2
    assert body["unreadCount"] == 2
    assert body["telegramConfigured"] is False
    assert body["realtimeEnabled"] is False
    assert [a["orderCode"] for a in body["alerts"]] == [
        second["order"]["id"],
        first["order"]["id"],
    ]

    first_alert_id = body["alerts"][0]["id"]
    mark_resp = client.patch(f"/api/admin/alerts/{first_alert_id}/read")
    assert mark_resp.status_code == 200
    assert mark_resp.get_json()["alert"]["isRead"] is True
    assert mark_resp.get_json()["unreadCount"] == 1

    unread_only = client.get("/api/admin/alerts?unread_only=true")
    assert unread_only.status_code == 200
    assert len(unread_only.get_json()["alerts"]) == 1

    read_all_resp = client.post("/api/admin/alerts/read-all")
    assert read_all_resp.status_code == 200
    assert read_all_resp.get_json()["unreadCount"] == 0
    assert db.session.query(AdminAlert).filter_by(is_read=False).count() == 0

    missing_resp = client.patch("/api/admin/alerts/999999/read")
    assert missing_resp.status_code == 404


def test_admin_alerts_realtime_config_and_origin_guard(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    disabled = client.get("/api/admin/alerts/realtime-config")
    assert disabled.status_code == 200
    assert disabled.get_json()["enabled"] is False

    app.config["SUPABASE_URL"] = "https://proj.supabase.co"
    app.config["SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_demo"
    app.config["SUPABASE_SECRET_KEY"] = "sb_secret_demo"
    enabled = client.get("/api/admin/alerts/realtime-config")
    assert enabled.status_code == 200
    cfg = enabled.get_json()
    assert cfg["enabled"] is True
    assert cfg["supabaseUrl"] == "https://proj.supabase.co"
    assert cfg["supabaseKey"] == "sb_publishable_demo"
    assert cfg["channelTopic"].startswith("admin-alerts-")
    assert cfg["eventName"] == "admin_alert"

    blocked = client.post(
        "/api/admin/alerts/read-all",
        headers={"Origin": "https://evil.example.com"},
    )
    assert blocked.status_code == 403


def test_admin_alerts_test_telegram_endpoint(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    unconfigured = client.post("/api/admin/alerts/test-telegram")
    assert unconfigured.status_code == 400

    app.config["TELEGRAM_BOT_TOKEN"] = "123:test"
    app.config["TELEGRAM_ADMIN_CHAT_IDS"] = ["1001"]

    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (False, "HTTP 401"),
    )
    failed = client.post("/api/admin/alerts/test-telegram")
    assert failed.status_code == 502

    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (True, None),
    )
    ok = client.post("/api/admin/alerts/test-telegram")
    assert ok.status_code == 200
    assert ok.get_json() == {"ok": True}
