from datetime import datetime, timedelta, timezone
from app.extensions import db
from app.models import Order, Product
from app.seed import seed_database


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


def test_admin_orders_endpoints_require_auth(app, client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()

    assert client.get("/api/admin/orders").status_code == 401
    assert client.get("/api/admin/orders/ORD-1").status_code == 401
    assert client.patch("/api/admin/orders/ORD-1/status", json={"status": "paid"}).status_code == 401


def test_admin_orders_list_detail_and_status_update(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    first_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Sophea Chan",
                "email": "sophea@example.com",
                "phone": "012111222",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Boeng Keng Kang (BKK)",
                "streetAddress": "House #42, St 310",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    second_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Vireak Lim",
                "email": "vireak@example.com",
                "phone": "098333444",
                "cityProvince": "Siem Reap",
                "streetAddress": "National Road 6",
                "shippingMethod": "provincial",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 3, "quantity": 2, "size": "M"}],
        },
    )
    assert first_resp.status_code == 201
    assert second_resp.status_code == 201
    first_code = first_resp.get_json()["order"]["id"]
    second_code = second_resp.get_json()["order"]["id"]

    list_resp = client.get("/api/admin/orders")
    assert list_resp.status_code == 200
    body = list_resp.get_json()
    assert body["total"] == 2
    assert [order["id"] for order in body["orders"]] == [second_code, first_code]
    newest = body["orders"][0]
    assert newest["customer"]["name"] == "Vireak Lim"
    assert newest["customer"]["phone"] == "098333444"
    assert newest["total"] == 192.5
    assert newest["status"] == "processing"
    assert newest["paymentStatus"] == "pending"
    assert newest["createdAt"] is not None

    filtered_q = client.get("/api/admin/orders?q=Siem")
    assert filtered_q.status_code == 200
    assert [o["id"] for o in filtered_q.get_json()["orders"]] == [second_code]

    filtered_status = client.get("/api/admin/orders?status=pending_payment")
    assert filtered_status.status_code == 200
    assert [o["id"] for o in filtered_status.get_json()["orders"]] == [first_code]

    detail_resp = client.get(f"/api/admin/orders/{second_code}")
    assert detail_resp.status_code == 200
    detail = detail_resp.get_json()["order"]
    assert detail["subtotal"] == 190.0
    assert detail["shippingCost"] == 2.5
    assert detail["total"] == 192.5
    assert "Siem Reap" in detail["customer"]["address"]
    assert len(detail["items"]) == 1
    assert detail["items"][0]["title"] == "Thermal Long Sleeve"
    assert detail["items"][0]["quantity"] == 2
    assert detail["items"][0]["price"] == 95.0
    assert detail["items"][0]["lineTotal"] == 190.0

    assert client.get("/api/admin/orders/ORD-UNKNOWN").status_code == 404

    patch_resp = client.patch(
        f"/api/admin/orders/{second_code}/status",
        json={"status": "shipped"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.get_json()["order"]["status"] == "shipped"
    assert client.get(f"/api/admin/orders/{second_code}").get_json()["order"]["status"] == "shipped"

    bad_status = client.patch(
        f"/api/admin/orders/{second_code}/status",
        json={"status": "invalid_state"},
    )
    assert bad_status.status_code == 400

    missing_patch = client.patch(
        "/api/admin/orders/ORD-UNKNOWN/status",
        json={"status": "shipped"},
    )
    assert missing_patch.status_code == 404


def test_admin_order_status_state_machine_restocks_and_syncs_payment(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    khqr_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Dara Kim",
                "email": "dara@example.com",
                "phone": "012222333",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Daun Penh",
                "streetAddress": "House #10, St 19",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 2, "size": "M"}],
        },
    )
    assert khqr_resp.status_code == 201
    order_code = khqr_resp.get_json()["order"]["id"]
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock - 2

    cancel_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "cancelled"},
    )
    assert cancel_resp.status_code == 200
    cancelled_order = cancel_resp.get_json()["order"]
    assert cancelled_order["status"] == "cancelled"
    assert cancelled_order["paymentStatus"] == "failed"
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    repeat_cancel = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "cancelled"},
    )
    assert repeat_cancel.status_code == 409
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    invalid_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "delivered"},
    )
    assert invalid_resp.status_code == 409

    paid_order_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Nary Sok",
                "email": "nary@example.com",
                "phone": "098111222",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Tuol Kouk",
                "streetAddress": "House #22, St 315",
                "shippingMethod": "phnom_penh_standard",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert paid_order_resp.status_code == 201
    paid_code = paid_order_resp.get_json()["order"]["id"]
    mark_paid = client.patch(
        f"/api/admin/orders/{paid_code}/status",
        json={"status": "paid"},
    )
    assert mark_paid.status_code == 200
    paid_order = mark_paid.get_json()["order"]
    assert paid_order["status"] == "paid"
    assert paid_order["paymentStatus"] == "paid"
    assert paid_order["paidAt"] is not None

    for next_status in ("processing", "shipped", "delivered"):
        step = client.patch(
            f"/api/admin/orders/{paid_code}/status",
            json={"status": next_status},
        )
        assert step.status_code == 200

    backwards = client.patch(
        f"/api/admin/orders/{paid_code}/status",
        json={"status": "pending_payment"},
    )
    assert backwards.status_code == 409

    cod_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Bora Meas",
                "email": "bora@example.com",
                "phone": "012444555",
                "cityProvince": "Siem Reap",
                "streetAddress": "Road 6",
                "shippingMethod": "provincial",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert cod_resp.status_code == 201
    cod_code = cod_resp.get_json()["order"]["id"]
    assert cod_resp.get_json()["order"]["paymentStatus"] == "pending"

    cod_delivered = client.patch(
        f"/api/admin/orders/{cod_code}/status",
        json={"status": "delivered"},
    )
    assert cod_delivered.status_code == 200
    delivered_order = cod_delivered.get_json()["order"]
    assert delivered_order["status"] == "delivered"
    assert delivered_order["paymentStatus"] == "paid"
    assert delivered_order["paidAt"] is not None


def test_admin_orders_supports_optional_pagination(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    for idx in range(3):
        resp = client.post(
            "/api/orders",
            json={
                "customer": {
                    "name": f"Customer {idx}",
                    "email": f"c{idx}@example.com",
                    "phone": f"01200011{idx}",
                    "cityProvince": "Siem Reap",
                    "streetAddress": f"Street {idx}",
                    "shippingMethod": "provincial",
                    "paymentMethod": "cod",
                },
                "items": [{"productId": 3, "quantity": 1, "size": "M"}],
            },
        )
        assert resp.status_code == 201

    paged = client.get("/api/admin/orders?page=2&per_page=2")
    assert paged.status_code == 200
    body = paged.get_json()
    assert body["total"] == 3
    assert body["page"] == 2
    assert body["perPage"] == 2
    assert body["pages"] == 2
    assert len(body["orders"]) == 1


def test_admin_cancel_paid_order_sets_refunded_and_shipped_can_cancel(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)
    p1_initial = db.session.get(Product, 1).stock
    p3_initial = db.session.get(Product, 3).stock

    khqr_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Paid Buyer",
                "email": "paid-cancel@example.com",
                "phone": "012666777",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Daun Penh",
                "streetAddress": "House #12, St 19",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert khqr_resp.status_code == 201
    paid_code = khqr_resp.get_json()["order"]["id"]
    assert (
        client.patch(
            f"/api/admin/orders/{paid_code}/status", json={"status": "paid"}
        ).status_code
        == 200
    )
    refunded = client.patch(
        f"/api/admin/orders/{paid_code}/status", json={"status": "cancelled"}
    )
    assert refunded.status_code == 200
    assert refunded.get_json()["order"]["status"] == "cancelled"
    assert refunded.get_json()["order"]["paymentStatus"] == "refunded"
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == p1_initial

    cod_resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "COD Refused",
                "email": "cod-refused@example.com",
                "phone": "098222333",
                "cityProvince": "Siem Reap",
                "streetAddress": "Road 6",
                "shippingMethod": "provincial",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 3, "quantity": 2, "size": "M"}],
        },
    )
    assert cod_resp.status_code == 201
    cod_code = cod_resp.get_json()["order"]["id"]
    assert (
        client.patch(
            f"/api/admin/orders/{cod_code}/status", json={"status": "shipped"}
        ).status_code
        == 200
    )
    refused = client.patch(
        f"/api/admin/orders/{cod_code}/status", json={"status": "cancelled"}
    )
    assert refused.status_code == 200
    assert refused.get_json()["order"]["status"] == "cancelled"
    assert refused.get_json()["order"]["paymentStatus"] == "failed"
    db.session.expire_all()
    assert db.session.get(Product, 3).stock == p3_initial


def _place_order(client, method: str, email: str) -> dict:
    resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Sophea Chan",
                "email": email,
                "phone": "012111222",
                "cityProvince": "Siem Reap",
                "streetAddress": "National Road 6",
                "shippingMethod": "provincial",
                "paymentMethod": method,
            },
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    return resp.get_json()["order"]


def _expire_khqr(order_code: str) -> None:
    order = db.session.query(Order).filter_by(order_code=order_code).one()
    order.latest_payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.session.commit()


def test_admin_order_endpoints_sweep_expired_khqr_orders(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    codes = [
        _place_order(client, "khqr", f"expired{idx}@example.com")["id"]
        for idx in range(3)
    ]

    _expire_khqr(codes[0])
    marked_paid = client.patch(
        f"/api/admin/orders/{codes[0]}/status", json={"status": "paid"}
    )
    assert marked_paid.status_code == 409

    _expire_khqr(codes[1])
    detail = client.get(f"/api/admin/orders/{codes[1]}").get_json()["order"]
    assert detail["status"] == "cancelled"

    _expire_khqr(codes[2])
    listed = client.get("/api/admin/orders").get_json()
    assert {order["status"] for order in listed["orders"]} == {"cancelled"}
    assert listed["summary"]["pendingPayment"] == 0


def test_admin_orders_summary_separates_paid_revenue_from_unpaid_cod(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)
    khqr = _place_order(client, "khqr", "khqr@example.com")
    cod = _place_order(client, "cod", "cod@example.com")
    client.patch(f"/api/admin/orders/{khqr['id']}/status", json={"status": "paid"})

    summary = client.get("/api/admin/orders?page=1&per_page=1").get_json()["summary"]
    assert summary == {
        "pendingPayment": 0,
        "paidRevenue": khqr["total"],
        "unpaidCodTotal": cod["total"],
        "unpaidCodCount": 1,
    }

    for status in ("shipped", "delivered"):
        client.patch(f"/api/admin/orders/{cod['id']}/status", json={"status": status})
    summary = client.get("/api/admin/orders").get_json()["summary"]
    assert summary["paidRevenue"] == khqr["total"] + cod["total"]
    assert summary["unpaidCodCount"] == 0


def test_admin_order_status_update_emits_signal_without_unread_alert(
    app, client, monkeypatch
):
    from app.models import AdminAlert
    from app.services import notifications as notif_service

    _seed_and_login(client, monkeypatch)
    signals = []
    monkeypatch.setattr(
        notif_service,
        "publish_supabase_admin_signal",
        lambda event, payload, cfg: signals.append((event, payload)) or True,
    )

    resp = client.post(
        "/api/orders",
        json={
            "customer": {
                "name": "Maly Sok",
                "email": "maly@example.com",
                "phone": "012444555",
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Chamkar Mon",
                "streetAddress": "House #5, St 450",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "cod",
            },
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    order_code = resp.get_json()["order"]["id"]
    initial_alert_count = db.session.query(AdminAlert).count()

    patch_resp = client.patch(
        f"/api/admin/orders/{order_code}/status",
        json={"status": "shipped"},
    )
    assert patch_resp.status_code == 200
    assert db.session.query(AdminAlert).count() == initial_alert_count
    assert signals[-1][1]["eventType"] == "order_status_updated"
    assert signals[-1][1]["orderCode"] == order_code
    assert signals[-1][1]["status"] == "shipped"


def test_admin_orders_payment_date_filters_and_status_counts(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    khqr_order = _place_order(client, "khqr", "filter-khqr@example.com")
    cod_order = _place_order(client, "cod", "filter-cod@example.com")
    old_order = _place_order(client, "khqr", "filter-old@example.com")

    old_row = db.session.query(Order).filter_by(order_code=old_order["id"]).one()
    old_row.created_at = datetime(2026, 11, 10, 5, 0, tzinfo=timezone.utc)
    db.session.commit()

    assert (
        client.patch(
            f"/api/admin/orders/{old_order['id']}/status", json={"status": "paid"}
        ).status_code
        == 200
    )

    assert client.get("/api/admin/orders?payment_method=bitcoin").status_code == 400
    assert client.get("/api/admin/orders?date_from=2026-13-01").status_code == 400
    assert client.get("/api/admin/orders?date_to=not-a-date").status_code == 400
    assert (
        client.get("/api/admin/orders?date_from=2026-12-10&date_to=2026-12-01").status_code
        == 400
    )

    all_resp = client.get("/api/admin/orders?status=pending_payment").get_json()
    assert [o["id"] for o in all_resp["orders"]] == [khqr_order["id"]]
    # statusCounts stays scoped to pre-status filters so all tabs show real counts.
    assert all_resp["statusCounts"] == {
        "all": 3,
        "pending_payment": 1,
        "paid": 1,
        "processing": 1,
        "shipped": 0,
        "delivered": 0,
        "cancelled": 0,
    }

    cod_resp = client.get("/api/admin/orders?payment_method=cod").get_json()
    assert [o["id"] for o in cod_resp["orders"]] == [cod_order["id"]]
    assert cod_resp["statusCounts"]["all"] == 1
    assert cod_resp["statusCounts"]["processing"] == 1
    assert cod_resp["statusCounts"]["pending_payment"] == 0

    nov_resp = client.get(
        "/api/admin/orders?date_from=2026-11-10&date_to=2026-11-10"
    ).get_json()
    assert [o["id"] for o in nov_resp["orders"]] == [old_order["id"]]
    assert nov_resp["statusCounts"]["paid"] == 1

