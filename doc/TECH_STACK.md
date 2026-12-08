# Project Technology Stack

## 1. Architecture

- Modular monolith.
- Monorepo.
- Frontend and backend are separate applications.
- All services must run locally using Docker Compose.
- No mandatory paid cloud service or paid API.
- Keep deployment portable across Linux servers and local machines.

## 2. Frontend

- Next.js (App Router)
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Zustand
- TanStack Query
- React Hook Form
- Zod

## 3. Visualization and dashboard editor

- Apache ECharts
- React Grid Layout
- MapLibre GL JS
- All chart configurations must be stored as validated, serializable JSON.
- Do not store executable JavaScript in dashboard configurations.

## 4. Backend

- Python
- FastAPI
- Pydantic
- SQLAlchemy
- Alembic
- REST APIs
- Server-Sent Events for streaming and long-running progress.
- WebSockets only where bidirectional communication is necessary.

## 5. Database and storage

- PostgreSQL as the primary application database.
- Redis for caching, temporary coordination and background jobs.
- DuckDB for analytical querying.
- Local persistent file storage behind a storage abstraction.
- Support an S3-compatible storage adapter later without changing business logic.

## 6. Data engineering

- Polars as the preferred DataFrame engine.
- Pandas for compatibility where needed.
- PyArrow for columnar data.
- OpenPyXL for Excel.
- PyMuPDF and pdfplumber for PDF extraction.
- Tesseract OCR for scanned documents.
- SQLAlchemy connectors for supported SQL databases.
- Great Expectations or equivalent validation rules for data-quality checks.

## 7. AI and analytics

- Ollama for local model inference.
- LangGraph for multi-step AI workflows.
- Pydantic schemas for structured AI responses.
- AI provider interface must be replaceable.
- Local models are the default.
- No paid AI API may be required for core functionality.
- AI must not invent metrics or analytical findings.
- All numerical results must come from executable, validated calculations or database queries.

## 8. Authentication and security

- Server-managed sessions.
- Secure, HTTP-only, SameSite cookies.
- Argon2 password hashing.
- Role-based access control.
- PostgreSQL row-level security where appropriate.
- Encrypt external database credentials.
- Validate uploads, queries and AI tool inputs.
- Never expose database credentials or secrets to the browser.

## 9. Background processing

- Celery workers.
- Redis as task broker.
- Celery Beat for scheduled tasks.
- Long-running imports, analysis, exports and reports must not block normal API requests.

## 10. Testing

- Pytest for backend and data processing.
- Vitest for frontend unit tests.
- Playwright for browser end-to-end tests.
- Test migrations and database constraints.
- Include security, permission and guest-session tests.

## 11. Deployment

- Docker
- Docker Compose
- Caddy reverse proxy
- Let's Encrypt TLS certificates
- GitHub Actions for CI
- Persistent volumes for PostgreSQL and uploaded files.
- Document backup and restore procedures.

## 12. Repository structure

- `apps/web` — Next.js frontend
- `apps/api` — FastAPI backend
- `apps/worker` — background workers
- `packages/shared` — shared schemas and API types
- `infrastructure` — Docker, Caddy and deployment configuration
- `docs` — architecture, stack and feature specifications
- `tests` — integration and end-to-end support

## 13. Non-negotiable engineering rules

- Follow this stack unless a documented technical reason requires a change approved by the Main Agent.
- Do not introduce paid services as mandatory dependencies.
- Do not hard-code an AI provider or model name throughout business logic.
- Do not use mock data as a substitute for working features.
- Do not leave placeholder APIs or non-functional controls.
- Use migrations for all database schema changes.
- Use typed API contracts and validate input and output.
- Keep secrets in environment variables, never in source control.
- Every feature must include tests and documentation.
