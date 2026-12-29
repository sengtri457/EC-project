"""add customer account fields

Revision ID: c7b9e41a2d08
Revises: e1c3f69ca866
Create Date: 2026-12-29 13:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "c7b9e41a2d08"
down_revision = "e1c3f69ca866"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("password_hash", sa.String(length=255), nullable=True)
        )
        batch_op.add_column(
            sa.Column("registered_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("default_city_province", sa.String(length=80), nullable=True)
        )
        batch_op.add_column(
            sa.Column("default_khan_district", sa.String(length=120), nullable=True)
        )
        batch_op.add_column(
            sa.Column("default_sangkat_commune", sa.String(length=120), nullable=True)
        )
        batch_op.add_column(
            sa.Column("default_street_address", sa.String(length=255), nullable=True)
        )
        batch_op.add_column(
            sa.Column("default_landmark", sa.String(length=255), nullable=True)
        )


def downgrade():
    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.drop_column("default_landmark")
        batch_op.drop_column("default_street_address")
        batch_op.drop_column("default_sangkat_commune")
        batch_op.drop_column("default_khan_district")
        batch_op.drop_column("default_city_province")
        batch_op.drop_column("registered_at")
        batch_op.drop_column("password_hash")
