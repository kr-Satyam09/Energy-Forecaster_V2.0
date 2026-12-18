"""Forecast vs actual (what the meter really read) and demo accounts.

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("is_demo", sa.Boolean, nullable=False, server_default=sa.false()))
    op.add_column("forecasts", sa.Column("actuals", sa.JSON))
    op.add_column("forecasts", sa.Column("actuals_at", sa.DateTime(timezone=True)))
    op.add_column("forecasts", sa.Column("actuals_allow_training", sa.Boolean, nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table("forecasts") as b:
        b.drop_column("actuals_allow_training")
        b.drop_column("actuals_at")
        b.drop_column("actuals")
    with op.batch_alter_table("users") as b:
        b.drop_column("is_demo")
