# Application architecture

The [technology stack](../doc/TECH_STACK.md) governs implementation. The first batch establishes a modular FastAPI service, a separately built Next.js frontend, and a Celery worker on the same local network.

| Path | Responsibility |
| --- | --- |
| `apps/web` | Next.js routes, application shell, appearance preference, and browser API client |
| `apps/api/app` | FastAPI application, API modules, Pydantic response schemas, and database connectivity |
| `apps/api/alembic` | Ordered PostgreSQL schema migrations |
| `apps/worker` | Celery application and Redis broker configuration |
| `packages/shared` | Browser-side TypeScript types and Zod schemas for API contracts |
| `infrastructure` | Docker build files and the Caddy gateway configuration |
| `tests` | Browser and PostgreSQL integration tests |

## Request flow

The browser connects to Caddy over the local loopback interface. Caddy forwards requests to Next.js, which forwards `/api/*` on the same origin to FastAPI. The API connects to PostgreSQL and the worker uses Redis. Only Caddy publishes a host port in Compose.

Compose waits for PostgreSQL before running `alembic upgrade head`. The first migration establishes the revision history. Add application tables through further migrations when their ownership and access requirements are defined.

## API contract

| Route | Response |
| --- | --- |
| `GET /api/v1/health/live` | HTTP 200 with `{"status":"ok"}` when the API can serve requests |
| `GET /api/v1/health/ready` | HTTP 200 with `{"status":"ok"}` when the database responds, or HTTP 503 with a structured error |
| `GET /api/docs` | Interactive OpenAPI documentation |
| `GET /api/openapi.json` | Machine-readable API contract |

API errors use the envelope `{"error":{"code":"STRING","message":"STRING","request_id":"STRING"}}`. The API assigns an `X-Request-ID` to responses for correlation. The browser validates payloads before using them and handles timeouts, unreachable services, and unexpected responses.

The interactive Swagger page loads its viewer assets from a public CDN. The application and OpenAPI JSON are accessible locally.

## Batch handoff

- Frontend owns the four page shells, navigation, theme preference, and the browser API client. The page shells use empty states until the corresponding backend operations exist.
- Backend owns the versioned health routes, request IDs, and error format. It coordinates contract changes with Frontend and updates the shared package.
- Database owns connection settings and schema revisions. Tests that use PostgreSQL require a dedicated database supplied through `TEST_DATABASE_URL`.
- BA will add analytical data and AI workflows once ingestion and calculations are available.
- Security reviews settings, API boundaries, and regression coverage. Account permissions and guest-session tests follow when those features are implemented.
- The Main Agent reviews cross-module changes and integration checks before approving a batch. See the [shared handoff rules](Rules/Shared.md).

## Back up and restore PostgreSQL

With the local stack running, create a PostgreSQL dump and copy it out of the container.

```sh
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/analyst.dump'
docker compose cp postgres:/tmp/analyst.dump ./analyst.dump
```

Keep the dump outside version control. To verify restoration, copy it into an isolated PostgreSQL instance, create an empty database there, and restore with `pg_restore --exit-on-error --no-owner --dbname <restore_database> analyst.dump`. Check the Alembic revision and confirm the expected data before using the restored database.
