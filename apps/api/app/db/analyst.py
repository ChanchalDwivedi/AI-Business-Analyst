from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, Numeric, String, Table, Uuid, false, true

from app.db.base import Base

query_history = Table(
    "account_query_history", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("account_id", Uuid, nullable=False),
    Column("dataset_id", Uuid, nullable=False),
    Column("query_text", String(12000), nullable=False),
    Column("status", String(7), nullable=False),
    Column("row_count", Integer),
    Column("duration_ms", Integer),
    Column("error_message", String(300)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(
        ["account_id", "dataset_id"],
        ["account_datasets.account_id", "account_datasets.id"],
        ondelete="CASCADE",
    ),
    CheckConstraint("status IN ('success', 'error')", name="ck_query_history_status"),
    CheckConstraint("row_count IS NULL OR row_count >= 0", name="ck_query_history_rows"),
    CheckConstraint("duration_ms IS NULL OR duration_ms >= 0", name="ck_query_history_duration"),
    CheckConstraint(
        "(status = 'success' AND row_count IS NOT NULL AND error_message IS NULL) OR "
        "(status = 'error' AND row_count IS NULL)",
        name="ck_query_history_result",
    ),
    Index("ix_account_query_history_recency", "account_id", "created_at"),
)

kpi_alerts = Table(
    "account_kpi_alerts", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("account_id", Uuid, nullable=False),
    Column("dashboard_id", Uuid, nullable=False),
    Column("metric_name", String(80), nullable=False),
    Column("direction", String(8), nullable=False),
    Column("threshold", Numeric(20, 6), nullable=False),
    Column("target", Numeric(20, 6)),
    Column("frequency", String(7), nullable=False),
    Column("enabled", Boolean, nullable=False),
    Column("notify_in_app", Boolean, nullable=False, server_default=true()),
    Column("notify_email", Boolean, nullable=False, server_default=false()),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(
        ["account_id", "dashboard_id"],
        ["account_dashboards.account_id", "account_dashboards.id"],
        ondelete="CASCADE",
    ),
    CheckConstraint("char_length(metric_name) > 0", name="ck_kpi_alert_metric_name"),
    CheckConstraint("direction IN ('above', 'below')", name="ck_kpi_alert_direction"),
    CheckConstraint("frequency IN ('hourly', 'daily', 'weekly')", name="ck_kpi_alert_frequency"),
    Index("ix_account_kpi_alerts_dashboard", "account_id", "dashboard_id", "enabled"),
)

kpi_alert_events = Table(
    "account_kpi_alert_events", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("alert_id", Uuid, ForeignKey("account_kpi_alerts.id", ondelete="CASCADE"), nullable=False),
    Column("evaluated_at", DateTime(timezone=True), nullable=False),
    Column("observed_value", Numeric(20, 6)),
    Column("outcome", String(9), nullable=False),
    Column("message", String(300)),
    CheckConstraint("outcome IN ('triggered', 'clear', 'error')", name="ck_kpi_alert_event_outcome"),
    Index("ix_account_kpi_alert_events_recency", "alert_id", "evaluated_at"),
)
