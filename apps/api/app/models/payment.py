from datetime import datetime, timezone
from app.extensions import db


class Payment(db.Model):
    __tablename__ = "payments"
    __table_args__ = (
        db.CheckConstraint(
            "method IN ('khqr', 'cod', 'card')", name="ck_payments_method_valid"
        ),
        db.CheckConstraint(
            "status IN ('pending', 'paid', 'failed', 'expired', 'refunded')",
            name="ck_payments_status_valid",
        ),
        db.CheckConstraint(
            "currency IN ('USD', 'KHR')", name="ck_payments_currency_valid"
        ),
        db.CheckConstraint("amount_usd >= 0", name="ck_payments_amount_usd_non_negative"),
        db.CheckConstraint("amount_khr >= 0", name="ck_payments_amount_khr_non_negative"),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    method = db.Column(db.String(20), nullable=False, default="khqr")
    provider = db.Column(db.String(40), nullable=False, default="bakong_khqr")
    status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    amount_usd = db.Column(db.Numeric(10, 2), nullable=False)
    amount_khr = db.Column(db.Integer, nullable=False, default=0)
    currency = db.Column(db.String(3), nullable=False, default="KHR")
    khqr_payload = db.Column(db.Text, nullable=True)
    khqr_md5 = db.Column(db.String(64), nullable=True, index=True)
    external_ref = db.Column(db.String(120), nullable=True, index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
    paid_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    order = db.relationship("Order", back_populates="payments")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "orderId": self.order_id,
            "method": self.method,
            "provider": self.provider,
            "status": self.status,
            "amountUsd": float(self.amount_usd),
            "amountKhr": self.amount_khr,
            "currency": self.currency,
            "khqrMd5": self.khqr_md5,
            "externalRef": self.external_ref,
            "expiresAt": self.expires_at.isoformat() if self.expires_at else None,
            "paidAt": self.paid_at.isoformat() if self.paid_at else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
