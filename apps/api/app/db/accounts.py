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
