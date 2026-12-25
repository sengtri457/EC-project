"""normalize schema to 3nf: categories, capsules, product_sizes, customers, payments

Revision ID: 8aa02a0aec35
Revises: f097c706b1b0
Create Date: 2026-12-25 10:58:45.712511

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "8aa02a0aec35"
down_revision = "f097c706b1b0"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "capsules",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("slug", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("subtitle", sa.String(length=255), nullable=True),
        sa.Column("badge", sa.String(length=60), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("capsules", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_capsules_slug"), ["slug"], unique=True)

    op.create_table(
        "categories",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("parent_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["categories.id"],
            name="fk_categories_parent_id_categories",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("categories", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_categories_parent_id"), ["parent_id"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_categories_slug"), ["slug"], unique=True)

    op.create_table(
        "customers",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("phone", sa.String(length=40), nullable=False),
        sa.Column("telegram", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_customers_email"), ["email"], unique=True)

    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=False),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("amount_usd", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("amount_khr", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("khqr_payload", sa.Text(), nullable=True),
        sa.Column("khqr_md5", sa.String(length=64), nullable=True),
        sa.Column("external_ref", sa.String(length=120), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("currency IN ('USD', 'KHR')", name="ck_payments_currency_valid"),
        sa.CheckConstraint(
            "method IN ('khqr', 'cod', 'card')", name="ck_payments_method_valid"
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'paid', 'failed', 'expired', 'refunded')",
            name="ck_payments_status_valid",
        ),
        sa.CheckConstraint("amount_khr >= 0", name="ck_payments_amount_khr_non_negative"),
        sa.CheckConstraint("amount_usd >= 0", name="ck_payments_amount_usd_non_negative"),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["orders.id"],
            name="fk_payments_order_id_orders",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_payments_created_at"), ["created_at"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_payments_external_ref"), ["external_ref"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_payments_khqr_md5"), ["khqr_md5"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_payments_order_id"), ["order_id"], unique=False
        )
        batch_op.create_index(batch_op.f("ix_payments_status"), ["status"], unique=False)

    op.create_table(
        "product_sizes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("size_label", sa.String(length=20), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "sort_order >= 0", name="ck_product_sizes_sort_order_non_negative"
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name="fk_product_sizes_product_id_products",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "product_id", "size_label", name="uq_product_sizes_product_label"
        ),
    )
    with op.batch_alter_table("product_sizes", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_product_sizes_product_id"), ["product_id"], unique=False
        )

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(sa.Column("customer_id", sa.Integer(), nullable=False))
        batch_op.add_column(
            sa.Column("recipient_name", sa.String(length=160), nullable=False)
        )
        batch_op.add_column(
            sa.Column("recipient_email", sa.String(length=255), nullable=False)
        )
        batch_op.add_column(
            sa.Column("recipient_phone", sa.String(length=40), nullable=False)
        )
        batch_op.add_column(
            sa.Column("recipient_telegram", sa.String(length=80), nullable=True)
        )
        batch_op.drop_index(batch_op.f("ix_orders_khqr_md5"))
        batch_op.create_index(
            batch_op.f("ix_orders_customer_id"), ["customer_id"], unique=False
        )
        batch_op.create_foreign_key(
            "fk_orders_customer_id_customers",
            "customers",
            ["customer_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_check_constraint(
            "ck_orders_status_valid",
            "status IN ('pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled')",
        )
        batch_op.create_check_constraint(
            "ck_orders_subtotal_non_negative", "subtotal >= 0"
        )
        batch_op.create_check_constraint(
            "ck_orders_shipping_cost_non_negative", "shipping_cost >= 0"
        )
        batch_op.create_check_constraint("ck_orders_tax_non_negative", "tax >= 0")
        batch_op.create_check_constraint("ck_orders_total_non_negative", "total >= 0")
        batch_op.create_check_constraint(
            "ck_orders_total_khr_non_negative", "total_khr >= 0"
        )
        batch_op.drop_column("payment_status")
        batch_op.drop_column("customer_name")
        batch_op.drop_column("customer_email")
        batch_op.drop_column("khqr_payload")
        batch_op.drop_column("customer_phone")
        batch_op.drop_column("payment_method")
        batch_op.drop_column("customer_telegram")
        batch_op.drop_column("paid_at")
        batch_op.drop_column("khqr_md5")

    with op.batch_alter_table("order_items", schema=None) as batch_op:
        batch_op.create_check_constraint(
            "ck_order_items_unit_price_non_negative", "unit_price >= 0"
        )
        batch_op.create_check_constraint(
            "ck_order_items_quantity_positive", "quantity > 0"
        )
        batch_op.create_check_constraint(
            "ck_order_items_line_total_non_negative", "line_total >= 0"
        )

    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.add_column(sa.Column("category_id", sa.Integer(), nullable=True))
        batch_op.drop_index(batch_op.f("ix_products_capsule_id"))
        batch_op.drop_column("capsule_id")
        batch_op.add_column(sa.Column("capsule_id", sa.Integer(), nullable=True))
        batch_op.create_index(
            batch_op.f("ix_products_category_id"), ["category_id"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_products_capsule_id"), ["capsule_id"], unique=False
        )
        batch_op.create_foreign_key(
            "fk_products_category_id_categories",
            "categories",
            ["category_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_products_capsule_id_capsules",
            "capsules",
            ["capsule_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_check_constraint("ck_products_price_non_negative", "price >= 0")
        batch_op.create_check_constraint("ck_products_stock_non_negative", "stock >= 0")
        batch_op.create_check_constraint(
            "ck_products_status_valid", "status IN ('active', 'inactive')"
        )
        batch_op.drop_column("subcategory")
        batch_op.drop_column("sizes")
        batch_op.drop_column("category")
        batch_op.drop_column("department")


def downgrade():
    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "department", sa.VARCHAR(length=30), autoincrement=False, nullable=True
            )
        )
        batch_op.add_column(
            sa.Column(
                "category", sa.VARCHAR(length=80), autoincrement=False, nullable=False
            )
        )
        batch_op.add_column(
            sa.Column(
                "sizes",
                postgresql.JSON(astext_type=sa.Text()),
                autoincrement=False,
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column(
                "subcategory", sa.VARCHAR(length=40), autoincrement=False, nullable=True
            )
        )
        batch_op.drop_constraint("ck_products_status_valid", type_="check")
        batch_op.drop_constraint("ck_products_stock_non_negative", type_="check")
        batch_op.drop_constraint("ck_products_price_non_negative", type_="check")
        batch_op.drop_constraint("fk_products_capsule_id_capsules", type_="foreignkey")
        batch_op.drop_constraint("fk_products_category_id_categories", type_="foreignkey")
        batch_op.drop_index(batch_op.f("ix_products_capsule_id"))
        batch_op.drop_index(batch_op.f("ix_products_category_id"))
        batch_op.drop_column("capsule_id")
        batch_op.add_column(
            sa.Column(
                "capsule_id", sa.VARCHAR(length=40), autoincrement=False, nullable=True
            )
        )
        batch_op.create_index(
            batch_op.f("ix_products_capsule_id"), ["capsule_id"], unique=False
        )
        batch_op.drop_column("category_id")

    with op.batch_alter_table("order_items", schema=None) as batch_op:
        batch_op.drop_constraint("ck_order_items_line_total_non_negative", type_="check")
        batch_op.drop_constraint("ck_order_items_quantity_positive", type_="check")
        batch_op.drop_constraint("ck_order_items_unit_price_non_negative", type_="check")

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "khqr_md5", sa.VARCHAR(length=64), autoincrement=False, nullable=True
            )
        )
        batch_op.add_column(
            sa.Column(
                "paid_at",
                postgresql.TIMESTAMP(timezone=True),
                autoincrement=False,
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column(
                "customer_telegram",
                sa.VARCHAR(length=80),
                autoincrement=False,
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column(
                "payment_method",
                sa.VARCHAR(length=20),
                autoincrement=False,
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "customer_phone",
                sa.VARCHAR(length=40),
                autoincrement=False,
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column("khqr_payload", sa.TEXT(), autoincrement=False, nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "customer_email",
                sa.VARCHAR(length=255),
                autoincrement=False,
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "customer_name",
                sa.VARCHAR(length=160),
                autoincrement=False,
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "payment_status",
                sa.VARCHAR(length=20),
                autoincrement=False,
                nullable=False,
            )
        )
        batch_op.drop_constraint("ck_orders_total_khr_non_negative", type_="check")
        batch_op.drop_constraint("ck_orders_total_non_negative", type_="check")
        batch_op.drop_constraint("ck_orders_tax_non_negative", type_="check")
        batch_op.drop_constraint("ck_orders_shipping_cost_non_negative", type_="check")
        batch_op.drop_constraint("ck_orders_subtotal_non_negative", type_="check")
        batch_op.drop_constraint("ck_orders_status_valid", type_="check")
        batch_op.drop_constraint("fk_orders_customer_id_customers", type_="foreignkey")
        batch_op.drop_index(batch_op.f("ix_orders_customer_id"))
        batch_op.create_index(
            batch_op.f("ix_orders_khqr_md5"), ["khqr_md5"], unique=False
        )
        batch_op.drop_column("recipient_telegram")
        batch_op.drop_column("recipient_phone")
        batch_op.drop_column("recipient_email")
        batch_op.drop_column("recipient_name")
        batch_op.drop_column("customer_id")

    with op.batch_alter_table("product_sizes", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_product_sizes_product_id"))

    op.drop_table("product_sizes")
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_payments_status"))
        batch_op.drop_index(batch_op.f("ix_payments_order_id"))
        batch_op.drop_index(batch_op.f("ix_payments_khqr_md5"))
        batch_op.drop_index(batch_op.f("ix_payments_external_ref"))
        batch_op.drop_index(batch_op.f("ix_payments_created_at"))

    op.drop_table("payments")
    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_customers_email"))

    op.drop_table("customers")
    with op.batch_alter_table("categories", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_categories_slug"))
        batch_op.drop_index(batch_op.f("ix_categories_parent_id"))

    op.drop_table("categories")
    with op.batch_alter_table("capsules", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_capsules_slug"))

    op.drop_table("capsules")
