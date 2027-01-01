from app.seed import seed_database


def _seed(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Admin")
    seed_database()


def _base_customer(**overrides) -> dict:
    data = {
        "name": "Sophea Chan",
        "email": "sophea@example.com",
        "phone": "012 345 678",
        "telegram": "@sopheachan",
        "cityProvince": "Phnom Penh",
        "khanDistrict": "Boeng Keng Kang (BKK)",
        "sangkatCommune": "Boeung Keng Kang 1",
        "streetAddress": "House #42, St 310",
        "landmark": "Near Brown Coffee",
        "shippingMethod": "phnom_penh_express",
        "paymentMethod": "khqr",
    }
    data.update(overrides)
    return data


def test_customer_register_login_me_logout_lifecycle(app, client, monkeypatch):
    _seed(monkeypatch)

    assert client.get("/api/auth/me").status_code == 401

    assert (
        client.post(
            "/api/auth/register",
            json={"name": "A", "email": "bad", "phone": "123", "password": "short"},
        ).status_code
        == 400
    )

    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Sophea Chan",
            "email": "Sophea@Example.com",
            "phone": "012 345 678",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    user = reg.get_json()["user"]
    assert user["email"] == "sophea@example.com"
    assert user["name"] == "Sophea Chan"
    assert "password_hash" not in user
    assert "passwordHash" not in user
    assert "HttpOnly" in (reg.headers.get("Set-Cookie") or "")

    dup = client.post(
        "/api/auth/register",
        json={
            "name": "Another",
            "email": "sophea@example.com",
            "phone": "098111222",
            "password": "Password123!",
        },
    )
    assert dup.status_code == 409

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["user"]["email"] == "sophea@example.com"

    logout = client.post("/api/auth/logout")
    assert logout.status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    bad_login = client.post(
        "/api/auth/login",
        json={"email": "sophea@example.com", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    ok_login = client.post(
        "/api/auth/login",
        json={"email": "sophea@example.com", "password": "Password123!"},
    )
    assert ok_login.status_code == 200
    assert ok_login.get_json()["user"]["id"] == user["id"]


def test_customer_login_rate_limits_and_rejects_cross_origin(app, client, monkeypatch):
    _seed(monkeypatch)
    cross = client.post(
        "/api/auth/login",
        json={"email": "x@example.com", "password": "Password123!"},
        headers={"Origin": "https://evil.example"},
    )
    assert cross.status_code == 403

    for _ in range(5):
        resp = client.post(
            "/api/auth/login",
            json={"email": "missing@example.com", "password": "WrongPassword!"},
        )
        assert resp.status_code == 401

    blocked = client.post(
        "/api/auth/login",
        json={"email": "missing@example.com", "password": "WrongPassword!"},
    )
    assert blocked.status_code == 429


def test_customer_profile_update_and_change_password(app, client, monkeypatch):
    _seed(monkeypatch)
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Sophea Chan",
            "email": "profile@example.com",
            "phone": "012345678",
            "password": "OldPassword1!",
        },
    )
    assert reg.status_code == 201

    bad_addr = client.patch(
        "/api/auth/profile",
        json={
            "address": {
                "cityProvince": "Phnom Penh",
                "khanDistrict": "",
                "streetAddress": "House #12, St 63",
            }
        },
    )
    assert bad_addr.status_code == 400

    updated = client.patch(
        "/api/auth/profile",
        json={
            "name": "Sophea Updated",
            "phone": "012999888",
            "telegram": "@sophea_pp",
            "address": {
                "cityProvince": "Phnom Penh",
                "khanDistrict": "Boeng Keng Kang (BKK)",
                "sangkatCommune": "Boeung Keng Kang 1",
                "streetAddress": "House #12, St 63",
                "landmark": "Near Market",
            },
        },
    )
    assert updated.status_code == 200
    u = updated.get_json()["user"]
    assert u["name"] == "Sophea Updated"
    assert u["phone"] == "012999888"
    assert u["telegram"] == "@sophea_pp"
    assert u["address"]["khanDistrict"] == "Boeng Keng Kang (BKK)"

    assert (
        client.post(
            "/api/auth/change-password",
            json={"currentPassword": "Wrong", "newPassword": "NewPassword2!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/change-password",
            json={"currentPassword": "OldPassword1!", "newPassword": "short"},
        ).status_code
        == 400
    )

    changed = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "OldPassword1!", "newPassword": "NewPassword2!"},
    )
    assert changed.status_code == 200

    client.post("/api/auth/logout")
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "profile@example.com", "password": "NewPassword2!"},
        ).status_code
        == 200
    )


def test_customer_session_isolated_from_admin_session(app, client, monkeypatch):
    _seed(monkeypatch)
    assert (
        client.post(
            "/api/admin/login",
            json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "Dual User",
                "email": "dual@example.com",
                "phone": "012111222",
                "password": "Password123!",
            },
        ).status_code
        == 201
    )

    assert client.get("/api/admin/me").status_code == 200
    assert client.get("/api/auth/me").status_code == 200

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/admin/me").status_code == 200


def test_customer_order_history_pagination_status_and_summary(app, client, monkeypatch):
    _seed(monkeypatch)
    assert client.get("/api/auth/orders").status_code == 401

    assert (
        client.post(
            "/api/admin/login",
            json={"email": "admin@clothes-shop.com", "password": "AdminPass123!"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "Buyer One",
                "email": "buyer@example.com",
                "phone": "012333444",
                "password": "Password123!",
            },
        ).status_code
        == 201
    )

    o1 = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="buyer@example.com", paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    o2 = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="buyer@example.com", paymentMethod="khqr"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    o3 = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="buyer@example.com", paymentMethod="cod"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert o1.status_code == 201 and o2.status_code == 201 and o3.status_code == 201
    delivered_code = o2.get_json()["order"]["id"]
    assert (
        client.patch(
            f"/api/admin/orders/{delivered_code}/status",
            json={"status": "paid"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/admin/orders/{delivered_code}/status",
            json={"status": "shipped"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/admin/orders/{delivered_code}/status",
            json={"status": "delivered"},
        ).status_code
        == 200
    )

    paged = client.get("/api/auth/orders?page=1&per_page=2")
    assert paged.status_code == 200
    body = paged.get_json()
    assert body["total"] == 3
    assert body["page"] == 1
    assert body["perPage"] == 2
    assert body["pages"] == 2
    assert len(body["orders"]) == 2
    assert all(order.get("receiptToken") for order in body["orders"])
    assert body["summary"] == {
        "total": 3,
        "pendingPayment": 1,
        "active": 1,
        "delivered": 1,
    }

    pending_only = client.get("/api/auth/orders?status=pending_payment")
    assert pending_only.status_code == 200
    assert pending_only.get_json()["total"] == 1

    bad_status = client.get("/api/auth/orders?status=unknown")
    assert bad_status.status_code == 400


def test_customer_order_ownership_guest_upgrade_and_snapshot_isolation(
    app, client, monkeypatch
):
    _seed(monkeypatch)

    # Guest order 1 (mismatched phone claimant must NOT see this)
    guest_unmatched = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="hidden@example.com", phone="012555666"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert guest_unmatched.status_code == 201
    hidden_code = guest_unmatched.get_json()["order"]["id"]

    # Register with mismatched phone
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "Claimant",
                "email": "hidden@example.com",
                "phone": "099111222",
                "password": "Password123!",
            },
        ).status_code
        == 201
    )
    assert client.get("/api/auth/orders").get_json()["total"] == 0
    assert client.get(f"/api/orders/{hidden_code}").status_code == 403

    # Place gift order with a different recipient email while signed in
    gift = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(name="Gift Friend", email="friend@example.com"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert gift.status_code == 201
    gift_code = gift.get_json()["order"]["id"]
    history = client.get("/api/auth/orders").get_json()
    assert [o["id"] for o in history["orders"]] == [gift_code]
    assert client.get(f"/api/orders/{gift_code}").status_code == 200

    # Profile edits must leave historical order snapshot immutable
    client.patch("/api/auth/profile", json={"name": "New Profile Name", "phone": "088777666"})
    gift_detail = client.get(f"/api/orders/{gift_code}").get_json()["order"]
    assert gift_detail["customer"]["name"] == "Gift Friend"

    # Second customer gets 403 on first customer's order without token
    client.post("/api/auth/logout")
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "Other Buyer",
                "email": "other@example.com",
                "phone": "012444999",
                "password": "Password123!",
            },
        ).status_code
        == 201
    )
    assert client.get(f"/api/orders/{gift_code}").status_code == 403
    client.post("/api/auth/logout")

    # Guest order 2 (matching phone digits SHOULD retain prior guest order)
    guest_matched = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="match@example.com", phone="012 777 888"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert guest_matched.status_code == 201
    matched_code = guest_matched.get_json()["order"]["id"]
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "Matched Buyer",
                "email": "match@example.com",
                "phone": "012777888",
                "password": "Password123!",
            },
        ).status_code
        == 201
    )
    matched_history = client.get("/api/auth/orders").get_json()
    assert [o["id"] for o in matched_history["orders"]] == [matched_code]
    assert client.get(f"/api/orders/{matched_code}").status_code == 200


def test_customer_registration_claims_guest_orders_across_cambodia_phone_formats(
    app, client, monkeypatch
):
    _seed(monkeypatch)

    bad_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Bad Phone",
            "email": "badphone@example.com",
            "phone": "0123456789012345",
            "password": "Password123!",
        },
    )
    assert bad_reg.status_code == 400
    assert bad_reg.get_json()["field"] == "phone"

    guest_local = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="crossphone@example.com", phone="012 345 678"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert guest_local.status_code == 201
    local_code = guest_local.get_json()["order"]["id"]

    reg_intl = client.post(
        "/api/auth/register",
        json={
            "name": "Cross Phone",
            "email": "crossphone@example.com",
            "phone": "+855 12 345 678",
            "password": "Password123!",
        },
    )
    assert reg_intl.status_code == 201
    history = client.get("/api/auth/orders").get_json()
    assert [o["id"] for o in history["orders"]] == [local_code]

    bad_profile_phone = client.patch("/api/auth/profile", json={"phone": "1234"})
    assert bad_profile_phone.status_code == 400
    assert bad_profile_phone.get_json()["field"] == "phone"

    ok_profile_phone = client.patch(
        "/api/auth/profile", json={"phone": "096 123 4567"}
    )
    assert ok_profile_phone.status_code == 200
    client.post("/api/auth/logout")

    guest_ten_digit = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="tendigit@example.com", phone="+855 96 123 4567"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert guest_ten_digit.status_code == 201
    ten_digit_code = guest_ten_digit.get_json()["order"]["id"]

    reg_ten_digit = client.post(
        "/api/auth/register",
        json={
            "name": "Ten Digit",
            "email": "tendigit@example.com",
            "phone": "855961234567",
            "password": "Password123!",
        },
    )
    assert reg_ten_digit.status_code == 201
    ten_history = client.get("/api/auth/orders").get_json()
    assert [o["id"] for o in ten_history["orders"]] == [ten_digit_code]


def test_customer_password_rules_reject_whitespace_and_reuse(app, client, monkeypatch):
    _seed(monkeypatch)
    account = {
        "name": "Sophea Chan",
        "email": "rules@example.com",
        "phone": "012345678",
    }
    blank = client.post("/api/auth/register", json={**account, "password": " " * 8})
    assert blank.status_code == 400
    assert blank.get_json()["field"] == "password"

    assert (
        client.post(
            "/api/auth/register", json={**account, "password": "Password123!"}
        ).status_code
        == 201
    )
    for new_password in (" " * 8, "Password123!"):
        rejected = client.post(
            "/api/auth/change-password",
            json={"currentPassword": "Password123!", "newPassword": new_password},
        )
        assert rejected.status_code == 400
        assert rejected.get_json()["field"] == "newPassword"


def test_customer_profile_address_persistence_and_validation(app, client, monkeypatch):
    _seed(monkeypatch)
    client.post(
        "/api/auth/register",
        json={
            "name": "Sophea Chan",
            "email": "address@example.com",
            "phone": "012345678",
            "password": "Password123!",
        },
    )

    def patch(payload):
        return client.patch("/api/auth/profile", json=payload)

    district_only = patch(
        {"address": {"cityProvince": "Siem Reap", "khanDistrict": "Krong Siem Reap"}}
    )
    assert district_only.status_code == 200
    assert district_only.get_json()["user"]["address"]["cityProvince"] == "Siem Reap"

    assert patch({"address": {"cityProvince": "Kampot", "streetAddress": "12"}}).status_code == 400
    bad_telegram = patch({"telegram": "@no spaces"})
    assert bad_telegram.status_code == 400
    assert bad_telegram.get_json()["field"] == "telegram"

    unchanged = patch({"name": "Sophea Updated"}).get_json()["user"]
    assert unchanged["address"]["khanDistrict"] == "Krong Siem Reap"

    assert patch({"address": None}).get_json()["user"]["address"] is None
