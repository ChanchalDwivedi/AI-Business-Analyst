"""Keep restorable snapshots of saved dashboards."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0011_dashboard_versions"
down_revision = "0010_analytical_reports"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_dashboard_versions",
        sa.Column("account_id", sa.Uuid(), primary_key=True),
        sa.Column("dashboard_id", sa.Uuid(), primary_key=True),
        sa.Column("version", sa.Integer(), primary_key=True),
        sa.Column("draft", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["account_id", "dashboard_id"], ["account_dashboards.account_id", "account_dashboards.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_account_dashboard_versions", "account_dashboard_versions", ["account_id", "dashboard_id", "version"])


def downgrade() -> None:
    op.drop_index("ix_account_dashboard_versions", table_name="account_dashboard_versions")
    op.drop_table("account_dashboard_versions")
