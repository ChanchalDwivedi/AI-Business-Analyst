from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Table, Uuid
from sqlalchemy.dialects.postgresql import JSONB

from app.db.base import Base

accounts = Table(
    "accounts", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("email", String(254), nullable=False, unique=True),
    Column("password_hash", String(255), nullable=False),
    Column("appearance", String(5)),
    Column("display_name", String(80)),
    CheckConstraint("appearance IN ('light', 'dark')", name="ck_accounts_appearance"),
    CheckConstraint("char_length(display_name) > 0", name="ck_accounts_display_name"),
)

recovery_tokens = Table(
    "account_recovery_tokens", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("token_hash", String(64), nullable=False, unique=True),
    Column("expires_at", DateTime(timezone=True), nullable=False),
)

sessions = Table(
    "account_sessions", Base.metadata,
    Column("token_hash", String(64), primary_key=True),
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Index("ix_account_sessions_account_id", "account_id"),
    Index("ix_account_sessions_expires_at", "expires_at"),
)

dashboards = Table(
    "account_dashboards", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("draft", JSONB, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Index("ix_account_dashboards_recency", "account_id", "updated_at"),
)

dashboard_versions = Table(
    "account_dashboard_versions", Base.metadata,
    Column("account_id", Uuid, primary_key=True),
    Column("dashboard_id", Uuid, primary_key=True),
    Column("version", Integer, primary_key=True),
    Column("draft", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(["account_id", "dashboard_id"], ["account_dashboards.account_id", "account_dashboards.id"], ondelete="CASCADE"),
    Index("ix_account_dashboard_versions", "account_id", "dashboard_id", "version"),
)

dashboard_shares = Table(
    "account_dashboard_shares", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("account_id", Uuid, nullable=False),
    Column("dashboard_id", Uuid, nullable=False),
    Column("token_hash", String(64), nullable=False, unique=True),
    Column("visibility", String(8), nullable=False),
    Column("access_mode", String(12), nullable=False, server_default="link"),
    Column("invite_email", String(254)),
    Column("permission", String(6), nullable=False),
    Column("password_hash", String(255)),
    Column("expires_at", DateTime(timezone=True)),
    Column("revoked_at", DateTime(timezone=True)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(["account_id", "dashboard_id"], ["account_dashboards.account_id", "account_dashboards.id"], ondelete="CASCADE"),
    CheckConstraint("visibility IN ('private', 'public')", name="ck_dashboard_shares_visibility"),
    CheckConstraint("access_mode IN ('link', 'invite')", name="ck_dashboard_shares_access_mode"),
    CheckConstraint("(access_mode = 'invite' AND invite_email IS NOT NULL) OR (access_mode = 'link' AND invite_email IS NULL)", name="ck_dashboard_shares_invitee"),
    CheckConstraint("permission IN ('viewer', 'editor')", name="ck_dashboard_shares_permission"),
)

share_access_history = Table(
    "account_dashboard_share_access", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("share_id", Uuid, ForeignKey("account_dashboard_shares.id", ondelete="CASCADE"), nullable=False),
    Column("accessed_at", DateTime(timezone=True), nullable=False),
    Column("outcome", String(16), nullable=False),
    Index("ix_dashboard_share_access", "share_id", "accessed_at"),
)
