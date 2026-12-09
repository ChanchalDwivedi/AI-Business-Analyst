"""Add revocable dashboard share links and access history."""
import sqlalchemy as sa
from alembic import op

revision = "0012_dashboard_sharing"
down_revision = "0011_dashboard_versions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("account_dashboard_shares",
        sa.Column("id", sa.Uuid(), primary_key=True), sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("dashboard_id", sa.Uuid(), nullable=False), sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("visibility", sa.String(8), nullable=False), sa.Column("permission", sa.String(6), nullable=False),
        sa.Column("access_mode", sa.String(12), nullable=False, server_default="link"), sa.Column("invite_email", sa.String(254)),
        sa.Column("password_hash", sa.String(255)), sa.Column("expires_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["account_id", "dashboard_id"], ["account_dashboards.account_id", "account_dashboards.id"], ondelete="CASCADE"),
        sa.CheckConstraint("visibility IN ('private', 'public')", name="ck_dashboard_shares_visibility"),
        sa.CheckConstraint("access_mode IN ('link', 'invite')", name="ck_dashboard_shares_access_mode"),
        sa.CheckConstraint("(access_mode = 'invite' AND invite_email IS NOT NULL) OR (access_mode = 'link' AND invite_email IS NULL)", name="ck_dashboard_shares_invitee"),
        sa.CheckConstraint("permission IN ('viewer', 'editor')", name="ck_dashboard_shares_permission"))
    op.create_table("account_dashboard_share_access",
        sa.Column("id", sa.Uuid(), primary_key=True), sa.Column("share_id", sa.Uuid(), sa.ForeignKey("account_dashboard_shares.id", ondelete="CASCADE"), nullable=False),
        sa.Column("accessed_at", sa.DateTime(timezone=True), nullable=False), sa.Column("outcome", sa.String(16), nullable=False))
    op.create_index("ix_dashboard_share_access", "account_dashboard_share_access", ["share_id", "accessed_at"])


def downgrade() -> None:
    op.drop_index("ix_dashboard_share_access", table_name="account_dashboard_share_access")
    op.drop_table("account_dashboard_share_access")
    op.drop_table("account_dashboard_shares")
