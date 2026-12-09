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
        },
        "dispatch-due-kpi-alerts": {
            "task": "worker.dispatch_due_kpi_alerts",
            "schedule": 60.0,
        },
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


@app.task(name="worker.dispatch_due_kpi_alerts")
def dispatch_due_kpi_alerts():
    from datetime import UTC, datetime, timedelta
    from sqlalchemy import or_, select
    from app.db.accounts import accounts, set_dashboard_access_context
    from app.db.analyst import kpi_alert_events, kpi_alerts
    from app.db.session import get_engine

    now = datetime.now(UTC)
    latest = select(kpi_alert_events.c.evaluated_at).where(
        kpi_alert_events.c.alert_id == kpi_alerts.c.id,
    ).order_by(kpi_alert_events.c.evaluated_at.desc()).limit(1).scalar_subquery()
    due = or_(
        latest.is_(None),
        (kpi_alerts.c.frequency == "hourly") & (latest <= now - timedelta(hours=1)),
        (kpi_alerts.c.frequency == "daily") & (latest <= now - timedelta(days=1)),
        (kpi_alerts.c.frequency == "weekly") & (latest <= now - timedelta(days=7)),
    )
    queued = 0
    with get_engine().connect() as connection:
        account_ids = connection.execute(select(accounts.c.id).order_by(accounts.c.id)).scalars().all()
        for account_id in account_ids:
            remaining = 500 - queued
            if remaining <= 0: break
            set_dashboard_access_context(connection, account_id=account_id)
            alert_ids = connection.execute(select(kpi_alerts.c.id).where(
                kpi_alerts.c.account_id == account_id,
                kpi_alerts.c.enabled.is_(True), due,
            ).order_by(kpi_alerts.c.created_at).limit(remaining)).scalars().all()
            for alert_id in alert_ids:
                evaluate_kpi_alert.delay(str(account_id), str(alert_id))
                queued += 1
    return {"queued": queued}


@app.task(name="worker.evaluate_kpi_alert")
def evaluate_kpi_alert(account_id: str, alert_id: str):
    from uuid import UUID
    from app.routes.analyst import _evaluate_alert

    return _evaluate_alert(UUID(account_id), UUID(alert_id), force=False)
