# AI Business Analyst

AI Business Analyst is a planned web application that turns uploaded files and connected databases into interactive business intelligence dashboards. Users will be able to explore their data, ask questions in natural language, and review proposed charts before applying changes.

## Run locally

Install Docker with the Compose plugin. Copy [`.env.example`](.env.example) to `.env`, then set `POSTGRES_PASSWORD` to a strong URL-safe value, such as a randomly generated hexadecimal string.

```sh
docker compose up --build
```

Open [the workspace](http://localhost:3000/workspace). The gateway uses `APP_PORT` from `.env` if you change the default. [API documentation](http://localhost:3000/api/docs) is available on the same origin. Compose applies migrations before starting the API and retains PostgreSQL data in a named volume.

### Analytical reports

Open [Reports](http://localhost:3000/reports) to preview and save executive, performance, KPI, trend, anomaly, forecast, or custom reports. Reports require a signed-in account. Provide calculated findings as evidence; optional AI commentary must cite those evidence IDs. Saved reports can be downloaded as PDF or standalone HTML, and appear in account-owned report history.

Schedules deliver the evidence-backed report by email through SMTP. Docker Compose defaults to the local Mailpit inbox at [http://localhost:8025](http://localhost:8025). For real delivery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_STARTTLS`, `SMTP_USERNAME`, and `SMTP_PASSWORD` in `.env`; configure a complete username/password pair when authentication is required. The worker runs Celery Beat to check schedules each minute. Daily, weekly, and monthly recurrence are supported.

## Project status

The [dashboard theme workflow](docs/Dashboard-Themes.md) supports CSV dashboards and eight visual presets. Guests can edit their temporary dashboards, use the local chart assistant, and download PNG images. Sign in to transfer the dashboard to your account or download PDF or HTML snapshots. [Guest dashboards and local AI setup](docs/Guest-Dashboards.md)

The [accounts and workspaces guide](docs/Accounts-and-Workspaces.md) covers profile settings, password recovery, shared dashboards, and Admin, Editor, and Viewer access.

[File imports](docs/File-Imports.md) support CSV, TSV, Excel and PDF, with per-file previews and private account dataset storage.

[External SQL imports](docs/External-SQL.md) support PostgreSQL and MySQL 8, selected table and view imports, and manual snapshot refresh.

[Data quality and cleaning](docs/Data-Quality.md) supports quality checks, approval-based rules, and saved dataset recovery.

[Dataset integration](docs/Dataset-Integration.md) combines files and saved SQL imports with joins, unions, and refreshable lineage.

[Dataset profiling](docs/Dataset-Profiling.md) infers field meanings and roles, supports corrections, and offers optional local AI explanations.

[Dashboard metrics](docs/Dashboard-Metrics.md) supports KPI suggestions, calculated columns, formulas, and period comparisons.

[Analyst tools](docs/Analyst-Tools.md) provides account-scoped read-only SQL over saved datasets, query history, KPI targets and scheduled alerts, local AI assistance for formulas and queries, and English/Hindi controls for the main workflows.

[Advanced analytics](docs/Advanced-Analytics.md) covers trends, anomalies, forecasts, evidence-based insights, and report history.

[Automatic dashboards](docs/Automatic-Dashboards.md) covers plan previews, grouped chart pages, maps, and local AI theme selection.

[Dashboard interactions](docs/Dashboard-Interactions.md) covers filters, sorting, chart selections, and record exploration.

[Dashboard layout editor](docs/Dashboard-Editor.md) covers chart placement, sizing, page editing and layout history.

[Dashboard chatbot](docs/Dashboard-Chat.md) supports natural-language editing with review and confirmation.

[Business analyst assistant](docs/Business-Assistant.md) answers questions with evidence and optional voice interaction.

The workspace, data upload, dashboard library, and settings pages share a responsive [light and dark design system](docs/Design-System.md). Guests start with their device theme and can save a different choice in the browser. Additional data sources and AI-assisted dashboard generation are planned.

## Development checks

Use Node.js 22.12 or later and Python 3.12 for host-side development. After installing dependencies, `npm run dev` starts the frontend in development mode. It proxies `/api` to `http://127.0.0.1:8000` by default. Set `API_INTERNAL_URL` before starting Next.js to target a different API.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Run the backend tests with `python -m pip install -r apps/api/requirements-dev.txt`, then run `python -m pytest` from `apps/api`. Set `TEST_DATABASE_URL` to a dedicated PostgreSQL test database and run `python -m pytest tests/integration` from the repository root to exercise the migrations.

See the [application architecture](docs/Architecture.md) for module ownership, API contracts, integration checks, and database backups.

## Planned capabilities

- Import CSV, Excel, PDF, and supported database sources. Profile datasets and flag missing values, duplicate records, and inconsistent types.
- Generate dashboards with calculated KPIs, charts, tables, maps, filters, and drill-downs. Edit layouts with drag and drop and choose from eight themes with light and dark modes.
- Ask the AI assistant for chart suggestions, explanations, trends, and forecasts. Ground metrics and conclusions in calculations on the source data.
- Generate dashboards and download images as a guest. Sign in to save dashboards to an account or export them as PDF or HTML. Transfer temporary guest dashboards to the account after sign-in.
- Schedule data refreshes for supported sources.

## Working in this repository

The [project technology stack](doc/TECH_STACK.md) defines the architecture, local development and deployment requirements, and engineering rules.

Start with [AGENTS.md](AGENTS.md) and the [shared rules](docs/Rules/Shared.md). The [Main Agent](docs/Rules/Main-Agent.md) owns architecture, coordinates contracts and dependencies, and approves integration. Each specialist reports changes, verification, and outstanding issues before handoff.

| Codex agent | Area of responsibility |
| --- | --- |
| [Frontend](docs/Rules/Frontend.md) | Website UI, dashboard interactions, responsiveness, and accessibility |
| [Backend](docs/Rules/Backend.md) | APIs, authentication, guest sessions, dashboard operations, and exports |
| [Database](docs/Rules/Database.md) | Schemas, migrations, ingestion, data quality, and storage |
| [BA](docs/Rules/BA.md) | Dataset analysis, metrics, chart recommendations, and AI-assisted dashboards |
| [Security](docs/Rules/Security.md) | Defensive security review, access controls, and quality assurance |

The reusable Codex profiles live in [`.codex/agents/`](.codex/agents/). Coordinate API, database, and component changes with the affected agents before implementing dependent features.

## Codex skills

These skills support development and review. They are optional tooling for contributors.

| Skill | Use |
| --- | --- |
| `frontend-app-builder` | Design and verify the website and dashboard UI |
| `security-best-practices` | Review supported application code for security issues |
| `security-threat-model` | Document trust boundaries, risks, and mitigations |
| [`data-quality-analysis`](https://github.com/SAS-Asset-Management/SASAMClaudeCodeSkills/tree/main/data-quality-analysis/1.0.0/skills/data-quality-analysis) | Profile datasets and assess their suitability for analysis |
| [`data-visualization`](https://github.com/openai/plugins/tree/main/plugins/build-web-data-visualization) | Choose, design, and verify charts and dashboards using the Build Web Data Visualization plugin |
| `openai-platform-api-key` | Guide secure OpenAI API credential setup when the integration is implemented |

Keep API keys, database credentials, and local environment files out of version control.
