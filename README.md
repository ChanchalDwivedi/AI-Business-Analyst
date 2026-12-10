# AI Business Analyst

**Turn business data into interactive dashboards and evidence backed analysis.**

AI Business Analyst is a web application for importing business data, reviewing its quality, exploring it with dashboards and analyst tools, and producing reports. Optional local AI assistance can help interpret analysis and suggest dashboard or query ideas while calculations remain grounded in dataset evidence.

## Table of Contents

- [Project overview](#project-overview)
- [Problem statement](#problem-statement)
- [Project objectives](#project-objectives)
- [Features](#features)
- [Technology stack](#technology-stack)
- [System requirements](#system-requirements)
- [Project structure](#project-structure)
- [Installation and setup](#installation-and-setup)
- [Running the application](#running-the-application)
- [Database design](#database-design)
- [Usage](#usage)
- [Future enhancements](#future-enhancements)
- [Current limitations](#current-limitations)
- [Contributors](#contributors)
- [License](#license)
- [Contact and repository](#contact-and-repository)

## Project overview

The project is a monorepo containing a Next.js browser application, a FastAPI service, a Celery background worker, PostgreSQL, and Redis. Docker Compose runs the local stack. Users can upload files or import selected data from supported external SQL databases, then profile, transform, visualize, and analyze those datasets.

The application brings data preparation, dashboard creation, collaborative dashboard access, and analytical reporting into one workflow. Its analysis flows are designed to tie numerical findings to executable calculations and source evidence.

## Problem statement

Business data is often spread across files and databases, while preparing it for useful analysis can require multiple tools and specialist knowledge. This project provides a single interface for bringing supported data into an analysis workflow, inspecting it, building dashboards, and sharing or reporting results.

## Project objectives

- Make supported file and database data sources available in one analysis workflow.
- Help users inspect data profiles and quality before drawing conclusions.
- Provide interactive dashboards, metrics, filters, and layout editing.
- Support account and workspace access controls for saved work.
- Generate reports and exports from calculated evidence.
- Offer optional local AI assistance without making a paid AI API a core requirement.

## Features

### Data import and preparation

- Import CSV, TSV, XLS, XLSX, and PDF files, with previews and worksheet selection where applicable.
- Connect to PostgreSQL and MySQL 8 sources to select tables or views for import.
- Review dataset profiles and data quality, and combine datasets using supported integration workflows.
- Save datasets to an account, retain version history, and refresh imported external SQL datasets.

### Dashboards and analysis

- Generate and edit dashboards with charts, maps, filters, KPI cards, calculated fields, and multiple pages.
- Adjust chart layouts, themes, titles, fields, and supported aggregations.
- Use analyst tools for read only DuckDB queries, query history, formula and SQL assistance, and KPI alerts.
- Explore trends, anomalies, forecasts, seasonality, group contributions, and correlations through advanced analytics.
- Export dashboard pages as PNG, PDF, or standalone HTML, subject to account requirements.

### Accounts, workspaces, and reporting

- Register and sign in, manage account appearance and profile, and recover passwords through configured email delivery.
- Create workspaces and share dashboards with Admin, Editor, and Viewer roles.
- Create revocable dashboard share links with visibility, invitation, expiry, and optional password controls.
- Build executive, performance, KPI, trend, anomaly, forecast, and custom analytical reports; export and schedule report delivery by email.
- Try temporary guest dashboards before signing in. Saving account datasets and dashboards requires an account.

### Optional AI assistance

When configured, local Ollama inference supports chart suggestions, business analysis commentary, and formula or SQL suggestions. Suggestions are validated within their workflows; calculations are performed by the application.

## Technology stack

The following technologies are present in project configuration and source files.

| Area | Technologies |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, Zustand, Zod, Apache ECharts |
| Backend API | Python 3.12, FastAPI, Pydantic, SQLAlchemy, Alembic, Uvicorn |
| Background jobs | Celery and Redis |
| Database | PostgreSQL 17; DuckDB for isolated analytical queries |
| Shared contracts | TypeScript and Zod in `packages/shared` |
| Data and file handling | OpenPyXL, xlrd, pdfplumber, Tesseract OCR, Papa Parse, PyMySQL, psycopg |
| Local AI | Ollama, optional via the Compose `ai` profile |
| Local infrastructure | Docker, Docker Compose, Caddy, Mailpit |
| Development and verification | npm workspaces, ESLint, TypeScript, Vitest, Playwright, pytest |

The full dependency lists are in [`apps/web/package.json`](apps/web/package.json), [`apps/api/requirements.txt`](apps/api/requirements.txt), and [`apps/worker/requirements.txt`](apps/worker/requirements.txt).

## System requirements

- Docker Engine or Docker Desktop with the Docker Compose plugin is the simplest way to run the full application.
- For frontend-only development, Node.js 22.12 or later and npm are required.
- The API and worker container images use Python 3.12. The API image includes Tesseract and English OCR data for PDF processing.
- Production deployment instructions target a Linux server with a public IPv4 address, a domain pointed to that server, and inbound TCP ports 80 and 443.
- Hardware requirements are not specified. Running the optional local Ollama model can require substantial disk and memory.

## Project structure

```text
.
├── apps/
│   ├── api/                 # FastAPI application, database models, Alembic migrations
│   ├── web/                 # Next.js frontend and browser tests
│   └── worker/              # Celery worker and scheduled jobs
├── deploy/                  # Production deployment guide and environment example
├── doc/                     # Technology stack
├── docs/                    # Architecture, feature guides, and project rules
├── infrastructure/
│   ├── caddy/               # Local and production gateway configuration
│   └── docker/              # API, web, and worker Dockerfiles
├── packages/shared/         # Shared TypeScript schemas and contracts
├── tests/
│   ├── e2e/                 # Playwright end-to-end tests
│   └── integration/         # PostgreSQL integration tests
├── compose.yaml             # Local multi-service stack
├── compose.production.yaml  # Production overrides
├── package.json             # Root npm workspace scripts
└── README.md
```

## Installation and setup

### Full application with Docker Compose

1. Install Docker Engine or Docker Desktop with Compose support, then clone the repository:

   ```sh
   git clone https://github.com/ChanchalDwivedi/ai-business-analyst.git
   cd ai-business-analyst
   ```

2. Create the local environment file:

   ```sh
   cp .env.example .env
   ```

3. Edit `.env`. Set three independent URL-safe passwords, each at least 40 characters:

   - `POSTGRES_PASSWORD` for database bootstrap and migrations
   - `POSTGRES_API_PASSWORD` for the API runtime role
   - `POSTGRES_WORKER_PASSWORD` for the worker runtime role

   Compose requires these values to be set. Keep `.env` private and do not commit it.

4. Start the services from the repository root:

   ```sh
   docker compose up --build
   ```

Compose starts PostgreSQL and Redis, applies Alembic migrations, and then starts the API, worker, web application, and Caddy gateway. PostgreSQL data is kept in a named Docker volume. Local password recovery messages are available through Mailpit.

### Frontend-only development

Install Node.js 22.12 or later, then from the repository root run:

```sh
npm ci
npm run dev
```

The frontend expects the API at `http://127.0.0.1:8000` by default. Set `API_INTERNAL_URL` if the API is running elsewhere. The API itself requires PostgreSQL and its Python dependencies; the full local service setup is described in the Docker Compose instructions above.

### Optional local AI

The AI service is optional. With the Compose stack running and `.env` configured, start the `ai` profile and download the model configured by the Compose file:

```sh
docker compose --profile ai up -d ollama
docker compose exec ollama ollama pull qwen2.5:1.5b
```

The default model is `qwen2.5:1.5b`; `OLLAMA_MODEL` and `OLLAMA_BASE_URL` can be configured in `.env`. Model inference needs additional disk and memory.

## Running the application

### Development

For the full application, run `docker compose up --build` at the repository root. Open:

- Web application: [http://localhost:3000](http://localhost:3000)
- API documentation: [http://localhost:3000/api/docs](http://localhost:3000/api/docs)
- Local Mailpit inbox: [http://localhost:8025](http://localhost:8025)

The published application port defaults to `3000` and can be changed with `APP_PORT`. The Mailpit port defaults to `8025` and can be changed with `MAILPIT_PORT`.

To stop the local stack, press `Ctrl+C`. To stop detached services, use `docker compose down`. This keeps the PostgreSQL volume; `docker compose down -v` removes volumes and their data.

Frontend development scripts are available at the repository root:

```sh
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

Backend tests use pytest from `apps/api` after installing `requirements-dev.txt`. PostgreSQL integration tests require a dedicated database supplied through `TEST_DATABASE_URL`.

### Production

Production deployment uses Docker Compose, a configured domain, HTTPS through Caddy, and a real SMTP service. Follow [`deploy/README.md`](deploy/README.md) and use [`deploy/production.env.example`](deploy/production.env.example) as the configuration reference. The documented production start command is:

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml up -d --build
```

## Database design

PostgreSQL is the persistent application database. Alembic migrations are in [`apps/api/alembic/versions`](apps/api/alembic/versions) and run automatically through the Compose `migrate` service. Redis is used for background jobs and coordination; it is not the primary application database. DuckDB runs read-only analyst queries against a selected saved dataset in an isolated in-memory connection.

Important PostgreSQL entities include:

| Entity | Purpose |
| --- | --- |
| `accounts`, `account_sessions`, `account_recovery_tokens` | Account credentials, server-managed sessions, and expiring recovery tokens |
| `workspaces`, `workspace_members` | Shared workspaces and account membership roles |
| `account_datasets`, `account_dataset_versions`, `account_dataset_lineages` | Saved dataset snapshots, version history, and transformation lineage |
| `account_dashboards`, `account_dashboard_versions`, `account_dashboard_shares` | Private dashboards, revisions, and share access configuration |
| `workspace_dashboards` | Dashboards saved in a workspace |
| `account_external_connections`, `account_dataset_sources` | Encrypted external SQL connection credentials and imported source selections |
| `analytical_reports`, `report_schedules` | Saved report runs and scheduled email delivery configuration |
| `account_query_history`, `account_sql_query_history` | Query history for saved datasets and external SQL workflows |
| `account_kpi_alerts`, `account_kpi_alert_events` | KPI alert rules and evaluation history |

The schema uses foreign keys to associate account-owned records with their owner and workspace or dashboard records with the relevant parent. Workspace membership is many-to-many between accounts and workspaces. Dashboard sharing and dataset versions are scoped to their owning dashboard or dataset. More detail is available in the model modules under [`apps/api/app/db`](apps/api/app/db).

```mermaid
erDiagram
    ACCOUNTS ||--o{ ACCOUNT_SESSIONS : has
    ACCOUNTS ||--o{ ACCOUNT_DATASETS : owns
    ACCOUNTS ||--o{ ACCOUNT_DASHBOARDS : owns
    ACCOUNTS ||--o{ WORKSPACE_MEMBERS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
    WORKSPACES ||--o{ WORKSPACE_DASHBOARDS : stores
    ACCOUNT_DATASETS ||--o{ ACCOUNT_DATASET_VERSIONS : versions
    ACCOUNT_DASHBOARDS ||--o{ ACCOUNT_DASHBOARD_VERSIONS : versions
    ACCOUNT_DASHBOARDS ||--o{ ACCOUNT_DASHBOARD_SHARES : shares
    ACCOUNTS ||--o{ ANALYTICAL_REPORTS : requests
    ACCOUNTS ||--o{ EXTERNAL_CONNECTIONS : configures
```

## Usage

1. Open the application and optionally create an account in **Settings**. Accounts are needed to save datasets and dashboards.
2. Go to **Data upload** to upload a supported file, or configure an allowed PostgreSQL or MySQL connection and select data to import.
3. Review the data preview, profile, and quality information. Choose a dataset to generate a dashboard.
4. Explore charts, filters, KPIs, themes, pages, and layout in the dashboard workspace. Save the dashboard to your account or a workspace.
5. Use **Analyst tools** and **Advanced analytics** to run supported queries and inspect calculated findings.
6. Create a report from the **Reports** workspace, or export a dashboard from its toolbar. Workspace dashboards and dashboard share links provide controlled collaboration options.

Detailed workflows are documented in the [`docs`](docs/) directory, including [file imports](docs/File-Imports.md), [external SQL](docs/External-SQL.md), [workspaces](docs/Accounts-and-Workspaces.md), [analyst tools](docs/Analyst-Tools.md), and [reports](docs/Analytical-Reports.md).

## Future enhancements

Potential directions for future work include expanding language coverage across detailed dashboard controls, adding further supported data sources, and improving deployment and backup options. These are suggestions for future development, not claims about committed project plans.

## Current limitations

- Dataset imports and saved datasets have explicit limits, including a maximum of 3,000 rows and 30 columns for normalized data; saved accounts are limited to 20 datasets.
- External SQL supports PostgreSQL and MySQL 8, and connections must be explicitly allowed by API configuration.
- PDF extraction supports up to 20 pages and uses English OCR for up to three scanned pages. Complex layouts and scan artifacts may need manual review.
- Detailed dashboard chart, layout, and analytics controls are not all translated; the docs specify which key surfaces support English and Hindi.
- Guest dashboards are temporary and do not provide account-backed dataset storage.
- The local Ollama model is optional and may require substantial disk and memory.
- Production configuration does not itself provide off-site backups or high availability for PostgreSQL.

## Contributors

- Chanchal Dwivedi

This name is present in the repository's Git commit history.

## License

No license has been specified in the repository. Check with the project owner before redistributing or using the project under assumed license terms.

## Contact and repository

- Repository: [github.com/ChanchalDwivedi/ai-business-analyst](https://github.com/ChanchalDwivedi/ai-business-analyst)
- Developer contact: Not specified in project documentation.
- Architecture: [docs/Architecture.md](docs/Architecture.md)
- Technology stack: [doc/TECH_STACK.md](doc/TECH_STACK.md)
- Production deployment: [deploy/README.md](deploy/README.md)
