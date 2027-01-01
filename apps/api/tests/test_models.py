from datetime import datetime, timezone
from decimal import Decimal
import pytest
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import (
    AdminAlert,
    AdminUser,
    Capsule,
    Category,
    Customer,
    Order,
    OrderItem,
    Payment,
    Product,
    ProductSize,
)


def _create_customer(email: str = "sophea@example.com") -> Customer:
    customer = Customer(
        full_name="Sophea Chan",
        email=email,
        phone="012345678",
        telegram="@sopheachan",
    )
    db.session.add(customer)
    db.session.flush()
    return customer


def _create_order(customer: Customer, order_code: str = "ORD-TEST-001") -> Order:
    return Order(
        order_code=order_code,
        tracking_number="KH-1234567",
        customer_id=customer.id,
        recipient_name=customer.full_name,
        recipient_email=customer.email,
        recipient_phone=customer.phone,
        recipient_telegram=customer.telegram,
        shipping_address="House #42, St 310, BKK1, Phnom Penh, Cambodia",
        city_province="Phnom Penh",
        street_address="House #42, St 310",
        shipping_method="phnom_penh_express",
        subtotal=Decimal("45.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("45.00"),
        total_khr=184500,
    )


def test_admin_password_hashing(app):
    admin = AdminUser(email="admin@clothes-shop.com", name="Admin")
    admin.set_password("Secret123!")
    assert admin.password_hash != "Secret123!"
    assert admin.check_password("Secret123!") is True
    assert admin.check_password("wrong") is False
    assert admin.to_dict() == {
        "id": None,
        "email": "admin@clothes-shop.com",
        "name": "Admin",
    }


def test_category_hierarchy_capsule_and_product_sizes(app):
    dept = Category(name="Clothes", slug="clothes")
    db.session.add(dept)
    db.session.flush()

    sub = Category(name="Outerwear", slug="outerwear", parent_id=dept.id)
    capsule = Capsule(
        slug="outerwear-drop",
        name="Outerwear Drop",
        subtitle="Structured seasonal layers.",
        badge="New",
        sort_order=2,
    )
    db.session.add_all([sub, capsule])
    db.session.flush()

    product = Product(
        title="Raw Denim Jacket",
        slug="raw-denim-jacket",
        description="Heavyweight denim.",
        price=Decimal("220.00"),
        stock=10,
        image_url="/collection/ctrl-blazer.webp",
        category_id=sub.id,
        capsule_id=capsule.id,
    )
    product.size_rows.extend(
        [
            ProductSize(size_label="L", sort_order=2),
            ProductSize(size_label="S", sort_order=0),
            ProductSize(size_label="M", sort_order=1),
        ]
    )
    db.session.add(product)
    db.session.commit()
    db.session.expire_all()

    saved = db.session.get(Product, product.id)
    payload = saved.to_dict()
    assert payload["id"] == product.id
    assert payload["title"] == "Raw Denim Jacket"
    assert payload["name"] == "Raw Denim Jacket"
    assert payload["price"] == 220.0
    assert payload["stock"] == 10
    assert payload["status"] == "active"
    assert payload["categoryId"] == sub.id
    assert payload["category"] == "Outerwear"
    assert payload["department"] == "clothes"
    assert payload["subcategory"] == "outerwear"
    assert payload["capsuleId"] == "outerwear-drop"
    assert payload["sizes"] == ["S", "M", "L"]


def test_duplicate_product_size_raises_integrity_error(app):
    product = Product(
        title="Heavyweight Tee",
        slug="heavyweight-tee",
        description="Cotton jersey.",
        price=Decimal("28.00"),
        stock=15,
        image_url="/collection/tee.webp",
    )
    db.session.add(product)
    db.session.flush()

    db.session.add(ProductSize(product_id=product.id, size_label="M", sort_order=0))
    db.session.commit()

    db.session.add(ProductSize(product_id=product.id, size_label="M", sort_order=1))
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()


def test_customer_order_payment_and_product_delete_snapshot(app):
    product = Product(
        title="Linen Shirt",
        slug="linen-shirt",
        description="Breathable linen.",
        price=Decimal("45.00"),
        stock=5,
        image_url="/collection/ctrl-sweater.webp",
    )
    db.session.add(product)
    db.session.flush()

    customer = _create_customer()
    order = _create_order(customer)
    order.items.append(
        OrderItem(
            product_id=product.id,
            product_name=product.title,
            product_thumbnail=product.image_url,
            unit_price=product.price,
            quantity=1,
            line_total=Decimal("45.00"),
        )
    )
    t0 = datetime(2026, 12, 25, 10, 0, 0, tzinfo=timezone.utc)
    order.payments.extend(
        [
            Payment(
                method="khqr",
                provider="bakong_khqr",
                status="expired",
                amount_usd=Decimal("45.00"),
                amount_khr=184500,
                currency="KHR",
                khqr_md5="expired-md5",
                created_at=t0,
            ),
            Payment(
                method="khqr",
                provider="bakong_khqr",
                status="paid",
                amount_usd=Decimal("45.00"),
                amount_khr=184500,
                currency="KHR",
                khqr_md5="paid-md5",
                external_ref="BAKONG-REF-001",
                paid_at=t0,
                created_at=t0,
            ),
        ]
    )
    db.session.add(order)
    db.session.commit()

    db.session.delete(product)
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
    assert serialized["customerId"] == customer.id
    assert serialized["paymentStatus"] == "paid"
    assert serialized["paidAt"] is not None
    assert serialized["payment"]["khqrMd5"] == "paid-md5"
    assert serialized["payment"]["externalRef"] == "BAKONG-REF-001"
    assert serialized["customer"]["name"] == "Sophea Chan"
    assert serialized["customer"]["paymentMethod"] == "khqr"
    assert serialized["items"][0]["title"] == "Linen Shirt"
    assert serialized["items"][0]["productId"] == 0

    saved_customer = db.session.get(Customer, customer.id)
    db.session.delete(saved_customer)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()


def test_check_constraints_reject_invalid_values(app):
    bad_product = Product(
        title="Bad Price",
        slug="bad-price",
        price=Decimal("-1.00"),
        stock=1,
        image_url="/collection/x.webp",
    )
    db.session.add(bad_product)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()

    bad_status_product = Product(
        title="Bad Status",
        slug="bad-status",
        price=Decimal("10.00"),
        stock=1,
        status="archived",
        image_url="/collection/x.webp",
    )
    db.session.add(bad_status_product)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()

    customer = _create_customer("check@example.com")
    order = _create_order(customer, "ORD-CHECK-001")
    db.session.add(order)
    db.session.flush()

    db.session.add(
        OrderItem(
            order_id=order.id,
            product_name="Zero Qty",
            product_thumbnail="/collection/x.webp",
            unit_price=Decimal("10.00"),
            quantity=0,
            line_total=Decimal("0.00"),
        )
    )
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()

    customer = _create_customer("paycheck@example.com")
    order = _create_order(customer, "ORD-CHECK-002")
    db.session.add(order)
    db.session.flush()

    db.session.add(
        Payment(
            order_id=order.id,
            method="khqr",
            provider="bakong_khqr",
            status="pending",
            amount_usd=Decimal("-5.00"),
            amount_khr=0,
            currency="KHR",
        )
    )
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()


def test_customer_password_hashing_and_profile_serialization(app):
    customer = Customer(
        full_name="Sophea Chan",
        email="sophea@example.com",
        phone="012345678",
        telegram="@sopheachan",
        default_city_province="Phnom Penh",
        default_khan_district="Boeng Keng Kang (BKK)",
        default_sangkat_commune="Boeung Keng Kang 1",
        default_street_address="House #42, St 310",
        default_landmark="Near Brown Coffee",
    )
    db.session.add(customer)
    db.session.commit()

    assert customer.has_account is False
    assert customer.check_password("Secret123!") is False

    customer.set_password("Secret123!")
    db.session.commit()

    assert customer.has_account is True
    assert customer.check_password("Secret123!") is True
    assert customer.check_password("WrongPass!") is False

    data = customer.to_dict(include_address=True)
    assert "password_hash" not in data
    assert "passwordHash" not in data
    assert data["address"]["cityProvince"] == "Phnom Penh"
    assert data["address"]["streetAddress"] == "House #42, St 310"
    assert data["address"]["country"] == "Cambodia"


def test_admin_alert_model_and_dedupe_constraint(app):
    customer = Customer(
        full_name="Sophea Chan",
        email="alert-customer@example.com",
        phone="012345678",
    )
    db.session.add(customer)
    db.session.flush()

    order = Order(
        order_code="ORD-20261230-ALERT001",
        tracking_number="TRK-ALERT001",
        customer_id=customer.id,
        recipient_name=customer.full_name,
        recipient_email=customer.email,
        recipient_phone=customer.phone,
        shipping_address="Phnom Penh",
        status="pending_payment",
        subtotal=Decimal("50.00"),
        shipping_cost=Decimal("0.00"),
        tax=Decimal("0.00"),
        total=Decimal("50.00"),
        total_khr=205000,
    )
    db.session.add(order)
    db.session.flush()

    first = AdminAlert(
        order_id=order.id,
        event_type="order_created",
        dedupe_key=f"order_created:{order.id}",
        title="New order ORD-20261230-ALERT001",
        message="Sophea Chan placed a KHQR order for $50.00.",
        order_code=order.order_code,
        order_status=order.status,
        payment_method="khqr",
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(first)
    db.session.commit()

    serialized = first.to_dict()
    assert serialized["id"] == first.id
    assert serialized["orderCode"] == "ORD-20261230-ALERT001"
    assert serialized["eventType"] == "order_created"
    assert serialized["isRead"] is False
    assert serialized["amountUsd"] == 50.0
    assert serialized["amountKhr"] == 205000
    assert serialized["telegramSentAt"] is None

    duplicate = AdminAlert(
        order_id=order.id,
        event_type="order_created",
        dedupe_key=f"order_created:{order.id}",
        title="Duplicate",
        message="Duplicate",
        order_code=order.order_code,
        order_status=order.status,
        payment_method="khqr",
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(duplicate)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()

    bad_event = AdminAlert(
        order_id=order.id,
        event_type="invalid_event",
        dedupe_key=f"invalid:{order.id}",
        title="Invalid",
        message="Invalid",
        order_code=order.order_code,
        order_status=order.status,
        amount_usd=Decimal("50.00"),
        amount_khr=205000,
        customer_name=order.recipient_name,
    )
    db.session.add(bad_event)
    with pytest.raises(IntegrityError):
        db.session.commit()
    db.session.rollback()
