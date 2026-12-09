# Release Readiness — Batch 23

## Current decision

**Not ready for production release.** The repository has useful end-to-end coverage and a local Docker Compose stack, but not all promised batches are integrated, and the current deployment gateway is HTTP-only. Do not treat a successful frontend build as evidence that the full application is ready for production.

## Release gates

- Complete and verify Batch 20 dashboard library search, organization, rename, duplication, and version restore UI.
- Complete Batch 21 share management and token access endpoints, public viewer, password/expiry/revocation behavior, access logs, and row-level data isolation. Migration `0012_dashboard_sharing` is currently schema groundwork only.
- Complete Batch 22 analyst SQL, saved query history, KPI alerts/targets, localization, and AI formula/query assistance.
- Run all API and integration tests against a clean PostgreSQL database, apply every Alembic migration from baseline, then verify backup and restore against an isolated database.
- Run the Playwright suite against the Docker Compose application with AI enabled where required. Verify guest, authenticated, multi-source, save/edit/export, and permission workflows.
- Configure a public hostname and HTTPS termination, secure cookies, SMTP credentials, secrets, firewall/network boundaries, persistent volumes, and operational logs before deployment.
- Measure memory, CPU, upload limits, export limits, database pool behavior, and concurrent workloads against the intended deployment size.

## Available verification

The repository includes Playwright workflows for guest dashboards, imports, dashboard generation/editing, analytics, chatbot, exports, accounts, and workspaces, plus API and integration tests. These must be executed in the supported Node, Python, and Docker environment; test files existing in the repository do not count as a passing release run.

## Deployment notes

Compose is for local development and currently publishes the gateway over HTTP on loopback. Caddy's current configuration has no public hostname or TLS policy. The example environment file intentionally contains no production secrets. Production deployment requires a domain-aware HTTPS configuration and a documented secret/backup procedure. Mailpit is local-only and must not be exposed as production mail delivery.
