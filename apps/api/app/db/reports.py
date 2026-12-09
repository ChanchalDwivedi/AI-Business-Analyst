from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, Index, String, Table, Uuid
from sqlalchemy.dialects.postgresql import JSONB

from app.db.base import Base

reports = Table(
    "analytical_reports", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
    Column("workspace_id", Uuid, ForeignKey("workspaces.id", ondelete="CASCADE")),
    Column("title", String(160), nullable=False),
    Column("report_type", String(24), nullable=False),
    Column("status", String(16), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("completed_at", DateTime(timezone=True)),
    Column("request", JSONB, nullable=False),
    Column("result", JSONB),
    Column("failure", String(240)),
    CheckConstraint("report_type IN ('executive','performance','kpi','trend','anomaly','forecast','custom')", name="ck_analytical_reports_type"),
    CheckConstraint("status IN ('queued','running','completed','failed')", name="ck_analytical_reports_status"),
    Index("ix_analytical_reports_owner_recent", "account_id", "created_at"),
)

report_schedules = Table(
    "report_schedules", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
    Column("workspace_id", Uuid, ForeignKey("workspaces.id", ondelete="CASCADE")),
    Column("title", String(160), nullable=False),
    Column("report_type", String(24), nullable=False),
    Column("recipients", JSONB, nullable=False),
    Column("request", JSONB, nullable=False),
    Column("frequency", String(12), nullable=False),
    Column("next_run_at", DateTime(timezone=True), nullable=False),
    Column("enabled", Boolean, nullable=False, server_default="true"),
    Column("last_status", String(16)),
    Column("last_error", String(240)),
    Column("last_run_at", DateTime(timezone=True)),
    CheckConstraint("report_type IN ('executive','performance','kpi','trend','anomaly','forecast','custom')", name="ck_report_schedules_type"),
    CheckConstraint("frequency IN ('daily','weekly','monthly')", name="ck_report_schedules_frequency"),
    Index("ix_report_schedules_due", "enabled", "next_run_at"),
)
