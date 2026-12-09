"""Store unified dataset lineage."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0008_dataset_lineages"
down_revision = "0007_dataset_versions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_dataset_lineages",
        sa.Column("account_id", sa.Uuid(), primary_key=True),
        sa.Column("dataset_id", sa.Uuid(), primary_key=True),
        sa.Column("recipe", JSONB(), nullable=False),
        sa.ForeignKeyConstraint(
            ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"],
            ondelete="CASCADE",
        ),
    )


def downgrade() -> None:
    op.drop_table("account_dataset_lineages")
