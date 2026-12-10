"""Create least-privilege API and worker database roles."""

import os
import re

import sqlalchemy as sa
from alembic import op

revision = "0015_runtime_roles"
down_revision = "0014_analyst_tools"
branch_labels = None
depends_on = None

API_ROLE = "analyst_api_runtime"
WORKER_ROLE = "analyst_worker_runtime"
PASSWORD_PATTERN = re.compile(r"^[A-Za-z0-9_-]{40,}$")


def _password_from_environment(name: str) -> str:
    value = os.getenv(name, "")
    if not PASSWORD_PATTERN.fullmatch(value):
        raise RuntimeError(f"{name} must be a generated URL-safe password of at least 40 characters.")
    return value


def _create_role(connection, name: str, password: str, connection_limit: int) -> None:
    exists = connection.execute(
        sa.text("SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = :role"), {"role": name},
    ).scalar_one_or_none()
    if exists:
        raise RuntimeError(f"Refusing to reuse the existing PostgreSQL role {name}; resolve the name collision first.")
    # Role names and passwords are fixed/validated URL-safe values above.
    connection.exec_driver_sql(
        f"CREATE ROLE {name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT "
        f"NOREPLICATION NOBYPASSRLS CONNECTION LIMIT {connection_limit} PASSWORD '{password}'"
    )
    connection.exec_driver_sql(f"ALTER ROLE {name} SET search_path TO pg_catalog, public")


def upgrade() -> None:
    connection = op.get_bind()
    # Integration tests migrate into temporary schemas on a shared PostgreSQL
    # instance; they must not create cluster-wide login roles or alter public.
    if connection.execute(sa.text("SELECT current_schema()")).scalar_one() != "public":
        return
    api_password = _password_from_environment("POSTGRES_API_PASSWORD")
    worker_password = _password_from_environment("POSTGRES_WORKER_PASSWORD")

    _create_role(connection, API_ROLE, api_password, 20)
    _create_role(connection, WORKER_ROLE, worker_password, 20)

    connection.exec_driver_sql("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
    connection.exec_driver_sql("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC")
    connection.exec_driver_sql("REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC")
    connection.exec_driver_sql(f"GRANT USAGE ON SCHEMA public TO {API_ROLE}, {WORKER_ROLE}")
    database_name = connection.execute(sa.text("SELECT current_database()")).scalar_one()
    quoted_database = connection.dialect.identifier_preparer.quote(database_name)
    connection.exec_driver_sql(
        f"GRANT CONNECT ON DATABASE {quoted_database} TO {API_ROLE}, {WORKER_ROLE}"
    )

    # The API needs application DML, but never owns tables or bypasses RLS.
    connection.exec_driver_sql(
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {API_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {API_ROLE}"
    )
    connection.exec_driver_sql(f"REVOKE ALL ON TABLE public.alembic_version FROM {API_ROLE}")

    # The worker receives only the columns and operations used by scheduled
    # reports and KPI evaluation; it cannot read credentials or alter schemas.
    connection.exec_driver_sql(
        f"GRANT SELECT (id, email) ON TABLE public.accounts TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT (account_id, id, name, column_names, rows, semantic) "
        f"ON TABLE public.account_datasets TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT (account_id, id, draft) ON TABLE public.account_dashboards TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT (account_id, dashboard_id, token_hash, revoked_at, expires_at, "
        f"visibility, permission, access_mode, invite_email) "
        f"ON TABLE public.account_dashboard_shares TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(f"GRANT INSERT ON TABLE public.analytical_reports TO {WORKER_ROLE}")
    connection.exec_driver_sql(
        f"GRANT SELECT (id) ON TABLE public.analytical_reports TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT UPDATE (status, completed_at, result, failure) "
        f"ON TABLE public.analytical_reports TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT ON TABLE public.report_schedules TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT UPDATE (next_run_at, last_status, last_error, last_run_at) "
        f"ON TABLE public.report_schedules TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT ON TABLE public.account_kpi_alerts TO {WORKER_ROLE}"
    )
    # PostgreSQL requires an UPDATE privilege for SELECT ... FOR UPDATE. The
    # worker only receives the harmless timestamp column, not alert settings.
    connection.exec_driver_sql(
        f"GRANT UPDATE (updated_at) ON TABLE public.account_kpi_alerts TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT SELECT, INSERT, DELETE ON TABLE public.account_kpi_alert_events TO {WORKER_ROLE}"
    )
    connection.exec_driver_sql(
        f"GRANT UPDATE (message) ON TABLE public.account_kpi_alert_events TO {WORKER_ROLE}"
    )

    # Future application tables created by this migration owner remain usable
    # by the API without granting schema ownership or DDL to the runtime role.
    connection.exec_driver_sql(
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE "
        f"ON TABLES TO {API_ROLE}"
    )
    connection.exec_driver_sql(
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT "
        f"ON SEQUENCES TO {API_ROLE}"
    )


def downgrade() -> None:
    connection = op.get_bind()
    if connection.execute(sa.text("SELECT current_schema()")).scalar_one() != "public":
        return
    connection.exec_driver_sql(
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM {API_ROLE}"
    )
    connection.exec_driver_sql(
        f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE USAGE, SELECT ON SEQUENCES FROM {API_ROLE}"
    )
    for role in (API_ROLE, WORKER_ROLE):
        connection.exec_driver_sql(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {role}")
        connection.exec_driver_sql(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {role}")
        connection.exec_driver_sql(f"REVOKE USAGE ON SCHEMA public FROM {role}")
    connection.exec_driver_sql(f"DROP ROLE {WORKER_ROLE}")
    connection.exec_driver_sql(f"DROP ROLE {API_ROLE}")
