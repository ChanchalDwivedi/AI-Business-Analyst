# Dashboard Sharing

Account owners can create revocable links for saved dashboards. Links support optional Argon2-protected passwords and expiration. Public links are viewer-only. Private links require an authenticated account. Invite-only links additionally require the signed-in account email to match the invited address. The owner copies the one-time link and shares it with that person; invitations are not sent by email. Private editor links allow authenticated editors to update the dashboard through the share page. The share token is generated with cryptographic randomness; only its SHA-256 digest is stored, and the raw token is returned only at creation.

The owner library can create links, list their visibility/permission/invitee/expiry/revocation status, inspect access attempts, and revoke active links. Shared dashboard retrieval validates token, revocation, expiry, visibility, invitee and password before returning the dashboard. Shared views return a bounded table preview. Editor changes create a dashboard version before saving.

Access history records time and grant/deny outcome without storing IP addresses. PostgreSQL row-level security on account dashboards, versions, shares and access history uses transaction-local account and validated share-token context. Application database roles must not be superusers or have `BYPASSRLS`, because PostgreSQL bypasses RLS for those roles. Workspace dashboards continue to use existing workspace membership checks.

Apply Alembic revision `0013_dashboard_rls` (which includes the prior sharing migration) before using share APIs. Verify the revision and run the API permission tests in the Python/PostgreSQL environment before deployment.
