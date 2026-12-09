# Analytical Reports

## Supported reports

The authenticated Reports workspace creates executive summaries, performance reports, KPI reports, trend reports, anomaly reports, forecast reports, and custom reports. A report can include a title, selected evidence sections, limitations, and optional AI commentary. Charts and tables are represented as calculation evidence in this release; report templates do not fabricate dashboard data or render independent visualizations.

All findings are built from validated evidence supplied by the existing analysis flows. AI commentary is optional, each statement must reference supplied evidence IDs, and unsupported references are rejected. Numerical calculations remain owned by the analytics engine.

## API and storage

- `POST /api/v1/reports/preview` renders an unsaved report preview.
- `POST /api/v1/reports` creates report history for the signed-in account.
- `GET /api/v1/reports` lists the account's recent report runs.
- `GET /api/v1/reports/{id}/export/pdf` and `/html` download a saved report.
- `POST /api/v1/reports/schedules` creates a recurring email schedule.
- `GET /api/v1/reports/schedules/list` shows next-run and delivery status.
- `DELETE /api/v1/reports/schedules/{id}` removes an owned schedule.

The `0010_analytical_reports` migration adds owner-scoped history and schedules. Workspace-scoped reports require workspace membership. Schedule creation and deletion require an authenticated account. Scheduled delivery status and sanitized failure class are stored for review.

## Delivery

The worker's Celery Beat process checks due reports once per minute and queues a bounded number of sends. The worker recomputes the report from its stored evidence snapshot and sends it through configurable SMTP. Local Compose uses Mailpit on port 8025. Delivery failures are recorded and retried on the next hourly attempt; successful schedules advance by one daily, weekly, or 30-day monthly interval.

SMTP configuration uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_STARTTLS`, `SMTP_USERNAME`, and `SMTP_PASSWORD`. Do not commit credentials. Configure both username and password or leave both empty.

PDF and HTML contain escaped, text-based sections and calculation evidence. The UI can also print its report preview to PDF and download a standalone HTML copy. The HTML and PDF export endpoints require the owning signed-in account.

## Current scope

Scheduled reports use the evidence snapshot captured at schedule creation, so they deliver a recurring report of that snapshot. Refreshing against newly imported or refreshed datasets requires a future dataset-reference execution contract. The current report format includes findings and evidence references; embedding generated charts and data tables remains pending until report requests can securely reference persisted dashboard or dataset artifacts.
