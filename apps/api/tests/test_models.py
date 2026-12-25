from decimal import Decimal
from app.extensions import db
from app.models import AdminUser, Product, Order, OrderItem


def test_admin_password_hashing(app):
    admin = AdminUser(email="admin@clothes-shop.com", name="Admin")
    admin.set_password("Secret123!")
    assert admin.password_hash != "Secret123!"
    assert admin.check_password("Secret123!") is True
    assert admin.check_password("wrong") is False
    assert admin.to_dict() == {"id": None, "email": "admin@clothes-shop.com", "name": "Admin"}


def test_product_defaults_and_serialization(app):
    p = Product(
        title="Raw Denim Jacket",
        slug="raw-denim-jacket",
        description="Heavyweight denim.",
        price=Decimal("220.00"),
        stock=10,
        image_url="/collection/ctrl-blazer.webp",
    )
    db.session.add(p)
    db.session.commit()

    payload = p.to_dict()
    assert payload["id"] == p.id
    assert payload["title"] == "Raw Denim Jacket"
    assert payload["name"] == "Raw Denim Jacket"
    assert payload["price"] == 220.0
    assert payload["stock"] == 10
    assert payload["status"] == "active"
    assert payload["thumbnail"] == "/collection/ctrl-blazer.webp"
    assert payload["image_url"] == "/collection/ctrl-blazer.webp"


def test_deleting_product_preserves_order_item_snapshot(app):
    p = Product(
        title="Linen Shirt",
        slug="linen-shirt",
        description="Breathable linen.",
        price=Decimal("45.00"),
        stock=5,
        image_url="/collection/ctrl-sweater.webp",
    )
    db.session.add(p)
    db.session.flush()

    order = Order(
        order_code="ORD-TEST-001",
        tracking_number="KH-1234567",
        customer_name="Sophea Chan",
        customer_email="sophea@example.com",
        customer_phone="012345678",
        shipping_address="House #42, St 310, BKK1, Phnom Penh, Cambodia",
        city_province="Phnom Penh",
        street_address="House #42, St 310",
        shipping_method="phnom_penh_express",
        payment_method="khqr",
        subtotal=Decimal("45.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("45.00"),
        total_khr=184500,
    )
    order.items.append(
        OrderItem(
            product_id=p.id,
            product_name=p.title,
            product_thumbnail=p.image_url,
            unit_price=p.price,
            quantity=1,
            line_total=Decimal("45.00"),
        )
    )
    db.session.add(order)
    db.session.commit()

    db.session.delete(p)
    db.session.commit()
    db.session.expire_all()

    saved_order = db.session.query(Order).filter_by(order_code="ORD-TEST-001").one()
    assert len(saved_order.items) == 1
    assert saved_order.items[0].product_name == "Linen Shirt"
    assert saved_order.items[0].unit_price == Decimal("45.00")
    assert saved_order.items[0].line_total == Decimal("45.00")
    assert saved_order.items[0].product_id is None

    serialized = saved_order.to_dict()
    assert serialized["id"] == "ORD-TEST-001"
    assert serialized["customer"]["name"] == "Sophea Chan"
    assert serialized["items"][0]["title"] == "Linen Shirt"
    assert serialized["items"][0]["productId"] == 0
