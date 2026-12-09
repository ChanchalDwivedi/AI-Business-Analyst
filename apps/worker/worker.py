import os

from celery import Celery

app = Celery("ai_business_analyst", broker=os.environ["CELERY_BROKER_URL"])
app.conf.update(
    accept_content=["json"],
    task_serializer="json",
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "dispatch-due-report-schedules": {
            "task": "worker.dispatch_due_reports",
            "schedule": 60.0,
        }
    },
)


@app.task(name="worker.dispatch_due_reports")
def dispatch_due_reports():
    from datetime import UTC, datetime
    from sqlalchemy import select
    from app.db.reports import report_schedules
    from app.db.session import get_engine

    now = datetime.now(UTC)
    with get_engine().connect() as connection:
        ids = connection.execute(select(report_schedules.c.id).where(
            report_schedules.c.enabled.is_(True), report_schedules.c.next_run_at <= now
        ).order_by(report_schedules.c.next_run_at).limit(20)).scalars().all()
    for schedule_id in ids:
        deliver_report.delay(str(schedule_id))


@app.task(name="worker.deliver_report")
def deliver_report(schedule_id: str):
    from uuid import UUID
    from app.routes.reports import deliver_scheduled

    deliver_scheduled(UUID(schedule_id))
