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
                "streetAddress": "House #42, St 310",
                "shippingMethod": "phnom_penh_express",
                "paymentMethod": "khqr",
            },
            "items": [{"productId": 1, "quantity": 1}],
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
            "items": [{"productId": 3, "quantity": 2}],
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
