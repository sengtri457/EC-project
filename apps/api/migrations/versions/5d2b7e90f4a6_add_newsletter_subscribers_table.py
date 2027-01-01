"""add newsletter_subscribers table

Revision ID: 5d2b7e90f4a6
Revises: 3a8c5f21d9e4
Create Date: 2027-01-01 09:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "5d2b7e90f4a6"
down_revision = "3a8c5f21d9e4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "newsletter_subscribers",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_newsletter_subscribers_email"),
        "newsletter_subscribers",
        ["email"],
        unique=True,
    )
    if op.get_bind().dialect.name == "postgresql":
        # No policies, so Supabase PostgREST cannot read subscriber emails.
        op.execute("ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;")


def downgrade():
    op.drop_index(
        op.f("ix_newsletter_subscribers_email"), table_name="newsletter_subscribers"
    )
    op.drop_table("newsletter_subscribers")
