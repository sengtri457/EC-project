from datetime import datetime, timezone
from app.extensions import db


def distribute_stock_across_sizes(total_stock: int, count: int) -> list[int]:
    if count <= 0:
        return []
    base, remainder = divmod(max(0, total_stock), count)
    return [base + (1 if idx < remainder else 0) for idx in range(count)]


class Product(db.Model):
    __tablename__ = "products"
    __table_args__ = (
        db.CheckConstraint("price >= 0", name="ck_products_price_non_negative"),
        db.CheckConstraint("stock >= 0", name="ck_products_stock_non_negative"),
        db.CheckConstraint(
            "status IN ('active', 'inactive')", name="ck_products_status_valid"
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(180), unique=True, nullable=True, index=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False, default="")
    price = db.Column(db.Numeric(10, 2), nullable=False)
    stock = db.Column(db.Integer, nullable=False, default=0)
    image_url = db.Column(db.String(1024), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="active", index=True)

    category_id = db.Column(
        db.Integer,
        db.ForeignKey("categories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    capsule_id = db.Column(
        db.Integer,
        db.ForeignKey("capsules.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    audience = db.Column(db.String(20), nullable=True, default="unisex")
    fabric = db.Column(db.String(160), nullable=True)
    image_width = db.Column(db.Integer, nullable=True)
    image_height = db.Column(db.Integer, nullable=True)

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

    category_rel = db.relationship("Category", back_populates="products", lazy="selectin")
    capsule = db.relationship("Capsule", back_populates="products", lazy="selectin")
    size_rows = db.relationship(
        "ProductSize",
        back_populates="product",
        cascade="all, delete-orphan",
        order_by="ProductSize.sort_order",
        lazy="selectin",
    )

    def to_dict(self) -> dict:
        cat = self.category_rel
        if cat is not None and cat.parent is not None:
            department = cat.parent.slug
            subcategory = cat.slug
            category_name = cat.name
        elif cat is not None:
            department = cat.slug
            subcategory = None
            category_name = cat.name
        else:
            department = None
            subcategory = None
            category_name = None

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
            "categoryId": self.category_id,
            "category": category_name,
            "audience": self.audience,
            "department": department,
            "subcategory": subcategory,
            "fabric": self.fabric,
            "sizes": [row.size_label for row in self.size_rows],
            "sizeStock": {row.size_label: row.stock for row in self.size_rows},
            "imageWidth": self.image_width,
            "imageHeight": self.image_height,
            "capsuleId": self.capsule.slug if self.capsule is not None else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class ProductSize(db.Model):
    __tablename__ = "product_sizes"
    __table_args__ = (
        db.UniqueConstraint(
            "product_id", "size_label", name="uq_product_sizes_product_label"
        ),
        db.CheckConstraint(
            "sort_order >= 0", name="ck_product_sizes_sort_order_non_negative"
        ),
        db.CheckConstraint(
            "stock >= 0", name="ck_product_sizes_stock_non_negative"
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    size_label = db.Column(db.String(20), nullable=False)
    stock = db.Column(db.Integer, nullable=False, default=0)
    sort_order = db.Column(db.Integer, nullable=False, default=0)

    product = db.relationship("Product", back_populates="size_rows")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "productId": self.product_id,
            "sizeLabel": self.size_label,
            "stock": self.stock,
            "sortOrder": self.sort_order,
        }
