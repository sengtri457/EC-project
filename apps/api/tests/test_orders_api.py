from datetime import datetime, timedelta, timezone
from decimal import Decimal
from app.extensions import db
from app.models import Customer, Order, OrderItem, Payment, Product
from app.routes import orders as orders_route
from app.seed import seed_database
from app.services.khqr import verify_khqr_crc
from app.services.pricing import calculate_shipping, calculate_totals


def _seed(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "TestPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Admin")
    seed_database()


def _base_customer(**overrides) -> dict:
    data = {
        "name": "Sophea Chan",
        "email": "Sophea@Example.com",
        "phone": "012 345 678",
        "telegram": "@sopheachan",
        "cityProvince": "Phnom Penh",
        "khanDistrict": "Boeng Keng Kang (BKK)",
        "sangkatCommune": "Boeung Keng Kang 1",
        "streetAddress": "House #42, St 310",
        "landmark": "Near Independence Monument",
        "shippingMethod": "phnom_penh_express",
        "paymentMethod": "khqr",
        "orderNotes": "Leave at lobby",
    }
    data.update(overrides)
    return data


def test_pricing_rules_match_unified_cambodia_rates():
    assert calculate_shipping(Decimal("29.99"), "phnom_penh_express", "Phnom Penh") == Decimal("1.50")
    assert calculate_shipping(Decimal("29.99"), "phnom_penh_express", "phnom penh") == Decimal("1.50")
    assert calculate_shipping(Decimal("29.99"), "phnom_penh_express", "PHNOM PENH") == Decimal("1.50")
    assert calculate_shipping(Decimal("30.00"), "phnom_penh_express", "Phnom Penh") == Decimal("0.00")
    assert calculate_shipping(Decimal("29.99"), "phnom_penh_standard", "phnom penh") == Decimal("1.00")
    assert calculate_shipping(Decimal("30.00"), "phnom_penh_standard", "Phnom Penh") == Decimal("0.00")
    assert calculate_shipping(Decimal("120.00"), "provincial", "Phnom Penh") == Decimal("2.50")
    assert calculate_shipping(Decimal("120.00"), "phnom_penh_express", "Siem Reap") == Decimal("2.50")

    totals = calculate_totals(Decimal("25.00"), "phnom_penh_standard", "Phnom Penh")
    assert totals["subtotal"] == Decimal("25.00")
    assert totals["shipping_cost"] == Decimal("1.00")
    assert totals["tax"] == Decimal("0.00")
    assert totals["total"] == Decimal("26.00")
    assert totals["total_khr"] == 106600


def test_create_khqr_order_recalculates_prices_decrements_stock_and_persists_3nf(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [{"productId": 1, "quantity": 2, "price": 0.01, "size": "M"}],
            "subtotal": 0.01,
            "total": 0.01,
        },
    )
    assert resp.status_code == 201
    body = resp.get_json()
    order = body["order"]
    khqr = body["khqr"]

    assert order["subtotal"] == 440.0
    assert order["shippingCost"] == 0.0
    assert order["tax"] == 0.0
    assert order["total"] == 440.0
    assert order["totalKhr"] == 1804000
    assert order["status"] == "pending_payment"
    assert order["paymentStatus"] == "pending"
    assert order["paidAt"] is None
    assert order["customer"]["email"] == "sophea@example.com"
    assert order["customer"]["paymentMethod"] == "khqr"
    assert len(order["items"]) == 1
    assert order["items"][0]["price"] == 220.0
    assert order["items"][0]["lineTotal"] == 440.0

    assert khqr["qr_string"].startswith("000201010212")
    assert verify_khqr_crc(khqr["qr_string"]) is True
    assert len(khqr["md5"]) == 32
    assert khqr["mode"] == "demo"
    assert khqr["allowDemoConfirm"] is True

    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock - 2
    assert db.session.query(Customer).count() == 1
    assert db.session.query(Order).count() == 1
    assert db.session.query(OrderItem).count() == 1
    payment = db.session.query(Payment).one()
    assert payment.method == "khqr"
    assert payment.khqr_payload == khqr["qr_string"]
    assert payment.khqr_md5 == khqr["md5"]

    second_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(name="Sophea Office", streetAddress="St 2004"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert second_resp.status_code == 201
    assert db.session.query(Customer).count() == 1
    orders = db.session.query(Order).order_by(Order.id.asc()).all()
    assert len(orders) == 2
    assert orders[0].recipient_name == "Sophea Chan"
    assert orders[1].recipient_name == "Sophea Office"


def test_create_order_validation_and_atomic_stock_rollback(app, client, monkeypatch):
    _seed(monkeypatch)
    inactive = Product(
        title="Archive Coat",
        slug="archive-coat",
        description="Inactive item.",
        price=Decimal("100.00"),
        stock=5,
        image_url="/archive.webp",
        status="inactive",
    )
    db.session.add(inactive)
    db.session.commit()
    p1_stock = db.session.get(Product, 1).stock
    p39_stock = db.session.get(Product, 39).stock

    missing_email = client.post(
        "/api/orders",
        json={"customer": _base_customer(email=""), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert missing_email.status_code == 400

    bad_email = client.post(
        "/api/orders",
        json={"customer": _base_customer(email="not-an-email"), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert bad_email.status_code == 400

    short_phone = client.post(
        "/api/orders",
        json={"customer": _base_customer(phone="1234"), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert short_phone.status_code == 400

    empty_items = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": []},
    )
    assert empty_items.status_code == 400

    inactive_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [
                {"productId": 1, "quantity": 1, "size": "M"},
                {"productId": inactive.id, "quantity": 1},
            ],
        },
    )
    assert inactive_resp.status_code == 400

    low_stock_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [
                {"productId": 1, "quantity": 1, "size": "M"},
                {"productId": 39, "quantity": p39_stock + 5, "size": "M"},
            ],
        },
    )
    assert low_stock_resp.status_code == 409

    dup_stock_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [
                {"productId": 39, "quantity": 6, "size": "M"},
                {"productId": 39, "quantity": 6, "size": "M"},
            ],
        },
    )
    assert dup_stock_resp.status_code == 409

    db.session.expire_all()
    assert db.session.get(Product, 1).stock == p1_stock
    assert db.session.get(Product, 39).stock == p39_stock
    assert db.session.query(Order).count() == 0


def test_confirm_demo_and_verify_khqr_endpoints(app, client, monkeypatch):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert created.status_code == 201
    created_body = created.get_json()
    order_code = created_body["order"]["id"]
    token = created_body["receiptToken"]

    lookup = client.get(f"/api/orders/{order_code}?token={token}")
    assert lookup.status_code == 200
    lookup_body = lookup.get_json()
    assert lookup_body["order"]["id"] == order_code
    assert lookup_body["khqr"]["qr_string"].startswith("000201010212")

    assert client.get("/api/orders/ORD-MISSING-000").status_code == 404

    unconfigured = client.post(f"/api/orders/{order_code}/khqr/verify?token={token}")
    assert unconfigured.status_code == 200
    unconf_body = unconfigured.get_json()
    assert unconf_body["verification"]["configured"] is False
    assert unconf_body["paid"] is False
    assert unconf_body["order"]["status"] == "pending_payment"

    confirmed = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert confirmed.status_code == 200
    conf_body = confirmed.get_json()
    assert conf_body["confirmed"] is True
    assert conf_body["order"]["status"] == "paid"
    assert conf_body["order"]["paymentStatus"] == "paid"
    first_paid_at = conf_body["order"]["paidAt"]
    assert first_paid_at is not None
    assert conf_body["order"]["payment"]["externalRef"] == f"DEMO-{order_code}"

    second_confirm = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert second_confirm.status_code == 200
    assert second_confirm.get_json()["order"]["paidAt"] == first_paid_at

    app.config["KHQR_ALLOW_DEMO_CONFIRM"] = False
    forbidden = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert forbidden.status_code == 403

    app.config["KHQR_ALLOW_DEMO_CONFIRM"] = True
    app.config["BAKONG_API_TOKEN"] = "live-test-token"
    second_order = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 3, "quantity": 1, "size": "M"}]},
    )
    second_body = second_order.get_json()
    second_code = second_body["order"]["id"]
    second_token = second_body["receiptToken"]

    monkeypatch.setattr(
        orders_route,
        "check_bakong_payment",
        lambda md5_hash, api_base_url, api_token: {
            "configured": True,
            "paid": True,
            "status": "PAID",
        },
    )
    verified = client.post(f"/api/orders/{second_code}/khqr/verify?token={second_token}")
    assert verified.status_code == 200
    ver_body = verified.get_json()
    assert ver_body["paid"] is True
    assert ver_body["order"]["status"] == "paid"
    assert ver_body["order"]["paymentStatus"] == "paid"
    assert ver_body["order"]["paidAt"] is not None


def test_create_cod_order_sets_processing_and_pending_payment(app, client, monkeypatch):
    _seed(monkeypatch)
    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince="Siem Reap", paymentMethod="cod"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    body = resp.get_json()
    order = body["order"]
    assert "khqr" not in body
    assert order["shippingCost"] == 2.5
    assert order["total"] == 97.5
    assert order["status"] == "processing"
    assert order["paymentStatus"] == "pending"
    assert order["customer"]["paymentMethod"] == "cod"
    cod_token = body["receiptToken"]

    assert client.post(f"/api/orders/{order['id']}/khqr/confirm-demo?token={cod_token}").status_code == 400
    assert client.post(f"/api/orders/{order['id']}/khqr/verify?token={cod_token}").status_code == 400


def test_khqr_verify_and_demo_confirm_rejected_for_cancelled_order(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert created.status_code == 201
    created_body = created.get_json()
    order_code = created_body["order"]["id"]
    token = created_body["receiptToken"]

    order = db.session.query(Order).filter_by(order_code=order_code).one()
    order.status = "cancelled"
    db.session.commit()

    demo_resp = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert demo_resp.status_code == 409

    verify_resp = client.post(f"/api/orders/{order_code}/khqr/verify?token={token}")
    assert verify_resp.status_code == 409


def test_card_payment_rejected_when_demo_card_disabled(app, client, monkeypatch):
    _seed(monkeypatch)
    app.config["ALLOW_DEMO_CARD_PAYMENT"] = False

    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="card"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["field"] == "paymentMethod"


def test_get_order_requires_receipt_token_or_admin_session(app, client, monkeypatch):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1, "size": "M"}]},
    )
    assert created.status_code == 201
    body = created.get_json()
    order_code = body["order"]["id"]
    receipt_token = body["receiptToken"]
    assert len(receipt_token) >= 24

    assert client.get(f"/api/orders/{order_code}").status_code == 403
    assert client.get(f"/api/orders/{order_code}?token=wrong").status_code == 403
    assert client.post(f"/api/orders/{order_code}/khqr/verify").status_code == 403
    assert client.post(f"/api/orders/{order_code}/khqr/confirm-demo").status_code == 403

    ok_resp = client.get(f"/api/orders/{order_code}?token={receipt_token}")
    assert ok_resp.status_code == 200
    assert ok_resp.get_json()["order"]["id"] == order_code

    verify_ok = client.post(f"/api/orders/{order_code}/khqr/verify?token={receipt_token}")
    assert verify_ok.status_code == 200

    confirm_ok = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={receipt_token}")
    assert confirm_ok.status_code == 200

    admin_login = client.post(
        "/api/admin/login",
        json={"email": "admin@clothes-shop.com", "password": "TestPass123!"},
    )
    assert admin_login.status_code == 200
    assert client.get(f"/api/orders/{order_code}").status_code == 200


def test_expire_stale_khqr_orders_cancels_and_restocks(app, client, monkeypatch):
    from app.services.orders import expire_stale_khqr_orders

    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    created = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 2, "size": "M"}]},
    )
    assert created.status_code == 201
    body = created.get_json()
    order_code = body["order"]["id"]
    receipt_token = body["receiptToken"]

    order = db.session.query(Order).filter_by(order_code=order_code).one()
    payment = order.latest_payment
    assert payment.expires_at is not None
    payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.session.commit()

    expired_count = expire_stale_khqr_orders()
    assert expired_count == 1
    db.session.expire_all()

    refreshed = db.session.query(Order).filter_by(order_code=order_code).one()
    assert refreshed.status == "cancelled"
    assert refreshed.latest_payment.status == "expired"
    assert db.session.get(Product, 1).stock == initial_stock

    verify_expired = client.post(
        f"/api/orders/{order_code}/khqr/verify?token={receipt_token}"
    )
    assert verify_expired.status_code == 409

    # Also test lazy expiry directly inside verify_order_khqr.
    second = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 3, "quantity": 1, "size": "M"}]},
    )
    second_body = second.get_json()
    second_code = second_body["order"]["id"]
    second_token = second_body["receiptToken"]
    second_order = db.session.query(Order).filter_by(order_code=second_code).one()
    second_order.latest_payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    db.session.commit()

    lazy_verify = client.post(
        f"/api/orders/{second_code}/khqr/verify?token={second_token}"
    )
    assert lazy_verify.status_code == 409
    db.session.expire_all()
    assert db.session.query(Order).filter_by(order_code=second_code).one().status == "cancelled"


def test_order_validation_rejects_empty_street_phone_bounds_and_missing_khan(
    app, client, monkeypatch
):
    _seed(monkeypatch)

    empty_street = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(streetAddress="", address=""),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert empty_street.status_code == 400
    assert empty_street.get_json()["field"] == "streetAddress"

    missing_khan = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince="Phnom Penh", khanDistrict=""),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert missing_khan.status_code == 400
    assert missing_khan.get_json()["field"] == "khanDistrict"

    long_phone = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(phone="0123456789012345"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert long_phone.status_code == 400
    assert long_phone.get_json()["field"] == "phone"


def test_guest_checkout_does_not_overwrite_existing_customer_profile(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    first = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(name="Sophea Chan", phone="012345678"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert first.status_code == 201

    second = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(name="Other Name", phone="099999999"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert second.status_code == 201

    customer = db.session.query(Customer).filter_by(email="sophea@example.com").one()
    assert customer.full_name == "Sophea Chan"
    assert customer.phone == "012345678"

    orders = db.session.query(Order).order_by(Order.id.asc()).all()
    assert orders[1].recipient_name == "Other Name"
    assert orders[1].recipient_phone == "099999999"


def test_order_requires_valid_size_and_updates_and_restores_size_stock(
    app, client, monkeypatch
):
    from app.services.orders import update_order_status

    _seed(monkeypatch)
    missing_size = client.post(
        "/api/orders",
        json={"customer": _base_customer(), "items": [{"productId": 1, "quantity": 1}]},
    )
    assert missing_size.status_code == 400
    assert missing_size.get_json()["field"] == "items"

    invalid_size = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [{"productId": 1, "quantity": 1, "size": "XXXL"}],
        },
    )
    assert invalid_size.status_code == 400
    assert invalid_size.get_json()["field"] == "items"

    product = db.session.get(Product, 1)
    size_m_before = next(row for row in product.size_rows if row.size_label == "M").stock
    size_l_before = next(row for row in product.size_rows if row.size_label == "L").stock
    total_before = product.stock

    over_size_stock = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [
                {"productId": 1, "quantity": 1, "size": "L"},
                {"productId": 1, "quantity": size_m_before + 1, "size": "M"},
            ],
        },
    )
    assert over_size_stock.status_code == 409
    db.session.expire_all()
    product_check = db.session.get(Product, 1)
    assert next(r for r in product_check.size_rows if r.size_label == "L").stock == size_l_before
    assert product_check.stock == total_before

    ok_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(),
            "items": [
                {"productId": 1, "quantity": 1, "size": "M"},
                {"productId": 1, "quantity": 2, "size": "L"},
            ],
        },
    )
    assert ok_resp.status_code == 201
    order_data = ok_resp.get_json()["order"]
    items_by_size = {item["size"]: item for item in order_data["items"]}
    assert set(items_by_size.keys()) == {"M", "L"}
    assert items_by_size["M"]["quantity"] == 1
    assert items_by_size["L"]["quantity"] == 2

    db.session.expire_all()
    product_after = db.session.get(Product, 1)
    assert next(r for r in product_after.size_rows if r.size_label == "M").stock == size_m_before - 1
    assert next(r for r in product_after.size_rows if r.size_label == "L").stock == size_l_before - 2
    assert product_after.stock == total_before - 3

    order = db.session.query(Order).filter_by(order_code=order_data["id"]).one()
    update_order_status(order, "cancelled")
    db.session.expire_all()
    restored = db.session.get(Product, 1)
    assert next(r for r in restored.size_rows if r.size_label == "M").stock == size_m_before
    assert next(r for r in restored.size_rows if r.size_label == "L").stock == size_l_before
    assert restored.stock == total_before


def test_order_lookup_requires_matching_order_code_and_contact(app, client, monkeypatch):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="track@example.com", phone="012555666"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert created.status_code == 201
    order_code = created.get_json()["order"]["id"]

    missing_fields = client.post("/api/orders/lookup", json={"orderCode": order_code})
    assert missing_fields.status_code == 400

    mismatch = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "wrong@example.com"},
    )
    assert mismatch.status_code == 404

    unknown_code = client.post(
        "/api/orders/lookup",
        json={"orderCode": "ORD-MISSING-000", "contact": "track@example.com"},
    )
    assert unknown_code.status_code == 404

    ok_email = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "TRACK@example.com"},
    )
    assert ok_email.status_code == 200
    email_body = ok_email.get_json()
    assert email_body["order"]["id"] == order_code
    assert email_body["receiptToken"]

    ok_phone = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code, "contact": "012 555 666"},
    )
    assert ok_phone.status_code == 200
    assert ok_phone.get_json()["order"]["id"] == order_code

    ok_lower_code = client.post(
        "/api/orders/lookup",
        json={"orderCode": order_code.lower(), "contact": "track@example.com"},
    )
    assert ok_lower_code.status_code == 200
    assert ok_lower_code.get_json()["order"]["id"] == order_code


def test_order_case_insensitive_phnom_penh_and_customer_field_bounds(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    low_item = Product(
        title="Canvas Patch",
        slug="canvas-patch",
        description="Under free shipping threshold.",
        price=Decimal("10.00"),
        stock=5,
        image_url="/patch.webp",
        status="active",
    )
    db.session.add(low_item)
    db.session.commit()

    missing_khan = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince="phnom penh", khanDistrict=""),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert missing_khan.status_code == 400
    assert missing_khan.get_json()["field"] == "khanDistrict"

    ok_pp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(
                cityProvince="phnom penh",
                khanDistrict="Daun Penh",
                shippingMethod="phnom_penh_express",
            ),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert ok_pp.status_code == 201
    order = ok_pp.get_json()["order"]
    assert order["shippingCost"] == 1.5
    assert order["customer"]["cityProvince"] == "Phnom Penh"

    empty_city = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince=""),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert empty_city.status_code == 400
    assert empty_city.get_json()["field"] == "cityProvince"

    short_city = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(cityProvince="A"),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert short_city.status_code == 400
    assert short_city.get_json()["field"] == "cityProvince"

    bad_telegram = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(telegram="bad handle!"),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert bad_telegram.status_code == 400
    assert bad_telegram.get_json()["field"] == "telegram"

    long_notes = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(orderNotes="x" * 501),
            "items": [{"productId": low_item.id, "quantity": 1}],
        },
    )
    assert long_notes.status_code == 400
    assert long_notes.get_json()["field"] == "orderNotes"


def test_zero_dollar_khqr_and_provider_error_return_400_and_rollback_stock(
    app, client, monkeypatch
):
    from app.services import orders as orders_service

    _seed(monkeypatch)
    free_item = Product(
        title="Complimentary Tote",
        slug="complimentary-tote",
        description="Zero dollar promotional item.",
        price=Decimal("0.00"),
        stock=5,
        image_url="/tote.webp",
        status="active",
    )
    db.session.add(free_item)
    db.session.commit()

    monkeypatch.setattr(
        orders_service,
        "calculate_totals",
        lambda subtotal, shipping_method, city_province: {
            "subtotal": Decimal("0.00"),
            "shipping_cost": Decimal("0.00"),
            "tax": Decimal("0.00"),
            "total": Decimal("0.00"),
            "total_khr": 0,
        },
    )
    zero_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": free_item.id, "quantity": 1}],
        },
    )
    assert zero_resp.status_code == 400
    assert zero_resp.get_json()["field"] == "paymentMethod"
    db.session.expire_all()
    assert db.session.query(Order).count() == 0
    assert db.session.get(Product, free_item.id).stock == 5

    # Restore normal totals and verify KHQR provider ValueError returns 400 with rollback.
    from app.services import pricing as pricing_service

    monkeypatch.setattr(orders_service, "calculate_totals", pricing_service.calculate_totals)

    def _boom(**_kwargs):
        raise ValueError("amount must be greater than zero.")

    monkeypatch.setattr(orders_service, "generate_khqr", _boom)
    p1_stock = db.session.get(Product, 1).stock
    err_resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert err_resp.status_code == 400
    assert err_resp.get_json()["field"] == "paymentMethod"
    db.session.expire_all()
    assert db.session.query(Order).count() == 0
    assert db.session.get(Product, 1).stock == p1_stock


def test_khqr_order_supports_khr_currency(app, client, monkeypatch):
    _seed(monkeypatch)
    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
            "currency": "KHR",
        },
    )
    assert resp.status_code == 201
    body = resp.get_json()
    assert body["khqr"]["currency"] == "KHR"
    assert body["khqr"]["amount"] == body["order"]["totalKhr"]


def test_order_lookup_matches_normalized_cambodia_phone_formats(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    created = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="norm@example.com", phone="012 555 666"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert created.status_code == 201
    order_code = created.get_json()["order"]["id"]

    for variant in ("+855 12 555 666", "85512555666", "+855 012 555 666", "012555666"):
        resp = client.post(
            "/api/orders/lookup",
            json={"orderCode": order_code, "contact": variant},
        )
        assert resp.status_code == 200, f"Failed for {variant}"
        assert resp.get_json()["order"]["id"] == order_code


def test_checkout_config_reflects_demo_and_production_flags(app, client):
    app.config["ALLOW_DEMO_CARD_PAYMENT"] = False
    app.config["KHQR_ALLOW_DEMO_CONFIRM"] = False
    app.config["BAKONG_API_TOKEN"] = "live-token"

    prod_resp = client.get("/api/checkout/config")
    assert prod_resp.status_code == 200
    assert prod_resp.get_json() == {
        "allowDemoCard": False,
        "allowDemoAutofill": False,
        "khqrMode": "live",
        "allowDemoConfirm": False,
        "supportedKhqrCurrencies": ["USD", "KHR"],
    }

    app.config["ALLOW_DEMO_CARD_PAYMENT"] = True
    app.config["KHQR_ALLOW_DEMO_CONFIRM"] = True
    app.config["BAKONG_API_TOKEN"] = ""

    dev_resp = client.get("/api/checkout/config")
    assert dev_resp.status_code == 200
    assert dev_resp.get_json() == {
        "allowDemoCard": True,
        "allowDemoAutofill": True,
        "khqrMode": "demo",
        "allowDemoConfirm": True,
        "supportedKhqrCurrencies": ["USD", "KHR"],
    }


def test_create_order_idempotency_key_returns_original_without_double_decrement(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock
    payload = {
        "customer": _base_customer(email="idem@example.com"),
        "items": [{"productId": 1, "quantity": 2, "size": "M"}],
    }

    first = client.post(
        "/api/orders",
        json=payload,
        headers={"Idempotency-Key": "idem-order-001"},
    )
    assert first.status_code == 201
    first_body = first.get_json()

    second = client.post(
        "/api/orders",
        json=payload,
        headers={"Idempotency-Key": "idem-order-001"},
    )
    assert second.status_code == 200
    second_body = second.get_json()
    assert second_body["idempotentReplay"] is True
    assert second_body["order"]["id"] == first_body["order"]["id"]
    assert second_body["receiptToken"] == first_body["receiptToken"]
    assert second_body["khqr"]["md5"] == first_body["khqr"]["md5"]

    db.session.expire_all()
    assert db.session.query(Order).count() == 1
    assert db.session.get(Product, 1).stock == initial_stock - 2

    other_email = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="other@example.com"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
        headers={"Idempotency-Key": "idem-order-001"},
    )
    assert other_email.status_code == 409


def test_customer_cancel_pending_payment_order_restores_stock_and_blocks_non_pending(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    created = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 2, "size": "M"}],
        },
    )
    assert created.status_code == 201
    order_code = created.get_json()["order"]["id"]
    token = created.get_json()["receiptToken"]
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock - 2

    assert client.post(f"/api/orders/{order_code}/cancel").status_code == 403

    cancelled = client.post(f"/api/orders/{order_code}/cancel?token={token}")
    assert cancelled.status_code == 200
    body = cancelled.get_json()
    assert body["cancelled"] is True
    assert body["order"]["status"] == "cancelled"
    assert body["order"]["paymentStatus"] == "failed"
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    repeat = client.post(f"/api/orders/{order_code}/cancel?token={token}")
    assert repeat.status_code == 409
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock

    cod = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="cod"),
            "items": [{"productId": 3, "quantity": 1, "size": "M"}],
        },
    )
    assert cod.status_code == 201
    cod_code = cod.get_json()["order"]["id"]
    cod_token = cod.get_json()["receiptToken"]
    assert client.post(f"/api/orders/{cod_code}/cancel?token={cod_token}").status_code == 409

    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Owner Buyer",
            "email": "owner-cancel@example.com",
            "phone": "012888999",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    owned = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(email="owner-cancel@example.com", paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert owned.status_code == 201
    owned_code = owned.get_json()["order"]["id"]
    owned_cancel = client.post(f"/api/orders/{owned_code}/cancel")
    assert owned_cancel.status_code == 200
    assert owned_cancel.get_json()["order"]["status"] == "cancelled"
    db.session.expire_all()
    assert db.session.get(Product, 1).stock == initial_stock


def test_orders_unsafe_routes_reject_cross_origin_and_lookup_rate_limits(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    evil = {"Origin": "https://evil.example"}

    assert (
        client.post(
            "/api/orders",
            json={
                "customer": _base_customer(),
                "items": [{"productId": 1, "quantity": 1, "size": "M"}],
            },
            headers=evil,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/orders/lookup",
            json={"orderCode": "ORD-1", "contact": "a@b.com"},
            headers=evil,
        ).status_code
        == 403
    )
    assert client.post("/api/orders/ORD-1/cancel", headers=evil).status_code == 403
    assert client.post("/api/orders/ORD-1/khqr/verify", headers=evil).status_code == 403
    assert (
        client.post("/api/orders/ORD-1/khqr/confirm-demo", headers=evil).status_code
        == 403
    )

    for _ in range(orders_route.MAX_LOOKUP_ATTEMPTS):
        resp = client.post(
            "/api/orders/lookup",
            json={"orderCode": "ORD-MISSING", "contact": "nobody@example.com"},
        )
        assert resp.status_code == 404

    blocked = client.post(
        "/api/orders/lookup",
        json={"orderCode": "ORD-MISSING", "contact": "nobody@example.com"},
    )
    assert blocked.status_code == 429


def test_product_reads_expire_stale_khqr_orders_and_restore_stock(
    app, client, monkeypatch
):
    _seed(monkeypatch)
    initial_stock = db.session.get(Product, 1).stock

    created = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 2, "size": "M"}],
        },
    )
    assert created.status_code == 201
    order_code = created.get_json()["order"]["id"]
    order = db.session.query(Order).filter_by(order_code=order_code).one()
    order.latest_payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    db.session.commit()

    product_resp = client.get("/api/products/1")
    assert product_resp.status_code == 200
    assert product_resp.get_json()["product"]["stock"] == initial_stock
    db.session.expire_all()
    refreshed = db.session.query(Order).filter_by(order_code=order_code).one()
    assert refreshed.status == "cancelled"
    assert refreshed.latest_payment.status == "expired"


def test_order_creation_and_khqr_confirm_emit_idempotent_admin_alerts(
    app, client, monkeypatch
):
    from app.models import AdminAlert
    from app.services import notifications as notif_service

    _seed(monkeypatch)
    emitted = []
    monkeypatch.setattr(
        notif_service,
        "send_telegram_message",
        lambda text, cfg: (emitted.append(("tg", text)) or True, None),
    )
    monkeypatch.setattr(
        notif_service,
        "publish_supabase_admin_signal",
        lambda event, payload, cfg: emitted.append(("sb", payload)) or True,
    )
    app.config["TELEGRAM_BOT_TOKEN"] = "123:test"
    app.config["TELEGRAM_ADMIN_CHAT_IDS"] = ["1001"]

    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    assert resp.status_code == 201
    body = resp.get_json()
    order_code = body["order"]["id"]
    token = body["receiptToken"]

    created_alerts = db.session.query(AdminAlert).filter_by(order_code=order_code).all()
    assert len(created_alerts) == 1
    assert created_alerts[0].event_type == "order_created"

    confirm_1 = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    confirm_2 = client.post(f"/api/orders/{order_code}/khqr/confirm-demo?token={token}")
    assert confirm_1.status_code == 200
    assert confirm_2.status_code == 200

    all_alerts = (
        db.session.query(AdminAlert)
        .filter_by(order_code=order_code)
        .order_by(AdminAlert.id.asc())
        .all()
    )
    assert [a.event_type for a in all_alerts] == ["order_created", "payment_confirmed"]
    assert len([e for e in emitted if e[0] == "tg"]) == 2


def test_khqr_verify_emits_payment_alert_once(app, client, monkeypatch):
    from app.models import AdminAlert

    _seed(monkeypatch)
    resp = client.post(
        "/api/orders",
        json={
            "customer": _base_customer(paymentMethod="khqr"),
            "items": [{"productId": 1, "quantity": 1, "size": "M"}],
        },
    )
    body = resp.get_json()
    url = f"/api/orders/{body['order']['id']}/khqr/verify?token={body['receiptToken']}"
    events = lambda: [
        alert.event_type for alert in db.session.query(AdminAlert).order_by(AdminAlert.id)
    ]

    client.post(url)
    assert events() == ["order_created"]

    monkeypatch.setattr(
        orders_route, "check_bakong_payment", lambda *args, **kwargs: {"paid": True}
    )
    assert client.post(url).get_json()["paid"] is True
    assert client.post(url).get_json()["paid"] is True
    assert events() == ["order_created", "payment_confirmed"]
