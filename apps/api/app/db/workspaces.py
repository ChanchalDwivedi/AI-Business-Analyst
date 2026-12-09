from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Index, String, Table, Uuid
from sqlalchemy.dialects.postgresql import JSONB

from app.db.base import Base

workspaces = Table(
    "workspaces", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("name", String(120), nullable=False),
    CheckConstraint("length(trim(name)) > 0", name="ck_workspaces_name"),
)

members = Table(
    "workspace_members", Base.metadata,
    Column("workspace_id", Uuid, ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True),
    Column("account_id", Uuid, ForeignKey(
        "accounts.id", name="fk_workspace_members_account_id", ondelete="RESTRICT",
    ), primary_key=True),
    Column("role", String(6), nullable=False),
    CheckConstraint("role IN ('admin', 'editor', 'viewer')", name="ck_workspace_members_role"),
    Index("ix_workspace_members_account_id", "account_id"),
)

dashboards = Table(
    "workspace_dashboards", Base.metadata,
    Column("workspace_id", Uuid, ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("draft", JSONB, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Index("ix_workspace_dashboards_recency", "workspace_id", "updated_at"),
)
