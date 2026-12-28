"""add size stock and order item size

Revision ID: e1c3f69ca866
Revises: fc446dd6f64e
Create Date: 2026-12-28 21:47:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "e1c3f69ca866"
down_revision = "fc446dd6f64e"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("order_items", schema=None) as batch_op:
        batch_op.add_column(sa.Column("size_label", sa.String(length=20), nullable=True))

    with op.batch_alter_table("product_sizes", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("stock", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.create_check_constraint(
            "ck_product_sizes_stock_non_negative", "stock >= 0"
        )

    # Distribute each existing product's total stock evenly across its size rows.
    bind = op.get_bind()
    products_table = sa.table(
        "products",
        sa.column("id", sa.Integer),
        sa.column("stock", sa.Integer),
    )
    sizes_table = sa.table(
        "product_sizes",
        sa.column("id", sa.Integer),
        sa.column("product_id", sa.Integer),
        sa.column("sort_order", sa.Integer),
        sa.column("stock", sa.Integer),
    )

    product_stock = {
        row.id: max(0, int(row.stock or 0))
        for row in bind.execute(sa.select(products_table.c.id, products_table.c.stock))
    }
    sizes_by_product: dict[int, list[int]] = {}
    for row in bind.execute(
        sa.select(sizes_table.c.id, sizes_table.c.product_id).order_by(
            sizes_table.c.product_id.asc(),
            sizes_table.c.sort_order.asc(),
            sizes_table.c.id.asc(),
        )
    ):
        sizes_by_product.setdefault(row.product_id, []).append(row.id)

    for product_id, size_ids in sizes_by_product.items():
        total = product_stock.get(product_id, 0)
        base, remainder = divmod(total, len(size_ids))
        for idx, size_id in enumerate(size_ids):
            qty = base + (1 if idx < remainder else 0)
            bind.execute(
                sizes_table.update()
                .where(sizes_table.c.id == size_id)
                .values(stock=qty)
            )


def downgrade():
    with op.batch_alter_table("product_sizes", schema=None) as batch_op:
        batch_op.drop_constraint("ck_product_sizes_stock_non_negative", type_="check")
        batch_op.drop_column("stock")

    with op.batch_alter_table("order_items", schema=None) as batch_op:
        batch_op.drop_column("size_label")
