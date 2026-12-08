# AI Business Analyst

AI Business Analyst is a planned web application that turns uploaded files and connected databases into interactive business intelligence dashboards. Users will be able to explore their data, ask questions in natural language, and review proposed charts before applying changes.

## Project status

The repository currently contains project rules and Codex agent profiles. Application code and local run commands will be added when implementation begins.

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
