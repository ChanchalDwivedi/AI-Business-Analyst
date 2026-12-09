# Release Readiness — Batch 23

## Current decision

**Not ready for production release.** The repository has useful end-to-end coverage and a local Docker Compose stack, but not all promised batches are integrated, and the current deployment gateway is HTTP-only. Do not treat a successful frontend build as evidence that the full application is ready for production.

## Release gates

- Run the dashboard-library Playwright workflow to verify search, theme filtering and sorting, rename, duplication, and version restore. These controls are implemented and documented in [Saved Dashboard Library](Dashboard-Library.md); verification remains a release gate.
- Run the share permission checks against PostgreSQL, including invitee mismatch, editor writes, revoked/expired links, and row-level policies. Use a non-superuser application database role without `BYPASSRLS` so PostgreSQL enforces those policies.
- Run the analyst-tools workflow against Docker Compose to verify saved-dataset SQL limits, query history isolation, KPI alert evaluation and scheduling, notification preferences, and local AI assistance. These features are implemented and documented in [Analyst Tools](Analyst-Tools.md); release verification remains pending.
- Run all API and integration tests against a clean PostgreSQL database, apply every Alembic migration from baseline, then verify backup and restore against an isolated database.
- Run the Playwright suite against the Docker Compose application with AI enabled where required. Verify guest, authenticated, multi-source, save/edit/export, and permission workflows.
- Configure a public hostname and HTTPS termination, secure cookies, SMTP credentials, secrets, firewall/network boundaries, persistent volumes, and operational logs before deployment.
- Measure memory, CPU, upload limits, export limits, database pool behavior, and concurrent workloads against the intended deployment size.

## Available verification

The repository includes Playwright workflows for guest dashboards, imports, dashboard generation/editing, analytics, chatbot, exports, accounts, and workspaces, plus API and integration tests. These must be executed in the supported Node, Python, and Docker environment; test files existing in the repository do not count as a passing release run.

## Deployment notes

Compose is for local development and currently publishes the gateway over HTTP on loopback. Caddy's current configuration has no public hostname or TLS policy. The example environment file intentionally contains no production secrets. Production deployment requires a domain-aware HTTPS configuration and a documented secret/backup procedure. Mailpit is local-only and must not be exposed as production mail delivery.
