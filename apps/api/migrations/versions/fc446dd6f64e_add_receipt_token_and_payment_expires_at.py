"""add receipt_token and payment expires_at

Revision ID: fc446dd6f64e
Revises: 8aa02a0aec35
Create Date: 2026-12-28 21:32:32.604344

"""
import secrets
from alembic import op
import sqlalchemy as sa


revision = "fc446dd6f64e"
down_revision = "8aa02a0aec35"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(sa.Column("receipt_token", sa.String(length=64), nullable=True))

    # Backfill existing rows with unique tokens before enforcing NOT NULL + UNIQUE.
    bind = op.get_bind()
    orders_table = sa.table(
        "orders",
        sa.column("id", sa.Integer),
        sa.column("receipt_token", sa.String(length=64)),
    )
    rows = bind.execute(
        sa.select(orders_table.c.id).where(orders_table.c.receipt_token.is_(None))
    ).fetchall()
    for (order_id,) in rows:
        bind.execute(
            orders_table.update()
            .where(orders_table.c.id == order_id)
            .values(receipt_token=secrets.token_urlsafe(24))
        )

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.alter_column("receipt_token", existing_type=sa.String(length=64), nullable=False)
        batch_op.create_index(batch_op.f("ix_orders_receipt_token"), ["receipt_token"], unique=True)

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(batch_op.f("ix_payments_expires_at"), ["expires_at"], unique=False)


def downgrade():
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_payments_expires_at"))
        batch_op.drop_column("expires_at")

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_orders_receipt_token"))
        batch_op.drop_column("receipt_token")
