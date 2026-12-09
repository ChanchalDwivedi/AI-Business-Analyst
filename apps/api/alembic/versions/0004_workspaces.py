"""Add shared workspaces, role membership and workspace-scoped dashboards."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004_workspaces"
down_revision = "0003_account_management"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "workspaces",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.CheckConstraint("length(trim(name)) > 0", name="ck_workspaces_name"),
    )
    op.create_table(
        "workspace_members",
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey(
            "accounts.id", name="fk_workspace_members_account_id", ondelete="RESTRICT",
        ), primary_key=True),
        sa.Column("role", sa.String(6), nullable=False),
        sa.CheckConstraint("role IN ('admin', 'editor', 'viewer')", name="ck_workspace_members_role"),
    )
    op.create_index("ix_workspace_members_account_id", "workspace_members", ["account_id"])
    op.create_table(
        "workspace_dashboards",
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("draft", JSONB(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_workspace_dashboards_recency", "workspace_dashboards", ["workspace_id", "updated_at"])


def downgrade() -> None:
    op.drop_table("workspace_dashboards")
    op.drop_table("workspace_members")
    op.drop_table("workspaces")
