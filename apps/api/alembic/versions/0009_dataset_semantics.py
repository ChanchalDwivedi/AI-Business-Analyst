"""Store reusable dataset semantic metadata."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009_dataset_semantics"
down_revision = "0008_dataset_lineages"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("account_datasets", sa.Column("semantic", JSONB(none_as_null=True)))


def downgrade() -> None:
    op.drop_column("account_datasets", "semantic")
