import re
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models import Customer, Order, OrderItem, Payment, Product
from app.services.khqr import generate_khqr
from app.services.pricing import VALID_SHIPPING_METHODS, calculate_totals

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_PAYMENT_METHODS = ("khqr", "cod", "card")
VALID_ORDER_STATUSES = (
    "pending_payment",
    "paid",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
)
ALLOWED_ORDER_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "pending_payment": {"paid", "cancelled"},
    "paid": {"processing", "shipped", "cancelled"},
    "processing": {"shipped", "delivered", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}


def restore_order_stock(order: Order) -> None:
    product_ids = sorted({item.product_id for item in order.items if item.product_id})
    if not product_ids:
        return
    # Lock products in ascending ID order to avoid deadlocks with create_order.
    query = (
        db.session.query(Product)
        .filter(Product.id.in_(product_ids))
        .order_by(Product.id.asc())
    )
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update()
    products_by_id = {product.id: product for product in query.all()}
    for item in order.items:
        if item.product_id and item.product_id in products_by_id:
            products_by_id[item.product_id].stock += item.quantity


def update_order_status(order: Order, new_status: str) -> Order:
    clean_status = (new_status or "").strip().lower()
    if clean_status not in VALID_ORDER_STATUSES:
        raise OrderValidationError(
            "Invalid status. Allowed values: " + ", ".join(VALID_ORDER_STATUSES),
            status_code=400,
            field="status",
        )

    allowed = ALLOWED_ORDER_STATUS_TRANSITIONS.get(order.status, set())
    if clean_status not in allowed:
        raise OrderValidationError(
            f"Cannot transition order from '{order.status}' to '{clean_status}'.",
            status_code=409,
            field="status",
        )

    now = datetime.now(timezone.utc)
    payment = order.latest_payment

    if clean_status == "cancelled":
        restore_order_stock(order)
        if payment is not None and payment.status == "pending":
            payment.status = "failed"
    elif clean_status == "paid" and payment is not None and payment.status != "paid":
        payment.status = "paid"
        payment.paid_at = payment.paid_at or now
        payment.external_ref = payment.external_ref or f"ADMIN-{order.order_code}"
    elif (
        clean_status == "delivered"
        and payment is not None
        and payment.method == "cod"
        and payment.status == "pending"
    ):
        payment.status = "paid"
        payment.paid_at = payment.paid_at or now

    order.status = clean_status
    db.session.commit()
    return order


def verify_order_receipt_token(order: Order, provided_token: str | None) -> bool:
    if not provided_token or not order.receipt_token:
        return False
    return secrets.compare_digest(order.receipt_token, provided_token.strip())


def expire_stale_khqr_orders() -> int:
    now = datetime.now(timezone.utc)
    query = (
        db.session.query(Order)
        .join(Payment, Payment.order_id == Order.id)
        .filter(
            Order.status == "pending_payment",
            Payment.method == "khqr",
            Payment.status == "pending",
            Payment.expires_at.is_not(None),
            Payment.expires_at < now,
        )
        .order_by(Order.id.asc())
    )
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update(skip_locked=True, of=Order)

    seen_order_ids: set[int] = set()
    count = 0
    for order in query.all():
        if order.id in seen_order_ids or order.status != "pending_payment":
            continue
        seen_order_ids.add(order.id)
        payment = order.latest_payment
        if payment is None or payment.method != "khqr" or payment.status != "pending":
            continue
        restore_order_stock(order)
        order.status = "cancelled"
        payment.status = "expired"
        count += 1
    if count:
        db.session.commit()
    return count


class OrderValidationError(Exception):
    def __init__(self, message: str, status_code: int = 400, field: str | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.field = field


def _generate_unique_order_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    for _ in range(5):
        candidate = f"ORD-{stamp}-{secrets.token_hex(4).upper()}"
        exists = db.session.query(Order.id).filter_by(order_code=candidate).first()
        if exists is None:
            return candidate
    raise OrderValidationError("Could not allocate order reference.", status_code=500)


def _generate_tracking_number() -> str:
    return f"KH-{secrets.randbelow(9_000_000) + 1_000_000}"


def _validate_customer_payload(raw_customer: dict | None) -> dict:
    if not isinstance(raw_customer, dict):
        raise OrderValidationError("Customer information is required.", field="customer")

    name = str(raw_customer.get("name") or "").strip()
    if len(name) < 2:
        raise OrderValidationError("Full name must be at least 2 characters.", field="name")

    email = str(raw_customer.get("email") or "").strip().lower()
    if not email or not EMAIL_PATTERN.match(email):
        raise OrderValidationError("A valid email address is required.", field="email")

    phone = str(raw_customer.get("phone") or "").strip()
    phone_digits = re.sub(r"\D", "", phone)
    if not (8 <= len(phone_digits) <= 12):
        raise OrderValidationError(
            "A valid phone number (8 to 12 digits) is required.", field="phone"
        )

    telegram = str(raw_customer.get("telegram") or "").strip() or None
    city_province = str(raw_customer.get("cityProvince") or "Phnom Penh").strip() or "Phnom Penh"
    khan_district = str(raw_customer.get("khanDistrict") or "").strip() or None
    sangkat_commune = str(raw_customer.get("sangkatCommune") or "").strip() or None
    street_address = str(raw_customer.get("streetAddress") or "").strip()
    landmark = str(raw_customer.get("landmark") or "").strip() or None
    order_notes = str(raw_customer.get("orderNotes") or "").strip() or None

    explicit_address = str(raw_customer.get("address") or "").strip()
    # Validate street/address before appending city and country fallback parts.
    effective_street = street_address or explicit_address
    if len(effective_street) < 3:
        raise OrderValidationError(
            "Street and house address must be at least 3 characters.",
            field="streetAddress",
        )

    if city_province == "Phnom Penh" and (not khan_district or len(khan_district) < 2):
        raise OrderValidationError(
            "Please select your Khan / District in Phnom Penh.",
            field="khanDistrict",
        )

    if explicit_address:
        raw_address = explicit_address
    else:
        parts = [street_address, sangkat_commune, khan_district, city_province, "Cambodia"]
        raw_address = ", ".join(part for part in parts if part)

    shipping_method = str(raw_customer.get("shippingMethod") or "phnom_penh_express").strip().lower()
    if shipping_method not in VALID_SHIPPING_METHODS:
        shipping_method = "phnom_penh_express"
    if city_province != "Phnom Penh":
        shipping_method = "provincial"

    payment_method = str(raw_customer.get("paymentMethod") or "khqr").strip().lower()
    if payment_method not in VALID_PAYMENT_METHODS:
        raise OrderValidationError("Unsupported payment method.", field="paymentMethod")

    return {
        "name": name[:160],
        "email": email[:255],
        "phone": phone[:40],
        "telegram": telegram[:80] if telegram else None,
        "city_province": city_province[:80],
        "khan_district": khan_district[:120] if khan_district else None,
        "sangkat_commune": sangkat_commune[:120] if sangkat_commune else None,
        "street_address": (street_address or raw_address)[:255],
        "shipping_address": raw_address,
        "landmark": landmark[:255] if landmark else None,
        "order_notes": order_notes,
        "shipping_method": shipping_method,
        "payment_method": payment_method,
    }


def _validate_items_payload(raw_items: list | None) -> dict[int, int]:
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise OrderValidationError("At least one cart item is required.", field="items")

    merged: dict[int, int] = {}
    for entry in raw_items:
        if not isinstance(entry, dict):
            raise OrderValidationError("Invalid cart item entry.", field="items")
        raw_id = entry.get("productId", entry.get("product_id"))
        raw_qty = entry.get("quantity")

        if isinstance(raw_id, bool) or not isinstance(raw_id, int) or raw_id <= 0:
            raise OrderValidationError("Each item must include a valid productId.", field="items")
        if isinstance(raw_qty, bool) or not isinstance(raw_qty, int) or raw_qty <= 0:
            raise OrderValidationError("Item quantity must be a positive integer.", field="items")

        merged[raw_id] = merged.get(raw_id, 0) + raw_qty

    return merged


def _upsert_customer(customer_data: dict) -> Customer:
    customer = db.session.query(Customer).filter_by(email=customer_data["email"]).first()
    if customer is not None:
        # Preserve existing customer identity for unauthenticated guest checkouts;
        # per-order recipient_* columns store the delivery snapshot.
        if customer.telegram is None and customer_data["telegram"] is not None:
            customer.telegram = customer_data["telegram"]
            db.session.flush()
        return customer

    try:
        with db.session.begin_nested():
            customer = Customer(
                full_name=customer_data["name"],
                email=customer_data["email"],
                phone=customer_data["phone"],
                telegram=customer_data["telegram"],
            )
            db.session.add(customer)
            db.session.flush()
        return customer
    except IntegrityError:
        existing = (
            db.session.query(Customer).filter_by(email=customer_data["email"]).first()
        )
        if existing is None:
            raise
        return existing


def build_khqr_payload_for_order(order: Order, config: dict) -> dict | None:
    payment = order.latest_payment
    if payment is None or payment.method != "khqr" or not payment.khqr_payload:
        return None

    mode = "live" if (config.get("BAKONG_API_TOKEN") or "").strip() else "demo"
    amount = (
        int(payment.amount_khr)
        if payment.currency == "KHR"
        else float(payment.amount_usd)
    )
    return {
        "qr_string": payment.khqr_payload,
        "md5": payment.khqr_md5,
        "amount": amount,
        "currency": payment.currency,
        "merchant_name": config.get("BAKONG_MERCHANT_NAME", "Clothes Shop"),
        "merchant_city": config.get("BAKONG_MERCHANT_CITY", "Phnom Penh"),
        "bakong_account_id": config.get("BAKONG_ACCOUNT_ID", "clothes_shop@aclb"),
        "bill_number": order.order_code,
        "mode": mode,
        "allowDemoConfirm": bool(config.get("KHQR_ALLOW_DEMO_CONFIRM", True)),
    }


def get_order_by_code(order_code: str) -> Order | None:
    return db.session.query(Order).filter_by(order_code=order_code).first()


def create_order(payload: dict, config: dict) -> dict:
    if not isinstance(payload, dict):
        raise OrderValidationError("Request body must be a JSON object.")

    expire_stale_khqr_orders()
    customer_data = _validate_customer_payload(payload.get("customer"))
    item_quantities = _validate_items_payload(payload.get("items"))

    if customer_data["payment_method"] == "card" and not config.get(
        "ALLOW_DEMO_CARD_PAYMENT", False
    ):
        raise OrderValidationError(
            "Card payment is currently unavailable.",
            status_code=400,
            field="paymentMethod",
        )

    currency = str(payload.get("currency") or "USD").strip().upper()
    if currency not in ("USD", "KHR"):
        raise OrderValidationError("currency must be 'USD' or 'KHR'.", field="currency")

    product_ids = sorted(item_quantities.keys())
    query = (
        db.session.query(Product)
        .filter(Product.id.in_(product_ids))
        .order_by(Product.id.asc())
    )
    if db.engine.dialect.name == "postgresql":
        query = query.with_for_update()

    products = query.all()
    products_by_id = {product.id: product for product in products}

    for product_id in product_ids:
        product = products_by_id.get(product_id)
        if product is None or product.status != "active":
            raise OrderValidationError(
                f"Product {product_id} is unavailable.",
                status_code=400,
                field="items",
            )
        qty = item_quantities[product_id]
        if product.stock < qty:
            raise OrderValidationError(
                f"Insufficient stock for {product.title} (available: {product.stock}).",
                status_code=409,
                field="items",
            )

    subtotal = Decimal("0.00")
    order_items: list[OrderItem] = []
    for product_id in product_ids:
        product = products_by_id[product_id]
        qty = item_quantities[product_id]
        unit_price = Decimal(str(product.price)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        line_total = (unit_price * qty).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        subtotal += line_total
        product.stock -= qty
        order_items.append(
            OrderItem(
                product_id=product.id,
                product_name=product.title,
                product_thumbnail=product.image_url,
                unit_price=unit_price,
                quantity=qty,
                line_total=line_total,
            )
        )

    totals = calculate_totals(
        subtotal,
        customer_data["shipping_method"],
        customer_data["city_province"],
    )
    customer = _upsert_customer(customer_data)

    order_code = _generate_unique_order_code()
    payment_method = customer_data["payment_method"]
    now = datetime.now(timezone.utc)

    if payment_method == "khqr":
        order_status = "pending_payment"
        payment_status = "pending"
        provider = "bakong_khqr"
        paid_at = None
    elif payment_method == "cod":
        order_status = "processing"
        payment_status = "pending"
        provider = "cash_on_delivery"
        paid_at = None
    else:
        order_status = "paid"
        payment_status = "paid"
        provider = "card_demo"
        paid_at = now

    order = Order(
        order_code=order_code,
        receipt_token=secrets.token_urlsafe(24),
        tracking_number=_generate_tracking_number(),
        customer_id=customer.id,
        recipient_name=customer_data["name"],
        recipient_email=customer_data["email"],
        recipient_phone=customer_data["phone"],
        recipient_telegram=customer_data["telegram"],
        shipping_address=customer_data["shipping_address"],
        city_province=customer_data["city_province"],
        khan_district=customer_data["khan_district"],
        sangkat_commune=customer_data["sangkat_commune"],
        street_address=customer_data["street_address"],
        landmark=customer_data["landmark"],
        order_notes=customer_data["order_notes"],
        shipping_method=customer_data["shipping_method"],
        status=order_status,
        subtotal=totals["subtotal"],
        shipping_cost=totals["shipping_cost"],
        tax=totals["tax"],
        total=totals["total"],
        total_khr=totals["total_khr"],
    )
    order.items.extend(order_items)

    khqr_payload = None
    khqr_md5 = None
    expires_at = None
    if payment_method == "khqr":
        khqr_amount = totals["total_khr"] if currency == "KHR" else totals["total"]
        generated = generate_khqr(
            bakong_account_id=config.get("BAKONG_ACCOUNT_ID", "clothes_shop@aclb"),
            merchant_name=config.get("BAKONG_MERCHANT_NAME", "Clothes Shop"),
            merchant_city=config.get("BAKONG_MERCHANT_CITY", "Phnom Penh"),
            amount=khqr_amount,
            currency=currency,
            bill_number=order_code,
        )
        khqr_payload = generated["qr_string"]
        khqr_md5 = generated["md5"]
        expires_at = now + timedelta(minutes=int(config.get("KHQR_EXPIRY_MINUTES", 30)))

    order.payments.append(
        Payment(
            method=payment_method,
            provider=provider,
            status=payment_status,
            amount_usd=totals["total"],
            amount_khr=totals["total_khr"],
            currency=currency,
            khqr_payload=khqr_payload,
            khqr_md5=khqr_md5,
            expires_at=expires_at,
            external_ref=f"CARD-{order_code}" if payment_method == "card" else None,
            paid_at=paid_at,
        )
    )

    db.session.add(order)
    db.session.commit()

    response = {"order": order.to_dict(), "receiptToken": order.receipt_token}
    if payment_method == "khqr":
        response["khqr"] = build_khqr_payload_for_order(order, config)
    return response
