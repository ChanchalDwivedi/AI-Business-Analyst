# Full-stack security and repository review

Reviewed 10 December 2026. Scope: tracked frontend, FastAPI API, worker, database schema and migrations, dependencies, CI, Compose, Caddy, environment examples, Git state, and the local site at `http://localhost:3000`.

## Executive summary

Several fixes are now in the source: outbound email uses certificate-verified STARTTLS, production API documentation is disabled, gateway browser headers are set, request path logging is disabled for the API, analyst SQL has response and concurrency budgets, and accounts are limited to five active report schedules. Dependency advisory checks were added to CI.

The main high-risk issue was shared PostgreSQL superuser credentials. An approved Alembic migration and Compose credential switch now create separate non-superuser API and worker roles. The API role has DML without ownership or `BYPASSRLS`; the worker has column-level grants for its scheduled report and KPI tasks. The migration has not yet run against the local database or CI, and the running service on port 3000 has not been rebuilt. Treat this as remediated in source but unverified operationally until migration and role tests pass.

This is a source review and local verification, not a certification. This environment has no Python or Docker CLI, so backend tests, database-role checks, migration execution, container rebuild, and runtime verification of the new API/Caddy configuration could not be performed. The live browser suite did pass against the existing local site on port 3000.

## OWASP coverage map

The review checked OWASP Top 10 (2021) and OWASP API Security Top 10 (2023) categories across the source and deployment files:

- **Access control (A01; API1 BOLA, API5 BFLA):** route-level account dependencies, workspace roles, object ownership filters, and the RLS gap in SEC-01.
- **Authentication and cryptography (A02, A07; API2):** Argon2 password hashing, random server-managed session tokens, `HttpOnly`/`SameSite=Lax` cookies, recovery expiry/revocation, shared throttles, and outbound SMTP TLS. Runtime verification of the Redis-backed limits is pending under SEC-02.
- **Injection and unsafe design (A03, A04; API3):** schema-validated request bodies, parameterized SQLAlchemy queries, restricted external SQL targets, read-only DuckDB query validation, and bounded SQL output. No confirmed SQL injection was found in the reviewed paths.
- **Misconfiguration, logging, and inventory (A05, A09; API8, API9):** production docs controls, Caddy headers, Uvicorn path logging, environment files, proxy routing, and deployment manifests. Runtime header/configuration verification remains outstanding.
- **Dependencies and supply chain (A06, A08; API10):** npm lockfile, Python requirement ranges, CI dependencies, and advisory checks. Current advisory data and deployed image contents were unavailable here (SEC-07).
- **Resource abuse and business flows (A04; API4, API6):** upload limits, process concurrency, report scheduling, and email delivery. Shared request quotas and daily email budgets are implemented in source; runtime verification is pending under SEC-02 and SEC-03.
- **SSRF (A10; API7):** external SQL destinations require explicit configured target allowlists and verified TLS by default. Operators control the target allowlist; no unrestricted user-provided URL fetch path was identified in the reviewed routes.

This category review does not imply that every attack path was dynamically exercised; the limitations below are material.

## Phase 1 — Audit findings

### High

#### SEC-01 — Runtime services connected as the PostgreSQL bootstrap superuser — Source fix complete; rollout unverified

`POSTGRES_USER` initializes a PostgreSQL superuser, and Compose supplies that same credential to the API and worker. PostgreSQL superusers bypass row-level security, including `FORCE ROW LEVEL SECURITY`. The application has ownership checks and RLS policies, but the RLS policies do not provide an independent boundary with these credentials.

Evidence: [Compose database user](../compose.yaml#L13), [API connection](../compose.yaml#L55), [worker connection](../compose.yaml#L86), [dashboard RLS](../apps/api/alembic/versions/0013_dashboard_rls.py#L38), [analyst RLS](../apps/api/alembic/versions/0014_analyst_tools.py#L78).

Remediation: [migration 0015](../apps/api/alembic/versions/0015_runtime_roles.py#L1) creates separate roles and only grants worker access needed for report and KPI processing. [Compose](../compose.yaml#L47) keeps the bootstrap user for migrations and uses the restricted roles for the API and worker. Local and production environment templates now require independent runtime passwords. The worker concurrency is capped to fit its role connection limit. Compose checks worker database connectivity, and CI contains SQL assertions for role attributes, grants, and forced RLS; those checks still need execution.

### Medium

#### SEC-02 — Anonymous and expensive endpoints lack distributed client quotas — Source remediation complete; runtime verification pending

Uploads, AI/analysis endpoints, analyst queries, authentication/recovery, and report schedule creation now use shared Redis fixed-window counters. Keys hash caller identities; Caddy overwrites the client-IP header at the trusted edge. Configured Redis failures deny requests rather than silently switching to per-process counters. Development environments without Redis retain a process-local fallback.

Evidence: [shared throttles and email budget](../apps/api/app/abuse_controls.py), [route quotas](../apps/api/app/routes/imports.py), [trusted proxy header](../infrastructure/caddy/Caddyfile.production). Production Redis behavior and forwarded client identity still need runtime verification.

#### SEC-03 — External recipients can still be used for unwanted scheduled mail — Source remediation complete; runtime verification pending

Scheduled report creation now has per-IP and per-account quotas. Duplicate recipient addresses are collapsed, and the worker atomically reserves both account and global daily recipient budgets in Redis immediately before send. Defaults are 25 recipient deliveries per account and 500 globally per UTC day; configured Redis failure prevents delivery. This bounds abuse but does not verify recipient ownership.

Evidence: [schedule request and limits](../apps/api/app/routes/reports.py), [atomic email budget](../apps/api/app/abuse_controls.py), [Compose Redis configuration](../compose.yaml).

#### SEC-04 — Dataset drafts persist in JavaScript-readable storage — Mitigated; same-origin exposure remains

Active guest and account drafts remain in tab-scoped sessionStorage to preserve unsaved dashboard workflows, but all drafts now expire after 24 hours of inactivity. Legacy records without expiry receive a one-time 24-hour expiry. No new full dataset copies are written to localStorage; legacy saved drafts are retired after a bounded 24-hour window. A same-origin script compromise can still read active drafts, and this does not make storage confidential.

Evidence: [draft expiry and storage](../apps/web/src/lib/dashboards.ts). Users should avoid loading highly sensitive data into a browser they do not control.

### Low / defense in depth

#### SEC-05 — Share capabilities remain in the browser URL — New links remediated; legacy links remain compatible

New share links put the capability token in the URL fragment, which browsers do not send in HTTP requests or referrers. The share page reads and removes the fragment from browser history, then sends the token in a JSON request body. Legacy `/shared/{token}` links remain supported for compatibility and can still appear in browser history. The API container disables Uvicorn access logs and the gateway sends `Referrer-Policy: no-referrer`.

Evidence: [fragment share links and body API](../apps/api/app/routes/dashboards.py), [share page fragment handling](../apps/web/src/app/shared/page.tsx), [API startup](../infrastructure/docker/api.Dockerfile#L14). Reissue any old path-based links where URL history is a concern.

#### SEC-06 — Production CSP only blocks framing

The gateway now sets `nosniff`, `X-Frame-Options`, `Referrer-Policy`, a restrictive `Permissions-Policy`, and a CSP `frame-ancestors` directive. It does not yet define a complete script/style/source CSP. A stricter CSP needs browser validation against charts, maps, and export flows before enforcement.

Evidence: [production Caddy headers](../infrastructure/caddy/Caddyfile.production#L3).

#### SEC-07 — Dependency advisory coverage is not yet confirmed

The npm lockfile is present. `npm audit` could not reach the npm advisory endpoint from this environment; the offline audit returned zero findings but cannot establish current advisory status. Python requirements use version ranges and there is no Python lockfile. CI now runs `npm audit --audit-level=high` and `pip-audit` against the declared Python requirements, but this workflow change has not been run on GitHub. Deployed image/package versions and container scans were unavailable.

Evidence: [CI dependency scans](../.github/workflows/ci.yml#L18), [Python audit step](../.github/workflows/ci.yml#L63), [Python requirements](../apps/api/requirements.txt).

## Phase 2 — Remediation completed in source

- Centralized email delivery through [mailer.py](../apps/api/app/mailer.py#L10). STARTTLS uses the system certificate trust store and hostname verification; authenticated and HTTPS production delivery rejects plaintext. Recovery, KPI alert, and scheduled report mail use the shared policy.
- Added [migration 0015](../apps/api/alembic/versions/0015_runtime_roles.py#L1) for separate non-superuser API/worker roles, strict worker table/column grants, schema restrictions, connection limits, and API default privileges for future tables. Compose uses the admin credential only for migration and health checks; API/worker use distinct generated passwords. The ignored local `.env` received independent generated runtime passwords without exposing them.
- Added a worker database-connectivity health check and CI SQL assertions that reject superuser/BYPASSRLS roles, API object ownership, worker password-hash/session access, missing API privileges, and unenforced dashboard RLS.
- Disabled `/api/docs` and `/api/openapi.json` by default and explicitly disabled them in the production Compose override. Local Compose retains docs for development.
- Added gateway `nosniff`, anti-framing, no-referrer, permissions, and frame-ancestor headers.
- Disabled Uvicorn access logging to prevent capability-bearing share paths from entering its standard request logs.
- Limited analyst SQL responses to 1 MiB and two concurrent queries per API process.
- Limited each account to five active report schedules.
- Added Redis-backed per-IP and per-account quotas for authentication, imports, AI/analysis, analyst queries, and report schedule creation. Added atomic per-account and global daily recipient delivery budgets.
- Changed newly created share links to fragment tokens and body-based API access; the page removes the fragment from the visible history entry. Legacy path links remain supported.
- Bounded active browser draft retention to 24 hours of inactivity and stopped creating new full-dataset localStorage copies.
- Added focused tests for verified SMTP TLS, production plaintext rejection, SQL response size limits, and production OpenAPI disablement. Backend execution of these tests is pending because Python is unavailable here.
- Added npm and Python dependency advisory gates to CI.

## Phase 3 — Quality and security verification

- Frontend lint: passed using the installed ESLint directly from `apps/web`.
- Frontend typecheck: passed.
- Frontend unit tests: 25 passed across 9 test files.
- Production frontend build: passed; Next.js generated all application routes.
- Those results were from the audit baseline before the four findings were resolved. Re-running frontend checks after these edits was blocked because this checkout has no `node_modules`; `npm run lint`, `npm run typecheck`, and `npm test` exited without running their tools. No Python or Docker executable is available, so the new backend tests, migration, API, Redis, and Compose runtime behavior remain unverified.
- Browser tests at `http://localhost:3000`: 64 passed, 2 skipped. The two skips were the account recovery test in desktop and mobile because the Mailpit URL was not initially configured. Re-running those exact flows with Mailpit at `http://localhost:8025` produced 2 additional passes. Effective coverage across both runs: 66 passed.
- Browser test run without installed Playwright Chromium could not start; rerun using the already installed Chrome succeeded.
- Root npm wrapper commands exited without details in this PowerShell environment; direct underlying web tools ran successfully.
- Backend pytest, database integration tests, migration tests, Caddy validation, API rebuild, and API/Caddy runtime header checks: not run because Python and Docker CLIs are unavailable.
- npm advisory endpoint: unavailable; offline npm audit showed zero cached findings, which is not a current vulnerability result.

## Phase 4 — Repository and Git review

- Branch: `main`, aligned with `origin/main` before these edits. No branch was created or removed; no commit history was rewritten.
- `.env` is ignored; `.env.example` is the tracked environment template. A high-confidence token/private-key pattern scan found no matches in tracked working-tree files. No secret values were printed or inspected. No dedicated secret scanner was installed, and Git history was not scanned for previously committed credentials.
- The README already documents the product, architecture, technology, setup, configuration, and deployment. It now describes the advisory checks and flags the outstanding database-role requirement.
- No generated or temporary tracked files were identified for safe removal. Existing in-progress UI/E2E edits were retained.

## Phase 5 — Final status and remaining actions

This repository is **not yet cleared for public production use** until SEC-01's migration and the new API/Caddy configuration are deployed and verified. Before release:

1. Run the PostgreSQL role migration; verify role attributes, grants, RLS, two-account isolation, scheduled reports, and KPI task behavior with the restricted API and worker roles.
2. Run backend tests for Redis quotas and email budget exhaustion, exercise fragment share links end to end, and verify the runtime-role migration; verify Redis outage behavior at deployment.
3. Run backend and database tests, the new focused security tests, dependency advisory scans, and container scans in an environment with Python, Docker, and network access.
4. Rebuild/restart the API and gateway, then verify production docs are disabled, response headers are present, TLS mail works, and no proxy logs retain share tokens.
5. Run a dedicated secret scan over both the current tree and repository history. Rotate any credential it identifies.

No exposed credential was confirmed in the tracked working tree, so this review does not recommend rotating a specific secret. If any real credential was ever committed or copied into an issue/log, rotate it independently of this result.
