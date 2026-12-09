# Security review

Reviewed 9 December 2026. Scope includes the Next.js frontend, FastAPI endpoints, PostgreSQL schema and roles, worker, dependency manifests, and checked-in production gateway configuration.

## Executive summary

The Compose deployment gives the API and worker PostgreSQL superuser credentials. This bypasses the row-level security policies the application defines for dashboards, share metadata, and analyst tools. Use restricted runtime roles and verify tenant isolation with those roles before relying on the database as a second authorization boundary.

The code implements owner checks, hashed sessions, Argon2 password storage, write-request checks, bounded uploads, and an allowlist for external database connections. This review identified configuration and abuse-resistance gaps. It did not verify the public deployment or demonstrate unauthorized access.

## High priority

### 01. Runtime PostgreSQL roles bypass row-level security

The database image initializes the account specified by `POSTGRES_USER` as a superuser. Compose gives that same identity to Alembic, the API, and Celery. The production override inherits these connections. PostgreSQL superusers bypass row-level checks even on tables marked `FORCE ROW LEVEL SECURITY`. Application-level ownership checks still apply. This configuration removes an independent containment boundary and gives compromised runtime credentials cluster-wide privileges.

Use a dedicated migration role and separate least-privilege credentials for the API and worker. Ensure runtime roles lack `SUPERUSER`, `BYPASSRLS`, ownership of protected tables, and membership in roles with those privileges. Exercise two-account isolation, share permissions, schedule processing, and connection-pool reuse with the actual API and worker roles in CI. Review datasets, workspace records, external connections, and reports for additional RLS coverage as those currently rely on application-scoped queries.

Evidence in [Compose](../compose.yaml#L1-L19), [API connection](../compose.yaml#L51-L56), [worker connection](../compose.yaml#L80-L87), [production overrides](../compose.production.yaml#L1-L21), [dashboard policies](../apps/api/alembic/versions/0013_dashboard_rls.py#L29-L55), and [analyst policies](../apps/api/alembic/versions/0014_analyst_tools.py#L78-L99). [Official Postgres image](https://hub.docker.com/_/postgres) · [PostgreSQL row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)

### 02. Scheduled report and alert SMTP lacks verified TLS

The report and KPI delivery paths call `starttls()` without explicitly supplying a certificate-verifying context. Both paths can also attempt authentication when STARTTLS is disabled. Production credentials and report contents depend on correct configuration and server identity verification.

Reuse the existing password-recovery SMTP policy for both paths. Require verified TLS for authenticated SMTP and limit plaintext to the local development mail sink.

Evidence in [scheduled delivery](../apps/api/app/routes/reports.py#L282-L294), [KPI alerts](../apps/api/app/routes/analyst.py#L588-L603), and [recovery SMTP](../apps/api/app/account_recovery.py#L65-L102).

## Medium priority

### 03. Shared dashboard credentials can enter access logs

The share credential appears in the browser URL and the API request path. The API image starts Uvicorn with its default access logging. Where those logs retain request paths, they can contain the live credential even though PostgreSQL stores a hash. Exposure depends on log access, share restrictions, revocation, and expiry.

Redact capability-bearing paths at the application, proxy, and telemetry layers. Set a no-referrer policy for share pages and inventory any logging pipeline before assessing existing links.

Evidence in [share page](../apps/web/src/app/shared/%5Btoken%5D/page.tsx#L1-L8), [share client](../apps/web/src/components/shared-dashboard.tsx#L17-L49), [share routes](../apps/api/app/routes/dashboards.py#L113-L154), and [API startup](../infrastructure/docker/api.Dockerfile#L13-L14).

### 04. Anonymous upload and AI workloads lack per-client quotas

The checked-in gateway has no rate-limit policy for these routes. Imports and AI use process-level concurrency controls, which protect worker capacity but allow one client to compete for the shared slots. The browser write header provides a CSRF defense and does not identify a trusted client.

Add bounded per-client request budgets at the gateway and per-account budgets for expensive authenticated workloads. Verify that overload fails promptly and leaves capacity for other users.

Evidence in [file imports](../apps/api/app/routes/imports.py#L17-L64), [dashboard AI](../apps/api/app/routes/dashboard_ai.py#L12-L33), and [production gateway](../infrastructure/caddy/Caddyfile.production#L1-L4).

### 05. Query output lacks a byte budget

The authenticated analyst SQL endpoint runs DuckDB in the API process. It bounds time, columns, and rows, but the serialized result has no explicit byte budget. Large values and concurrent requests can strain API process memory.

Bound per-value and total result bytes and add a dedicated query concurrency budget. Isolate these workloads from the API process where practical.

Evidence in [DuckDB execution and result materialization](../apps/api/app/routes/analyst.py#L114-L190) and [query endpoint](../apps/api/app/routes/analyst.py#L228-L244).

### 06. Recurring report delivery lacks account-level quotas

The scheduler limits recipients per schedule. The creation path shows no account-level schedule or send budget, and recipients can be outside the workspace. A self-registered user could misuse this feature for unwanted outbound email or consume the deployment's provider quota.

Enforce active-schedule limits, daily delivery budgets, and a recipient policy appropriate for how the app is deployed.

Evidence in [self-service registration](../apps/api/app/routes/account.py#L151-L168), [schedule request](../apps/api/app/routes/reports.py#L69-L74), and [schedule creation](../apps/api/app/routes/reports.py#L213-L228).

### 07. Redis is listening on all interfaces on the development host

The process named `redis-server` was listening on TCP 6379 on IPv4 and IPv6 wildcard addresses. The repository's Compose file does not publish Redis. This is an observation about the development host, and external reachability, effective firewall rules, and authentication settings were not verified.

Confirm the intended clients and restrict the listener or inbound access to them. Verify the deployed Redis service is only reachable from the application network.

## Defense in depth

### 08. Gateway omits browser security headers and forwards public API documentation

The checked-in Next.js and Caddy configuration does not set a general CSP, frame-embedding restriction, MIME sniffing restriction, or referrer policy. FastAPI serves docs and the OpenAPI schema through the same proxy. The server's dashboard HTML export does apply a restrictive CSP and MIME-sniffing protection.

Protect or disable API docs in production. Verify headers on the deployment and add browser protection at the gateway. Stage CSP in report-only mode and test charts, exports, and map rendering before enforcement.

Evidence in [production gateway](../infrastructure/caddy/Caddyfile.production#L1-L4), [API rewrite](../apps/web/next.config.ts#L7-L16), [FastAPI configuration](../apps/api/app/main.py#L25-L37), and [dashboard export](../apps/api/app/routes/dashboards.py#L342-L351).

### 09. Browser draft storage includes dataset contents

The offline and guest workflows retain full dashboard draft data in JavaScript-readable browser storage. Storage reading validates the saved representation, and guest drafts expire. This design adds privacy risk for sensitive datasets when a browser profile is shared or same-origin JavaScript is compromised.

Document local persistence where data is loaded. Evaluate retaining only identifiers for account-owned datasets and preserving full browser drafts where required by the guest workflow.

Evidence in [draft loading and legacy migration](../apps/web/src/lib/dashboards.ts#L66-L83) and [draft persistence](../apps/web/src/lib/dashboards.ts#L130-L147).

### 10. Dependency advisory coverage remains incomplete

The repository pins frontend dependencies in the npm lockfile. CI installs, builds, and tests them, and the reviewed workflow contains no automated advisory gate. Python package ranges and container tags can resolve to different builds. The npm advisory endpoint did not respond from this environment, and the installed Python packages and deployed container image digests were unavailable.

Run dependency and container advisory checks in CI against the versions that ship. Review the output against the deployed versions and keep an update policy.

Evidence in [CI](../.github/workflows/ci.yml#L15-L23), [Python requirements](../apps/api/requirements.txt), and [Compose images](../compose.yaml#L9-L42). [Next.js advisories](https://github.com/vercel/next.js/security/advisories)

## Verification limits

The review compared the application source, the current working tree, and checked-in deployment settings. The local frontend ran with browser fixtures for backend-dependent UI paths. The live API and RLS policies under restricted runtime roles were unavailable for verification. Public gateway headers, network reachability, mail-server configuration, log retention, deployed dependency versions, and PostgreSQL grants remain deployment checks.
