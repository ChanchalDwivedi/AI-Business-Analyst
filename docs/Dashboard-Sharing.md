# Dashboard Sharing

Account owners can create revocable links for saved dashboards. Links support optional Argon2-protected passwords and expiration. Public links are viewer-only. Private links require an authenticated account. The share token is generated with cryptographic randomness; only its SHA-256 digest is stored, and the raw token is returned only at creation.

The owner library can create links, list their visibility/permission/expiry/revocation status, inspect access attempts, and revoke active links. Shared dashboard retrieval validates token, revocation, expiry, visibility and password before returning the dashboard. Shared views are read-only and return a bounded table preview.

Access history currently records time and grant/deny outcome without storing IP addresses. Private links currently allow any signed-in account with the link; email-specific invitations are not implemented. Workspace dashboards continue to use existing workspace membership checks. PostgreSQL row-level security policies and editor writes through links are not implemented; share links therefore remain viewer-only in the UI.

Apply Alembic revision `0012_dashboard_sharing` before using share APIs. Verify the revision and run the API permission tests in the Python/PostgreSQL environment before deployment.
