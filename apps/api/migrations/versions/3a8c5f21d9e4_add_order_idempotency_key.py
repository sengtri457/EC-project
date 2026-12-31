"""add order idempotency_key column

Revision ID: 3a8c5f21d9e4
Revises: c7b9e41a2d08
Create Date: 2026-12-31 10:45:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "3a8c5f21d9e4"
down_revision = "c7b9e41a2d08"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("idempotency_key", sa.String(length=128), nullable=True)
        )
        batch_op.create_index(
            batch_op.f("ix_orders_idempotency_key"),
            ["idempotency_key"],
            unique=True,
        )


def downgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_orders_idempotency_key"))
        batch_op.drop_column("idempotency_key")
