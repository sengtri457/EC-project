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


def _place_order(client, *, method: str, email: str, product_id: int, qty: int = 1, size: str = "M") -> dict:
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
            "items": [{"productId": product_id, "quantity": qty, "size": size}],
        },
    )
    assert resp.status_code == 201
    return resp.get_json()["order"]


def test_dashboard_requires_admin_auth(app, client, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "admin@clothes-shop.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass123!")
    monkeypatch.setenv("ADMIN_NAME", "Clothes Shop Admin")
    seed_database()

    assert client.get("/api/admin/analytics/dashboard").status_code == 401


def test_dashboard_validates_query_parameters(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    assert client.get("/api/admin/analytics/dashboard?range=14d").status_code == 400
    assert (
        client.get("/api/admin/analytics/dashboard?low_stock_threshold=0").status_code
        == 400
    )
    assert (
        client.get("/api/admin/analytics/dashboard?low_stock_threshold=101").status_code
        == 400
    )
    assert (
        client.get("/api/admin/analytics/dashboard?low_stock_threshold=abc").status_code
        == 400
    )


def test_dashboard_empty_orders_and_range_lengths(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)

    for range_key, expected_days in (("7d", 7), ("30d", 30), ("90d", 90)):
        resp = client.get(f"/api/admin/analytics/dashboard?range={range_key}")
        assert resp.status_code == 200
        data = resp.get_json()
        assert data["summary"]["paidRevenue"] == 0.0
        assert data["summary"]["totalOrders"] == 0
        assert data["summary"]["activeProducts"] == 26
        assert data["sales"]["range"] == range_key
        assert data["sales"]["timezone"] == "Asia/Phnom_Penh"
        assert len(data["sales"]["dailySales"]) == expected_days
        assert data["sales"]["grossRevenue"] == 0.0
        assert data["sales"]["averageOrderValue"] == 0.0
        assert data["recentOrders"] == []
        assert data["topProducts"] == []


def test_dashboard_revenue_cod_refunds_expiry_top_products_and_low_stock(
    app, client, monkeypatch
):
    _seed_and_login(client, monkeypatch)

    # 1. Paid KHQR order on product 3
    khqr_paid = _place_order(client, method="khqr", email="p1@example.com", product_id=3, qty=2)
    assert (
        client.patch(
            f"/api/admin/orders/{khqr_paid['id']}/status", json={"status": "paid"}
        ).status_code
        == 200
    )

    # 2. Unpaid COD order on product 1 (excluded from paidRevenue until delivered)
    cod_unpaid = _place_order(client, method="cod", email="p2@example.com", product_id=1, qty=1)

    # 3. Cancelled paid order (counted in refundedAmount & cancelledOrders, excluded from paidRevenue)
    khqr_refund = _place_order(client, method="khqr", email="p3@example.com", product_id=1, qty=1)
    assert (
        client.patch(
            f"/api/admin/orders/{khqr_refund['id']}/status", json={"status": "paid"}
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/admin/orders/{khqr_refund['id']}/status", json={"status": "cancelled"}
        ).status_code
        == 200
    )

    # 4. Expired KHQR order should be swept to cancelled
    khqr_expired = _place_order(client, method="khqr", email="p4@example.com", product_id=1, qty=1)
    expired_row = db.session.query(Order).filter_by(order_code=khqr_expired["id"]).one()
    expired_row.latest_payment.expires_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    db.session.commit()

    # 5. Order for a product that gets deleted afterward (ON DELETE SET NULL safety)
    temp_resp = client.post(
        "/api/admin/products",
        json={
            "name": "Archive Capsule Tee",
            "description": "Limited piece",
            "price": 40,
            "stock": 3,
            "image_url": "/collection/temp.webp",
            "status": "active",
            "sizes": ["M"],
        },
    )
    assert temp_resp.status_code == 201
    temp_id = temp_resp.get_json()["product"]["id"]
    deleted_prod_order = _place_order(
        client, method="khqr", email="p5@example.com", product_id=temp_id, qty=1, size="M"
    )
    assert (
        client.patch(
            f"/api/admin/orders/{deleted_prod_order['id']}/status", json={"status": "paid"}
        ).status_code
        == 200
    )
    assert client.delete(f"/api/admin/products/{temp_id}").status_code == 200

    # Set a product low stock so lowStockItems returns deterministic rows
    low_prod = db.session.get(Product, 1)
    low_prod.stock = 2
    for row in low_prod.size_rows:
        row.stock = 0 if row.size_label == "S" else 1
    db.session.commit()

    resp = client.get("/api/admin/analytics/dashboard?range=7d&low_stock_threshold=5")
    assert resp.status_code == 200
    data = resp.get_json()
    summary = data["summary"]

    expected_paid = round(khqr_paid["total"] + deleted_prod_order["total"], 2)
    assert summary["paidRevenue"] == expected_paid
    assert summary["paidOrders"] == 2
    assert summary["totalOrders"] == 5
    assert summary["pendingPaymentOrders"] == 0
    assert summary["processingOrders"] == 1
    assert summary["cancelledOrders"] == 2
    assert summary["unpaidCodTotal"] == cod_unpaid["total"]
    assert summary["unpaidCodCount"] == 1
    assert summary["refundedAmount"] == khqr_refund["total"]
    assert summary["lowStockProducts"] >= 1
    assert summary["lowStockSizes"] >= 1
    assert summary["lowStockThreshold"] == 5

    assert data["sales"]["grossRevenue"] == expected_paid
    assert data["sales"]["paidOrders"] == 2
    assert data["sales"]["averageOrderValue"] == round(expected_paid / 2, 2)
    assert len(data["recentOrders"]) == 5
    assert data["recentOrders"][0]["id"] == deleted_prod_order["id"]

    top_titles = [item["title"] for item in data["topProducts"]]
    assert "Thermal Long Sleeve" in top_titles
    assert "Archive Capsule Tee" in top_titles
    deleted_row = next(
        item for item in data["topProducts"] if item["title"] == "Archive Capsule Tee"
    )
    assert deleted_row["productId"] is None
    assert deleted_row["currentStock"] is None

    assert any(item["id"] == 1 and len(item["lowSizes"]) > 0 for item in data["lowStockItems"])

    # Deliver the COD order and confirm it enters paidRevenue
    for next_status in ("shipped", "delivered"):
        assert (
            client.patch(
                f"/api/admin/orders/{cod_unpaid['id']}/status",
                json={"status": next_status},
            ).status_code
            == 200
        )

    after_cod = client.get("/api/admin/analytics/dashboard?range=7d").get_json()
    assert after_cod["summary"]["paidRevenue"] == round(
        expected_paid + cod_unpaid["total"], 2
    )
    assert after_cod["summary"]["unpaidCodCount"] == 0
    assert after_cod["summary"]["paidOrders"] == 3
    assert after_cod["sales"]["paidOrders"] == 3


def test_dashboard_excludes_old_paid_orders_from_sales_window(app, client, monkeypatch):
    _seed_and_login(client, monkeypatch)
    old_order = _place_order(client, method="khqr", email="old@example.com", product_id=3, qty=1)
    assert (
        client.patch(
            f"/api/admin/orders/{old_order['id']}/status", json={"status": "paid"}
        ).status_code
        == 200
    )
    row = db.session.query(Order).filter_by(order_code=old_order["id"]).one()
    old_ts = datetime.now(timezone.utc) - timedelta(days=45)
    row.created_at = old_ts
    row.latest_payment.paid_at = old_ts
    db.session.commit()

    data_30d = client.get("/api/admin/analytics/dashboard?range=30d").get_json()
    assert data_30d["summary"]["paidRevenue"] == old_order["total"]
    assert data_30d["sales"]["grossRevenue"] == 0.0
    assert data_30d["sales"]["paidOrders"] == 0
    assert data_30d["topProducts"] == []

    data_90d = client.get("/api/admin/analytics/dashboard?range=90d").get_json()
    assert data_90d["sales"]["grossRevenue"] == old_order["total"]
    assert data_90d["sales"]["paidOrders"] == 1
    assert len(data_90d["topProducts"]) == 1
