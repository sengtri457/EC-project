from datetime import datetime, timezone
from app.extensions import db


class AdminAlert(db.Model):
    __tablename__ = "admin_alerts"
    __table_args__ = (
        db.CheckConstraint(
            "event_type IN ('order_created', 'payment_confirmed')",
            name="ck_admin_alerts_event_type_valid",
        ),
        db.CheckConstraint(
            "amount_usd >= 0",
            name="ck_admin_alerts_amount_usd_non_negative",
        ),
        db.CheckConstraint(
            "amount_khr >= 0",
            name="ck_admin_alerts_amount_khr_non_negative",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type = db.Column(db.String(40), nullable=False)
    # Unique key ensures concurrent KHQR polls never persist duplicate alerts.
    dedupe_key = db.Column(db.String(120), unique=True, nullable=False)
    title = db.Column(db.String(160), nullable=False)
    message = db.Column(db.Text, nullable=False)
    order_code = db.Column(db.String(64), nullable=False, index=True)
    order_status = db.Column(db.String(30), nullable=False)
    payment_method = db.Column(db.String(20), nullable=True)
    amount_usd = db.Column(db.Numeric(10, 2), nullable=False)
    amount_khr = db.Column(db.Integer, nullable=False, default=0)
    customer_name = db.Column(db.String(160), nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False, index=True)
    read_at = db.Column(db.DateTime(timezone=True), nullable=True)
    telegram_sent_at = db.Column(db.DateTime(timezone=True), nullable=True)
    telegram_error = db.Column(db.String(255), nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "orderId": self.order_id,
            "eventType": self.event_type,
            "title": self.title,
            "message": self.message,
            "orderCode": self.order_code,
            "orderStatus": self.order_status,
            "paymentMethod": self.payment_method,
            "amountUsd": float(self.amount_usd),
            "amountKhr": self.amount_khr,
            "customerName": self.customer_name,
            "isRead": self.is_read,
            "readAt": self.read_at.isoformat() if self.read_at else None,
            "telegramSentAt": (
                self.telegram_sent_at.isoformat() if self.telegram_sent_at else None
            ),
            "telegramError": self.telegram_error,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }
