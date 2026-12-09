"""Enforce account and share access at the PostgreSQL row level."""
from alembic import op

revision = "0013_dashboard_rls"
down_revision = "0012_dashboard_sharing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The API sets these transaction-local values only after resolving the
    # session or validating the share token. The token policy is further
    # constrained by share state, target dashboard, permission and invitee.
    op.execute("""
        CREATE FUNCTION public.dashboard_share_allows(target_account uuid, target_dashboard uuid, write_access boolean)
        RETURNS boolean
        LANGUAGE sql STABLE
        SET search_path = pg_catalog, public
        AS $$
          SELECT EXISTS (
            SELECT 1 FROM public.account_dashboard_shares s
            WHERE s.account_id = target_account
              AND s.dashboard_id = target_dashboard
              AND s.token_hash = nullif(current_setting('app.share_token_hash', true), '')
              AND s.revoked_at IS NULL
              AND (s.expires_at IS NULL OR s.expires_at > statement_timestamp())
              AND (NOT write_access OR (s.visibility = 'private' AND s.permission = 'editor'))
              AND (s.access_mode = 'link' OR
                   lower(s.invite_email) = lower(nullif(current_setting('app.account_email', true), '')))
          )
        $$
    """)

    for table in (
        "account_dashboards", "account_dashboard_versions",
        "account_dashboard_shares", "account_dashboard_share_access",
    ):
        op.execute(f'ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY')
        op.execute(f'ALTER TABLE public.{table} FORCE ROW LEVEL SECURITY')

    op.execute("""
        CREATE POLICY account_dashboards_select ON public.account_dashboards
        FOR SELECT USING (
          account_id::text = nullif(current_setting('app.account_id', true), '')
          OR public.dashboard_share_allows(account_id, id, false)
        )
    """)
    op.execute("""
        CREATE POLICY account_dashboards_owner_write ON public.account_dashboards
        FOR ALL USING (account_id::text = nullif(current_setting('app.account_id', true), ''))
        WITH CHECK (account_id::text = nullif(current_setting('app.account_id', true), ''))
    """)
    op.execute("""
        CREATE POLICY account_dashboards_editor_write ON public.account_dashboards
        FOR UPDATE USING (public.dashboard_share_allows(account_id, id, true))
        WITH CHECK (public.dashboard_share_allows(account_id, id, true))
    """)

    op.execute("""
        CREATE POLICY dashboard_versions_account ON public.account_dashboard_versions
        FOR ALL USING (
          account_id::text = nullif(current_setting('app.account_id', true), '')
        )
        WITH CHECK (
          account_id::text = nullif(current_setting('app.account_id', true), '')
        )
    """)
    op.execute("""
        CREATE POLICY dashboard_versions_editor_insert ON public.account_dashboard_versions
        FOR INSERT WITH CHECK (public.dashboard_share_allows(account_id, dashboard_id, true))
    """)
    op.execute("""
        CREATE POLICY dashboard_shares_owner ON public.account_dashboard_shares
        FOR ALL USING (account_id::text = nullif(current_setting('app.account_id', true), ''))
        WITH CHECK (account_id::text = nullif(current_setting('app.account_id', true), ''))
    """)
    op.execute("""
        CREATE POLICY dashboard_shares_token_lookup ON public.account_dashboard_shares
        FOR SELECT USING (token_hash = nullif(current_setting('app.share_token_hash', true), ''))
    """)
    op.execute("""
        CREATE POLICY dashboard_share_access_owner ON public.account_dashboard_share_access
        FOR ALL USING (EXISTS (
          SELECT 1 FROM public.account_dashboard_shares s
          WHERE s.id = share_id
            AND s.account_id::text = nullif(current_setting('app.account_id', true), '')
        ))
        WITH CHECK (EXISTS (
          SELECT 1 FROM public.account_dashboard_shares s
          WHERE s.id = share_id
            AND s.account_id::text = nullif(current_setting('app.account_id', true), '')
        ))
    """)
    op.execute("""
        CREATE POLICY dashboard_share_access_token ON public.account_dashboard_share_access
        FOR INSERT WITH CHECK (EXISTS (
          SELECT 1 FROM public.account_dashboard_shares s
          WHERE s.id = share_id
            AND s.token_hash = nullif(current_setting('app.share_token_hash', true), '')
        ))
    """)


def downgrade() -> None:
    for table in (
        "account_dashboard_share_access", "account_dashboard_shares",
        "account_dashboard_versions", "account_dashboards",
    ):
        op.execute(f'ALTER TABLE public.{table} NO FORCE ROW LEVEL SECURITY')
        op.execute(f'ALTER TABLE public.{table} DISABLE ROW LEVEL SECURITY')
    for policy in (
        "account_dashboards_select", "account_dashboards_owner_write", "account_dashboards_editor_write",
        "dashboard_versions_account", "dashboard_versions_editor_insert", "dashboard_shares_owner", "dashboard_shares_token_lookup",
        "dashboard_share_access_owner", "dashboard_share_access_token",
    ):
        table = {
            "account_dashboards_select": "account_dashboards",
            "account_dashboards_owner_write": "account_dashboards",
            "account_dashboards_editor_write": "account_dashboards",
            "dashboard_versions_account": "account_dashboard_versions",
            "dashboard_versions_editor_insert": "account_dashboard_versions",
            "dashboard_shares_owner": "account_dashboard_shares",
            "dashboard_shares_token_lookup": "account_dashboard_shares",
            "dashboard_share_access_owner": "account_dashboard_share_access",
            "dashboard_share_access_token": "account_dashboard_share_access",
        }[policy]
        op.execute(f'DROP POLICY IF EXISTS {policy} ON public.{table}')
    op.execute("DROP FUNCTION IF EXISTS public.dashboard_share_allows(uuid, uuid, boolean)")
