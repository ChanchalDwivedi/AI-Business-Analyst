"""Preserve originals and account dataset version history."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0007_dataset_versions"
down_revision = "0006_external_connections"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_dataset_versions",
        sa.Column("account_id", sa.Uuid(), primary_key=True),
        sa.Column("dataset_id", sa.Uuid(), primary_key=True),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("snapshot", JSONB(), nullable=False),
        sa.Column("original", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"], ondelete="CASCADE",
        ),
    )
    op.create_index("ix_dataset_versions_history", "account_dataset_versions", ["account_id", "dataset_id", "created_at", "id"])
    op.execute(
        """
        INSERT INTO account_dataset_versions (account_id, dataset_id, id, created_at, label, snapshot, original)
        SELECT account_id, id, id, updated_at, 'Initial saved snapshot',
               jsonb_build_object('name', name, 'columns', column_names, 'rows', rows), true
        FROM account_datasets
        """
    )


def downgrade() -> None:
    op.drop_table("account_dataset_versions")
