from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool

from app.account_schemas import Draft, SavedDashboard
from app.dashboard_export import render_dashboard_export
from app.db.accounts import accounts, dashboards
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/dashboards", tags=["dashboards"])
MAX_DRAFT_BYTES = 3 * 1024 * 1024
MAX_IMAGE_BYTES = 8 * 1024 * 1024


@router.get("")
def list_dashboards(account_id: AccountId, response: Response) -> list[SavedDashboard]:
    with get_engine().connect() as connection:
        items = connection.execute(
            select(
                dashboards.c.id,
                dashboards.c.draft["dataset"]["name"].astext.label("name"),
                dashboards.c.draft["theme"].astext.label("theme"),
                func.jsonb_array_length(dashboards.c.draft["dataset"]["rows"]).label("row_count"),
            ).where(dashboards.c.account_id == account_id)
            .order_by(dashboards.c.updated_at.desc(), dashboards.c.id)
        ).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return [SavedDashboard(**item) for item in items]


@router.get("/{dashboard_id}", response_model_exclude_unset=True)
def get_dashboard(dashboard_id: UUID, account_id: AccountId, response: Response) -> Draft:
    with get_engine().connect() as connection:
        payload = connection.execute(
            select(dashboards.c.draft).where(dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id)
        ).scalar_one_or_none()
    if payload is None:
        raise ApiError(404, "not_found", "Dashboard not found.")
    response.headers["Cache-Control"] = "no-store"
    return Draft.model_validate(payload)


def upsert_dashboard(account_id: UUID, draft: Draft) -> None:
    with get_engine().begin() as connection:
        connection.execute(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update()).scalar_one()
        exists = connection.execute(
            select(dashboards.c.id).where(dashboards.c.account_id == account_id, dashboards.c.id == draft.id)
        ).scalar_one_or_none()
        if exists is None and connection.scalar(
            select(func.count()).select_from(dashboards).where(dashboards.c.account_id == account_id)
        ) >= 20:
            raise ApiError(409, "dashboard_limit", "Delete a saved dashboard before adding another.")
        statement = insert(dashboards).values(
            id=draft.id, account_id=account_id, draft=draft.model_dump(mode="json", exclude_unset=True), updated_at=datetime.now(UTC),
        )
        connection.execute(statement.on_conflict_do_update(
            index_elements=[dashboards.c.account_id, dashboards.c.id],
            set_={"draft": statement.excluded.draft, "updated_at": statement.excluded.updated_at},
        ))


@router.put("/{dashboard_id}", dependencies=[Depends(require_browser_write)])
async def save_dashboard(
    dashboard_id: UUID, request: Request, account_id: AccountId, response: Response,
    account: Annotated[RowMapping | None, Depends(current_account)],
) -> SavedDashboard:
    expected = request.headers.get("X-Analyst-Account")
    if expected is not None and (account is None or unquote(expected) != account["email"]):
        raise ApiError(409, "session_changed", "The signed-in account changed. Sign in again to save this dashboard.")
    raw = await read_bounded_body(request, MAX_DRAFT_BYTES, "application/json")
    try:
        draft = Draft.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "The dashboard could not be validated.") from None
    if dashboard_id != draft.id:
        raise ApiError(422, "validation_error", "Dashboard IDs must match.")
    await run_in_threadpool(upsert_dashboard, account_id, draft)
    response.headers["Cache-Control"] = "no-store"
    return SavedDashboard(id=draft.id, name=draft.dataset.name, theme=draft.theme, row_count=len(draft.dataset.rows))


@router.delete("/{dashboard_id}", status_code=204, dependencies=[Depends(require_browser_write)])
def remove_dashboard(dashboard_id: UUID, account_id: AccountId) -> Response:
    with get_engine().begin() as connection:
        deleted = connection.execute(
            delete(dashboards).where(dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id)
            .returning(dashboards.c.id)
        ).scalar_one_or_none()
    if deleted is None:
        raise ApiError(404, "not_found", "Dashboard not found.")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.post("/export/{export_format}", dependencies=[Depends(require_browser_write)])
async def export_dashboard(export_format: Literal["pdf", "html"], request: Request, _: AccountId) -> Response:
    png = await read_bounded_body(request, MAX_IMAGE_BYTES, "image/png")
    payload, media_type = await run_in_threadpool(render_dashboard_export, png, export_format)
    return Response(payload, media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="dashboard.{export_format}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    })
