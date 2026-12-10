"""Add account-owned SQL query history and KPI alerts."""
import sqlalchemy as sa
from alembic import op

revision = "0014_analyst_tools"
down_revision = ("0013_dashboard_rls", "0013_sql_query_history")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_query_history",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("dataset_id", sa.Uuid(), nullable=False),
        sa.Column("query_text", sa.String(12000), nullable=False),
        sa.Column("status", sa.String(7), nullable=False),
        sa.Column("row_count", sa.Integer()),
        sa.Column("duration_ms", sa.Integer()),
        sa.Column("error_message", sa.String(300)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["account_id", "dataset_id"],
            ["account_datasets.account_id", "account_datasets.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("status IN ('success', 'error')", name="ck_query_history_status"),
        sa.CheckConstraint("row_count IS NULL OR row_count >= 0", name="ck_query_history_rows"),
        sa.CheckConstraint("duration_ms IS NULL OR duration_ms >= 0", name="ck_query_history_duration"),
        sa.CheckConstraint(
            "(status = 'success' AND row_count IS NOT NULL AND error_message IS NULL) OR "
            "(status = 'error' AND row_count IS NULL)",
            name="ck_query_history_result",
        ),
    )
    op.create_index("ix_account_query_history_recency", "account_query_history", ["account_id", "created_at"])

    op.create_table(
        "account_kpi_alerts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("dashboard_id", sa.Uuid(), nullable=False),
        sa.Column("metric_name", sa.String(80), nullable=False),
        sa.Column("direction", sa.String(8), nullable=False),
        sa.Column("threshold", sa.Numeric(20, 6), nullable=False),
        sa.Column("target", sa.Numeric(20, 6)),
        sa.Column("frequency", sa.String(7), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("notify_in_app", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notify_email", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["account_id", "dashboard_id"],
            ["account_dashboards.account_id", "account_dashboards.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("char_length(metric_name) > 0", name="ck_kpi_alert_metric_name"),
        sa.CheckConstraint("direction IN ('above', 'below')", name="ck_kpi_alert_direction"),
        sa.CheckConstraint("frequency IN ('hourly', 'daily', 'weekly')", name="ck_kpi_alert_frequency"),
    )
    op.create_index(
        "ix_account_kpi_alerts_dashboard", "account_kpi_alerts", ["account_id", "dashboard_id", "enabled"],
    )

    op.create_table(
        "account_kpi_alert_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("alert_id", sa.Uuid(), sa.ForeignKey("account_kpi_alerts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("observed_value", sa.Numeric(20, 6)),
        sa.Column("outcome", sa.String(9), nullable=False),
        sa.Column("message", sa.String(300)),
        sa.CheckConstraint("outcome IN ('triggered', 'clear', 'error')", name="ck_kpi_alert_event_outcome"),
    )
    op.create_index("ix_account_kpi_alert_events_recency", "account_kpi_alert_events", ["alert_id", "evaluated_at"])

    for table in ("account_query_history", "account_kpi_alerts"):
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE public.{table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_account_policy ON public.{table}
            FOR ALL
            USING (account_id::text = (SELECT nullif(current_setting('app.account_id', true), '')))
            WITH CHECK (account_id::text = (SELECT nullif(current_setting('app.account_id', true), '')))
        """)

    op.execute("ALTER TABLE public.account_kpi_alert_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.account_kpi_alert_events FORCE ROW LEVEL SECURITY")
    op.execute("""
        CREATE POLICY account_kpi_alert_events_account_policy ON public.account_kpi_alert_events
        FOR ALL
        USING (EXISTS (
          SELECT 1 FROM public.account_kpi_alerts a
          WHERE a.id = alert_id
            AND a.account_id::text = (SELECT nullif(current_setting('app.account_id', true), ''))
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM public.account_kpi_alerts a
          WHERE a.id = alert_id
            AND a.account_id::text = (SELECT nullif(current_setting('app.account_id', true), ''))
        ))
    """)


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS account_kpi_alert_events_account_policy ON public.account_kpi_alert_events")
    for table in ("account_query_history", "account_kpi_alerts", "account_kpi_alert_events"):
        op.execute(f"ALTER TABLE public.{table} NO FORCE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE public.{table} DISABLE ROW LEVEL SECURITY")
    for table in ("account_kpi_alert_events", "account_kpi_alerts", "account_query_history"):
        op.drop_table(table)
