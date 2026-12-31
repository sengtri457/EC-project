import secrets
from datetime import datetime, timezone
from app.extensions import db


class Order(db.Model):
    __tablename__ = "orders"
    __table_args__ = (
        db.CheckConstraint(
            "status IN ('pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled')",
            name="ck_orders_status_valid",
        ),
        db.CheckConstraint("subtotal >= 0", name="ck_orders_subtotal_non_negative"),
        db.CheckConstraint(
            "shipping_cost >= 0", name="ck_orders_shipping_cost_non_negative"
        ),
        db.CheckConstraint("tax >= 0", name="ck_orders_tax_non_negative"),
        db.CheckConstraint("total >= 0", name="ck_orders_total_non_negative"),
        db.CheckConstraint("total_khr >= 0", name="ck_orders_total_khr_non_negative"),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_code = db.Column(db.String(64), unique=True, nullable=False, index=True)
    receipt_token = db.Column(
        db.String(64),
        unique=True,
        nullable=False,
        index=True,
        default=lambda: secrets.token_urlsafe(24),
    )
    idempotency_key = db.Column(db.String(128), unique=True, nullable=True, index=True)
    tracking_number = db.Column(db.String(64), nullable=False)
    customer_id = db.Column(
        db.Integer,
        db.ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    # Immutable delivery snapshot preserved even if customer profile updates later.
    recipient_name = db.Column(db.String(160), nullable=False)
    recipient_email = db.Column(db.String(255), nullable=False)
    recipient_phone = db.Column(db.String(40), nullable=False)
    recipient_telegram = db.Column(db.String(80), nullable=True)
    shipping_address = db.Column(db.Text, nullable=False)

    city_province = db.Column(db.String(80), nullable=False, default="Phnom Penh")
    khan_district = db.Column(db.String(120), nullable=True)
    sangkat_commune = db.Column(db.String(120), nullable=True)
    street_address = db.Column(db.String(255), nullable=False, default="")
    landmark = db.Column(db.String(255), nullable=True)
    order_notes = db.Column(db.Text, nullable=True)

    shipping_method = db.Column(db.String(40), nullable=False, default="phnom_penh_express")
    status = db.Column(db.String(30), nullable=False, default="pending_payment")

    subtotal = db.Column(db.Numeric(10, 2), nullable=False)
    shipping_cost = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    tax = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    total = db.Column(db.Numeric(10, 2), nullable=False)
    total_khr = db.Column(db.Integer, nullable=False, default=0)

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    customer = db.relationship("Customer", back_populates="orders")
    items = db.relationship(
        "OrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    payments = db.relationship(
        "Payment",
        back_populates="order",
        cascade="all, delete-orphan",
        order_by="(Payment.created_at, Payment.id)",
        lazy="selectin",
    )

    @property
    def latest_payment(self):
        return self.payments[-1] if self.payments else None

    def to_dict(self, *, include_receipt_token: bool = False) -> dict:
        payment = self.latest_payment
        data = {
            "id": self.order_code,
            "dbId": self.id,
            "customerId": self.customer_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "paidAt": (
                payment.paid_at.isoformat()
                if payment is not None and payment.paid_at is not None
                else None
            ),
            "trackingNumber": self.tracking_number,
            "status": self.status,
            "paymentStatus": payment.status if payment is not None else "pending",
            "payment": payment.to_dict() if payment is not None else None,
            "subtotal": float(self.subtotal),
            "shippingCost": float(self.shipping_cost),
            "tax": float(self.tax),
            "total": float(self.total),
            "totalKhr": self.total_khr,
            "customer": {
                "name": self.recipient_name,
                "email": self.recipient_email,
                "phone": self.recipient_phone,
                "telegram": self.recipient_telegram,
                "address": self.shipping_address,
                "cityProvince": self.city_province,
                "khanDistrict": self.khan_district,
                "sangkatCommune": self.sangkat_commune,
                "streetAddress": self.street_address,
                "landmark": self.landmark,
                "shippingMethod": self.shipping_method,
                "shippingCost": float(self.shipping_cost),
                "paymentMethod": payment.method if payment is not None else None,
                "orderNotes": self.order_notes,
            },
            "items": [item.to_dict() for item in self.items],
        }
        if include_receipt_token:
            data["receiptToken"] = self.receipt_token
        return data


class OrderItem(db.Model):
    __tablename__ = "order_items"
    __table_args__ = (
        db.CheckConstraint(
            "unit_price >= 0", name="ck_order_items_unit_price_non_negative"
        ),
        db.CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),
        db.CheckConstraint(
            "line_total >= 0", name="ck_order_items_line_total_non_negative"
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    product_name = db.Column(db.String(200), nullable=False)
    product_thumbnail = db.Column(db.String(1024), nullable=False, default="")
    size_label = db.Column(db.String(20), nullable=True)
    unit_price = db.Column(db.Numeric(10, 2), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    line_total = db.Column(db.Numeric(10, 2), nullable=False)

    order = db.relationship("Order", back_populates="items")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "productId": self.product_id or 0,
            "title": self.product_name,
            "thumbnail": self.product_thumbnail,
            "size": self.size_label,
            "price": float(self.unit_price),
            "quantity": self.quantity,
            "lineTotal": float(self.line_total),
        }
