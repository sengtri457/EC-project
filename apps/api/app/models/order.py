from datetime import datetime, timezone
from app.extensions import db


class Order(db.Model):
    __tablename__ = "orders"

    id = db.Column(db.Integer, primary_key=True)
    order_code = db.Column(db.String(64), unique=True, nullable=False, index=True)
    tracking_number = db.Column(db.String(64), nullable=False)

    customer_name = db.Column(db.String(160), nullable=False)
    customer_email = db.Column(db.String(255), nullable=False)
    customer_phone = db.Column(db.String(40), nullable=False)
    customer_telegram = db.Column(db.String(80), nullable=True)
    shipping_address = db.Column(db.Text, nullable=False)

    city_province = db.Column(db.String(80), nullable=False, default="Phnom Penh")
    khan_district = db.Column(db.String(120), nullable=True)
    sangkat_commune = db.Column(db.String(120), nullable=True)
    street_address = db.Column(db.String(255), nullable=False, default="")
    landmark = db.Column(db.String(255), nullable=True)
    order_notes = db.Column(db.Text, nullable=True)

    shipping_method = db.Column(db.String(40), nullable=False, default="phnom_penh_express")
    payment_method = db.Column(db.String(20), nullable=False, default="khqr")
    payment_status = db.Column(db.String(20), nullable=False, default="pending")
    status = db.Column(db.String(30), nullable=False, default="pending_payment")

    subtotal = db.Column(db.Numeric(10, 2), nullable=False)
    shipping_cost = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    tax = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    total = db.Column(db.Numeric(10, 2), nullable=False)
    total_khr = db.Column(db.Integer, nullable=False, default=0)

    khqr_payload = db.Column(db.Text, nullable=True)
    khqr_md5 = db.Column(db.String(64), nullable=True, index=True)
    paid_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    items = db.relationship(
        "OrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    def to_dict(self) -> dict:
        return {
            "id": self.order_code,
            "dbId": self.id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "paidAt": self.paid_at.isoformat() if self.paid_at else None,
            "trackingNumber": self.tracking_number,
            "status": self.status,
            "paymentStatus": self.payment_status,
            "subtotal": float(self.subtotal),
            "shippingCost": float(self.shipping_cost),
            "tax": float(self.tax),
            "total": float(self.total),
            "totalKhr": self.total_khr,
            "customer": {
                "name": self.customer_name,
                "email": self.customer_email,
                "phone": self.customer_phone,
                "telegram": self.customer_telegram,
                "address": self.shipping_address,
                "cityProvince": self.city_province,
                "khanDistrict": self.khan_district,
                "sangkatCommune": self.sangkat_commune,
                "streetAddress": self.street_address,
                "landmark": self.landmark,
                "shippingMethod": self.shipping_method,
                "shippingCost": float(self.shipping_cost),
                "paymentMethod": self.payment_method,
                "orderNotes": self.order_notes,
            },
            "items": [item.to_dict() for item in self.items],
        }


class OrderItem(db.Model):
    __tablename__ = "order_items"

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
            "price": float(self.unit_price),
            "quantity": self.quantity,
            "lineTotal": float(self.line_total),
        }
