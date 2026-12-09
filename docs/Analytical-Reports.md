# Analytical Reports

## Supported reports

The authenticated Reports workspace creates executive summaries, performance reports, KPI reports, trend reports, anomaly reports, forecast reports, and custom reports. A report can include a title, selected evidence sections, limitations, and optional evidence-linked AI commentary. When a saved dataset is selected, the API calculates evidence, charts, and summary tables directly from the account-owned dataset. Report templates do not fabricate dashboard data or expose source rows.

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

The worker's Celery Beat process checks due reports once per minute and queues a bounded number of sends. For schedules that reference saved datasets, delivery reloads the latest account-owned dataset rows and recalculates evidence, charts, and summary tables before sending. A schedule without dataset references continues to use its supplied evidence. Creation-time AI commentary is omitted from refreshed scheduled reports because its interpretation may no longer match updated values. If a referenced dataset is deleted or unavailable, delivery fails safely and retries on the next hourly attempt. Local Compose uses Mailpit on port 8025. Other delivery failures are recorded and retried on the next hourly attempt; successful schedules advance by one daily, weekly, or 30-day monthly interval.

SMTP configuration uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_STARTTLS`, `SMTP_USERNAME`, and `SMTP_PASSWORD`. Do not commit credentials. Configure both username and password or leave both empty.

PDF and HTML exports include escaped report sections plus generated charts and aggregate tables when available. The UI preview renders accessible charts with their numeric values and summary tables; users can print the preview to PDF or download a standalone HTML copy. The HTML and PDF export endpoints require the owning signed-in account.

## Current scope

Dataset-backed schedules refresh against the latest saved dataset each time they run. Generated charts and aggregate tables are included in previews, saved report history, scheduled PDF attachments, and HTML/PDF exports. Reports based only on caller-supplied evidence remain static because they have no saved dataset reference to refresh from.
