from datetime import datetime, timezone
from app.extensions import db


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(180), unique=True, nullable=True, index=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False, default="")
    price = db.Column(db.Numeric(10, 2), nullable=False)
    stock = db.Column(db.Integer, nullable=False, default=0)
    image_url = db.Column(db.String(1024), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="active", index=True)

    category = db.Column(db.String(80), nullable=False, default="Clothes")
    audience = db.Column(db.String(20), nullable=True, default="unisex")
    department = db.Column(db.String(30), nullable=True, default="clothes")
    subcategory = db.Column(db.String(40), nullable=True, default="tshirt")
    fabric = db.Column(db.String(160), nullable=True)
    sizes = db.Column(db.JSON, nullable=True)
    image_width = db.Column(db.Integer, nullable=True)
    image_height = db.Column(db.Integer, nullable=True)
    capsule_id = db.Column(db.String(40), nullable=True, index=True)

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slug": self.slug,
            "title": self.title,
            "name": self.title,
            "description": self.description,
            "price": float(self.price),
            "stock": self.stock,
            "thumbnail": self.image_url,
            "image_url": self.image_url,
            "status": self.status,
            "category": self.category,
            "audience": self.audience,
            "department": self.department,
            "subcategory": self.subcategory,
            "fabric": self.fabric,
            "sizes": self.sizes or [],
            "imageWidth": self.image_width,
            "imageHeight": self.image_height,
            "capsuleId": self.capsule_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
