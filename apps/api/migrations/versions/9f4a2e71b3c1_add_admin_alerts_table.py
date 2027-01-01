"""add admin_alerts table with rls

Revision ID: 9f4a2e71b3c1
Revises: 5d2b7e90f4a6
Create Date: 2027-01-01 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "9f4a2e71b3c1"
down_revision = "5d2b7e90f4a6"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "admin_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(length=40), nullable=False),
        sa.Column("dedupe_key", sa.String(length=120), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("order_code", sa.String(length=64), nullable=False),
        sa.Column("order_status", sa.String(length=30), nullable=False),
        sa.Column("payment_method", sa.String(length=20), nullable=True),
        sa.Column("amount_usd", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("amount_khr", sa.Integer(), nullable=False),
        sa.Column("customer_name", sa.String(length=160), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("telegram_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("telegram_error", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "event_type IN ('order_created', 'payment_confirmed')",
            name="ck_admin_alerts_event_type_valid",
        ),
        sa.CheckConstraint(
            "amount_usd >= 0",
            name="ck_admin_alerts_amount_usd_non_negative",
        ),
        sa.CheckConstraint(
            "amount_khr >= 0",
            name="ck_admin_alerts_amount_khr_non_negative",
        ),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("dedupe_key", name="uq_admin_alerts_dedupe_key"),
    )
    with op.batch_alter_table("admin_alerts", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_admin_alerts_order_id"), ["order_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_order_code"), ["order_code"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_is_read"), ["is_read"], unique=False)
        batch_op.create_index(batch_op.f("ix_admin_alerts_created_at"), ["created_at"], unique=False)

    # Deny PostgREST reads via anon/authenticated keys while Flask's postgres role keeps access.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;")


def downgrade():
    with op.batch_alter_table("admin_alerts", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_admin_alerts_created_at"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_is_read"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_order_code"))
        batch_op.drop_index(batch_op.f("ix_admin_alerts_order_id"))
    op.drop_table("admin_alerts")
