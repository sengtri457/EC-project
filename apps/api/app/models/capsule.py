from datetime import datetime, timezone
from app.extensions import db


class Capsule(db.Model):
    __tablename__ = "capsules"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(40), unique=True, nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    subtitle = db.Column(db.String(255), nullable=True)
    badge = db.Column(db.String(60), nullable=True)
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    products = db.relationship("Product", back_populates="capsule")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slug": self.slug,
            "name": self.name,
            "subtitle": self.subtitle,
            "badge": self.badge,
            "sortOrder": self.sort_order,
        }
