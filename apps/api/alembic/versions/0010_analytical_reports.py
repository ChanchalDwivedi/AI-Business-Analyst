"""Store analytical reports, schedules, and delivery status."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0010_analytical_reports"
down_revision = "0009_dataset_semantics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "analytical_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id", ondelete="CASCADE")),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("report_type", sa.String(24), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("request", JSONB, nullable=False),
        sa.Column("result", JSONB),
        sa.Column("failure", sa.String(240)),
        sa.CheckConstraint("report_type IN ('executive','performance','kpi','trend','anomaly','forecast','custom')", name="ck_analytical_reports_type"),
        sa.CheckConstraint("status IN ('queued','running','completed','failed')", name="ck_analytical_reports_status"),
    )
    op.create_index("ix_analytical_reports_owner_recent", "analytical_reports", ["account_id", "created_at"])
    op.create_table(
        "report_schedules",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id", ondelete="CASCADE")),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("report_type", sa.String(24), nullable=False),
        sa.Column("recipients", JSONB, nullable=False),
        sa.Column("request", JSONB, nullable=False),
        sa.Column("frequency", sa.String(12), nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("last_status", sa.String(16)),
        sa.Column("last_error", sa.String(240)),
        sa.Column("last_run_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("report_type IN ('executive','performance','kpi','trend','anomaly','forecast','custom')", name="ck_report_schedules_type"),
        sa.CheckConstraint("frequency IN ('daily','weekly','monthly')", name="ck_report_schedules_frequency"),
    )
    op.create_index("ix_report_schedules_due", "report_schedules", ["enabled", "next_run_at"])


def downgrade() -> None:
    op.drop_index("ix_report_schedules_due", table_name="report_schedules")
    op.drop_table("report_schedules")
    op.drop_index("ix_analytical_reports_owner_recent", table_name="analytical_reports")
    op.drop_table("analytical_reports")
