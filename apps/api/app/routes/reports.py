import json
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from typing import Annotated, Literal
from uuid import UUID, uuid4
import os

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.engine import RowMapping

from app.db.accounts import accounts
from app.db.datasets import datasets
from app.db.reports import report_schedules, reports
from app.db.session import get_engine
from app.errors import ApiError
from app.mailer import send_email
from app.abuse_controls import reserve_scheduled_email_budget, EmailDeliveryBudgetExceeded, client_rate_limit, enforce_rate_limit
from app.reporting import ReportType, build_report, render_report
from app.report_evidence import build_dataset_artifacts
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write
from app.routes.workspaces import EDITORS, workspace_role

router = APIRouter(prefix="/reports", tags=["reports"])
MAX_ACTIVE_REPORT_SCHEDULES = 5


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Evidence(Contract):
    id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,80}$")]
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    detail: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1600)]


class Observation(Contract):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=450)]
    evidenceIds: list[str] = Field(min_length=1, max_length=5)


class Commentary(Contract):
    insights: list[Observation] = Field(default_factory=list, max_length=5)
    recommendations: list[Observation] = Field(default_factory=list, max_length=5)


class ReportRequest(Contract):
    type: ReportType
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)] | None = None
    workspaceId: UUID | None = None
    sourceDatasetIds: list[UUID] = Field(default_factory=list, max_length=5)
    evidence: list[Evidence] = Field(default_factory=list, max_length=24)
    limitations: list[Annotated[str, StringConstraints(min_length=1, max_length=500)]] = Field(default_factory=list, max_length=12)
    sectionIds: list[str] | None = Field(default=None, max_length=24)
    commentary: Commentary | None = None

    def validate_evidence(self) -> None:
        if len(set(self.sourceDatasetIds)) != len(self.sourceDatasetIds):
            raise ApiError(422, "invalid_sources", "Choose each saved dataset only once.")
        if not self.sourceDatasetIds and not self.evidence:
            raise ApiError(422, "evidence_required", "Choose a saved dataset or provide analytical evidence.")
        ids = {item.id for item in self.evidence}
        if len(ids) != len(self.evidence) or (not self.sourceDatasetIds and self.sectionIds is not None and set(self.sectionIds) - ids):
            raise ApiError(422, "invalid_evidence", "Report sections must refer to unique supplied evidence IDs.")
        if self.commentary and not self.sourceDatasetIds:
            for item in [*self.commentary.insights, *self.commentary.recommendations]:
                if set(item.evidenceIds) - ids:
                    raise ApiError(422, "invalid_evidence", "AI report text must reference supplied evidence.")


class ScheduleRequest(ReportRequest):
    recipients: list[Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]] = Field(min_length=1, max_length=10)
    frequency: Literal["daily", "weekly", "monthly"]

    @model_validator(mode="after")
    def recipients_are_unique(self):
        self.recipients = list(dict.fromkeys(email.strip().lower() for email in self.recipients))
        return self


def require_editor(connection, account_id: UUID, workspace_id: UUID | None) -> None:
    if workspace_id is not None:
        role = workspace_role(connection, workspace_id, account_id, allowed_roles=EDITORS)
        if role not in EDITORS:
            raise ApiError(404, "workspace_not_found", "Workspace not found.")


async def read_payload(request: Request, model):
    raw = await read_bounded_body(request, 96 * 1024, "application/json")
    try:
        value = model.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "The report request could not be validated.") from None
    value.validate_evidence()
    return value


async def read_report_request(request: Request) -> ReportRequest:
    return await read_payload(request, ReportRequest)


async def read_schedule_request(request: Request) -> ScheduleRequest:
    return await read_payload(request, ScheduleRequest)


def refresh_source_artifacts(connection, account_id: UUID, request_data: dict) -> dict:
    """Recalculate evidence and visuals from the owner's latest saved datasets."""
    raw_ids = request_data.get("sourceDatasetIds") or []
    if not raw_ids:
        return request_data
    if len(raw_ids) > 5 or len(set(raw_ids)) != len(raw_ids):
        raise ApiError(422, "invalid_sources", "The saved report dataset references are invalid.")
    try:
        source_ids = [UUID(str(value)) for value in raw_ids]
    except (TypeError, ValueError):
        raise ApiError(422, "invalid_sources", "The saved report dataset references are invalid.") from None
    records = connection.execute(select(
        datasets.c.id, datasets.c.name, datasets.c.column_names, datasets.c.rows, datasets.c.semantic,
    ).where(datasets.c.account_id == account_id, datasets.c.id.in_(source_ids))).mappings().all()
    by_id = {str(row["id"]): row for row in records}
    if len(by_id) != len(source_ids):
        raise ApiError(404, "report_source_unavailable", "A saved report dataset is no longer available.")
    sources = [{"id": str(dataset_id), "name": by_id[str(dataset_id)]["name"],
                "columns": by_id[str(dataset_id)]["column_names"], "rows": by_id[str(dataset_id)]["rows"],
                "semantic": by_id[str(dataset_id)]["semantic"]}
               for dataset_id in source_ids]
    evidence, charts, tables = build_dataset_artifacts(sources)
    if not evidence:
        raise ApiError(422, "report_source_empty", "The saved datasets do not contain reportable analytical evidence.")
    refreshed = dict(request_data)
    refreshed["sourceDatasetIds"] = [str(value) for value in source_ids]
    refreshed["evidence"] = evidence
    refreshed["charts"] = charts
    refreshed["tables"] = tables
    available = {item["id"] for item in evidence}
    if refreshed.get("sectionIds") is not None:
        selected = [item for item in refreshed["sectionIds"] if item in available]
        refreshed["sectionIds"] = selected
    commentary = refreshed.get("commentary")
    if commentary:
        for key in ("insights", "recommendations"):
            commentary[key] = [item for item in commentary.get(key, []) if set(item.get("evidenceIds", [])) <= available]
        if not commentary.get("insights") and not commentary.get("recommendations"):
            refreshed["commentary"] = None
    return refreshed


def serialized(row) -> dict:
    return {"id": str(row["id"]), "title": row["title"], "reportType": row["report_type"], "status": row["status"],
            "createdAt": row["created_at"].isoformat(), "completedAt": row["completed_at"].isoformat() if row["completed_at"] else None,
            "result": row["result"], "failure": row["failure"]}


@router.post("/preview", dependencies=[Depends(require_browser_write)])
async def preview(value: Annotated[ReportRequest, Depends(read_report_request)], response: Response,
                  user: Annotated[RowMapping | None, Depends(current_account)] = None):
    request_data = value.model_dump(mode="json", exclude={"type", "workspaceId"})
    if value.sourceDatasetIds:
        if user is None:
            raise ApiError(401, "authentication_required", "Sign in to use saved datasets in reports.")
        with get_engine().connect() as connection:
            request_data = refresh_source_artifacts(connection, user["id"], request_data)
    result = build_report(request_data, value.type, request_data.get("commentary"))
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("", status_code=201, dependencies=[Depends(require_browser_write)])
async def create(value: Annotated[ReportRequest, Depends(read_report_request)], account_id: AccountId, response: Response):
    report_id, now = uuid4(), datetime.now(UTC)
    request_data = value.model_dump(mode="json", exclude={"type", "workspaceId"})
    with get_engine().begin() as connection:
        require_editor(connection, account_id, value.workspaceId)
        if value.sourceDatasetIds:
            request_data = refresh_source_artifacts(connection, account_id, request_data)
        connection.execute(insert(reports).values(id=report_id, account_id=account_id, workspace_id=value.workspaceId,
            title=value.title or f"{value.type.title()} report", report_type=value.type, status="running", created_at=now, request=request_data))
    result = build_report(request_data, value.type, request_data.get("commentary"))
    with get_engine().begin() as connection:
        connection.execute(update(reports).where(reports.c.id == report_id, reports.c.account_id == account_id)
            .values(status="completed", completed_at=datetime.now(UTC), result=result))
    response.headers["Cache-Control"] = "no-store"
    return {"id": str(report_id), "status": "completed", "report": result}


@router.get("")
def history(account_id: AccountId, response: Response, workspace_id: UUID | None = None):
    query = select(reports).where(reports.c.account_id == account_id)
    if workspace_id is not None:
        query = query.where(reports.c.workspace_id == workspace_id)
    with get_engine().connect() as connection:
        values = connection.execute(query.order_by(reports.c.created_at.desc()).limit(100)).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return {"reports": [serialized(item) for item in values]}


@router.get("/{report_id}")
def get_report(report_id: UUID, account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        row = connection.execute(select(reports).where(reports.c.id == report_id, reports.c.account_id == account_id)).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "report_not_found", "Report not found.")
    response.headers["Cache-Control"] = "no-store"
    return serialized(row)


@router.get("/{report_id}/export/{export_format}")
def export_report(report_id: UUID, export_format: Literal["pdf", "html"], account_id: AccountId):
    with get_engine().connect() as connection:
        row = connection.execute(select(reports.c.result, reports.c.title, reports.c.status)
            .where(reports.c.id == report_id, reports.c.account_id == account_id)).mappings().one_or_none()
    if row is None or row["status"] != "completed":
        raise ApiError(404, "report_not_found", "Completed report not found.")
    payload, media = render_report(row["result"], export_format)
    return Response(payload, media_type=media, headers={"Content-Disposition": f'attachment; filename="report-{report_id}.{export_format}"', "Cache-Control": "no-store"})


@router.post("/schedules", status_code=201, dependencies=[Depends(require_browser_write), Depends(client_rate_limit("schedule-create-ip", 10, 3600, "Too many schedule requests."))])
async def add_schedule(value: Annotated[ScheduleRequest, Depends(read_schedule_request)], account_id: AccountId, request: Request, response: Response):
    enforce_rate_limit(request, bucket="schedule-create-account", identity=str(account_id), limit=5, window_seconds=86400,
                       message="You have reached today's scheduled report creation limit.")
    schedule_id, now = uuid4(), datetime.now(UTC)
    request_data = value.model_dump(mode="json", exclude={"type", "workspaceId", "recipients", "frequency"})
    with get_engine().begin() as connection:
        require_editor(connection, account_id, value.workspaceId)
        # Serialize schedule creation per account so concurrent calls cannot race the quota.
        connection.execute(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update())
        active_count = connection.scalar(select(func.count()).select_from(report_schedules).where(
            report_schedules.c.account_id == account_id,
            report_schedules.c.enabled.is_(True),
        )) or 0
        if active_count >= MAX_ACTIVE_REPORT_SCHEDULES:
            raise ApiError(429, "schedule_limit", "You have reached the active scheduled report limit.")
        if value.sourceDatasetIds:
            request_data = refresh_source_artifacts(connection, account_id, request_data)
            # Commentary is grounded in the creation-time data and must not be
            # repeated as if it described future refreshed values.
            request_data["commentary"] = None
        connection.execute(insert(report_schedules).values(id=schedule_id, account_id=account_id, workspace_id=value.workspaceId,
            title=value.title or f"{value.type.title()} report", report_type=value.type, recipients=value.recipients,
            request=request_data, frequency=value.frequency, next_run_at=now + timedelta(minutes=1), enabled=True))
    response.headers["Cache-Control"] = "no-store"
    return {"id": str(schedule_id), "status": "scheduled", "nextRunAt": (now + timedelta(minutes=1)).isoformat()}


@router.get("/schedules/list")
def schedules(account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        rows = connection.execute(select(report_schedules).where(report_schedules.c.account_id == account_id).order_by(report_schedules.c.next_run_at)).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return {"schedules": [{"id": str(row["id"]), "title": row["title"], "reportType": row["report_type"], "recipients": row["recipients"],
        "frequency": row["frequency"], "nextRunAt": row["next_run_at"].isoformat(), "enabled": row["enabled"], "lastStatus": row["last_status"],
        "lastError": row["last_error"], "lastRunAt": row["last_run_at"].isoformat() if row["last_run_at"] else None} for row in rows]}


@router.delete("/schedules/{schedule_id}", status_code=204, dependencies=[Depends(require_browser_write)])
def remove_schedule(schedule_id: UUID, account_id: AccountId):
    with get_engine().begin() as connection:
        result = connection.execute(delete(report_schedules).where(report_schedules.c.id == schedule_id, report_schedules.c.account_id == account_id))
    if result.rowcount == 0:
        raise ApiError(404, "schedule_not_found", "Report schedule not found.")


def deliver_scheduled(schedule_id: UUID) -> None:
    now = datetime.now(UTC)
    with get_engine().begin() as connection:
        schedule = connection.execute(select(report_schedules).where(report_schedules.c.id == schedule_id, report_schedules.c.enabled.is_(True)).with_for_update()).mappings().one_or_none()
        if schedule is None:
            return
        if schedule["next_run_at"] > now or (schedule["last_run_at"] is not None and schedule["last_run_at"] >= schedule["next_run_at"]):
            return
        report_id = uuid4()
        report_request = {**schedule["request"], "title": schedule["title"]}
        next_run = now + {"daily": timedelta(days=1), "weekly": timedelta(days=7), "monthly": timedelta(days=30)}[schedule["frequency"]]
        connection.execute(insert(reports).values(id=report_id, account_id=schedule["account_id"], workspace_id=schedule["workspace_id"],
            title=schedule["title"], report_type=schedule["report_type"], status="running", created_at=now, request=report_request))
        connection.execute(update(report_schedules).where(report_schedules.c.id == schedule_id).values(next_run_at=next_run))
    try:
        if report_request.get("sourceDatasetIds"):
            try:
                with get_engine().connect() as connection:
                    report_request = refresh_source_artifacts(connection, schedule["account_id"], report_request)
                # Stable evidence IDs can survive while their underlying values
                # change. Never repeat creation-time commentary on refreshed data.
                report_request["commentary"] = None
            except ApiError as exc:
                raise RuntimeError("A scheduled report dataset is no longer available") from exc
        result = build_report(report_request, schedule["report_type"], report_request.get("commentary"))
        reserve_scheduled_email_budget(schedule["account_id"], len(set(schedule["recipients"])))
        message = EmailMessage()
        message["Subject"] = schedule["title"]
        message["From"] = os.getenv("SMTP_FROM", "reports@example.test")
        message["To"] = ", ".join(schedule["recipients"])
        message.set_content(f"Your scheduled report is attached: {schedule['title']}\n\n" + "\n".join(
            f"{section['title']}\n" + "\n".join(section.get("items", [])) for section in result["sections"]))
        pdf, _ = render_report(result, "pdf")
        message.add_attachment(pdf, maintype="application", subtype="pdf", filename="report.pdf")
        send_email(message, from_addr=message["From"], to_addrs=list(schedule["recipients"]), timeout=15)
        status, failure = "sent", None
        with get_engine().begin() as connection:
            connection.execute(update(reports).where(reports.c.id == report_id).values(status="completed", completed_at=datetime.now(UTC), result=result))
            connection.execute(update(report_schedules).where(report_schedules.c.id == schedule_id).values(
                last_status=status, last_error=failure, last_run_at=datetime.now(UTC), next_run_at=next_run))
    except EmailDeliveryBudgetExceeded as exc:
        failure = "daily_email_budget"
        with get_engine().begin() as connection:
            connection.execute(update(reports).where(reports.c.id == report_id).values(status="failed", completed_at=datetime.now(UTC), failure="Scheduled delivery daily limit reached"))
            connection.execute(update(report_schedules).where(report_schedules.c.id == schedule_id).values(
                last_status="failed", last_error=failure, last_run_at=datetime.now(UTC), next_run_at=exc.retry_at))
    except Exception as exc:
        failure = type(exc).__name__
        with get_engine().begin() as connection:
            connection.execute(update(reports).where(reports.c.id == report_id).values(status="failed", completed_at=datetime.now(UTC), failure="Scheduled delivery failed"))
            connection.execute(update(report_schedules).where(report_schedules.c.id == schedule_id).values(
                last_status="failed", last_error=failure[:240], last_run_at=datetime.now(UTC), next_run_at=now + timedelta(hours=1)))
