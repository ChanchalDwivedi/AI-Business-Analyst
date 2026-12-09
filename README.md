# AI Business Analyst

AI Business Analyst is a web application for turning business datasets into interactive dashboards and evidence-backed analysis. Users can upload files or connect supported SQL sources, inspect data quality, build and share dashboards, calculate metrics, and create reports. The application includes account and workspace management, dashboard editing and export, analyst tools, and optional AI assistance.

## How it works

The repository is a monorepo with separate frontend, API, and background worker applications:

- `apps/web` is a Next.js and React application. It provides the browser interface, visualizations, dashboard editor, and API client.
- `apps/api` is a FastAPI service. It handles accounts, permissions, imports, datasets, dashboards, reports, and analysis endpoints.
- `apps/worker` runs background report and scheduled delivery tasks using Celery.
- PostgreSQL stores application data. Redis coordinates background work. Docker Compose starts these services with the web app, API, and Caddy gateway.
- Ollama is optional and can provide local AI assistance when enabled.

See [docs/Architecture.md](docs/Architecture.md) for service boundaries and request flow, and [doc/TECH_STACK.md](doc/TECH_STACK.md) for the technology choices.

## Run locally

Install Docker Engine/Desktop with the Compose plugin. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` to a strong URL-safe value. Then, from the repository root, run:

```sh
docker compose up --build
```

Open the app at [http://localhost:3000](http://localhost:3000). The API documentation is at [http://localhost:3000/api/docs](http://localhost:3000/api/docs). Compose starts PostgreSQL and Redis, applies database migrations, then starts the API, worker, frontend, and local gateway. PostgreSQL data persists in a Docker volume.

For frontend-only development, use Node.js 22.12 or later:

```sh
npm ci
npm run dev
```

The Next.js development server expects the API at `http://127.0.0.1:8000` by default. Set `API_INTERNAL_URL` if the API is hosted elsewhere.

## Features

- Import CSV, TSV, Excel, and PDF files; preview data and review quality issues.
- Import selected tables and views from PostgreSQL and MySQL databases.
- Profile, clean, join, and combine datasets.
- Create dashboards with charts, maps, filters, KPIs, calculated fields, and editable layouts.
- Save dashboards to an account, share them with workspace members, and export snapshots.
- Explore data with read-only analyst queries and evidence-backed AI assistance.
- Generate analytical reports, download them, and schedule email delivery.
- Use temporary guest dashboards without an account; sign in to save them.

Detailed guides are in [`docs/`](docs/), including [file imports](docs/File-Imports.md), [dashboard editing](docs/Dashboard-Editor.md), [analyst tools](docs/Analyst-Tools.md), and [analytical reports](docs/Analytical-Reports.md).

## Production deployment

The complete application requires services for the Python API, PostgreSQL, Redis, and the worker in addition to the frontend. Deploy it to a host that supports Docker Compose (for example, a Linux server or a container platform configured for all Compose services). Follow [deploy/README.md](deploy/README.md) for domain, HTTPS, SMTP, and production environment setup.

Cloudflare Pages drag-and-drop deployment is not a deployment for this full-stack application. It can host static frontend assets, but it does not run this repository's FastAPI service, PostgreSQL, Redis, or Celery worker. Deploying only the frontend there will leave API-backed features unavailable unless those backend services are separately deployed and configured.

## Development checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Backend tests use pytest. Install `apps/api/requirements-dev.txt`, then run `python -m pytest` from `apps/api`. PostgreSQL integration tests require a dedicated database configured through `TEST_DATABASE_URL`.

## Configuration and security

Start from `.env.example` for local configuration and `deploy/production.env.example` for production deployment. Keep real secrets in environment variables or a secret manager. Do not commit `.env` files, database credentials, or API keys.
