"""Add private datasets to the account library."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005_account_datasets"
down_revision = "0004_workspaces"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_datasets",
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("column_names", JSONB(), nullable=False),
        sa.Column("rows", JSONB(), nullable=False),
        sa.Column("row_count", sa.Integer(), sa.Computed("jsonb_array_length(rows)", persisted=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("char_length(name) > 0", name="ck_account_datasets_name"),
        sa.CheckConstraint("jsonb_array_length(column_names) BETWEEN 1 AND 30", name="ck_account_datasets_columns"),
        sa.CheckConstraint("row_count BETWEEN 1 AND 3000", name="ck_account_datasets_rows"),
    )


def downgrade() -> None:
    op.drop_table("account_datasets")
