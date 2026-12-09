from datetime import UTC, datetime
from asyncio import timeout
from threading import BoundedSemaphore
from typing import Annotated, Literal
from urllib.parse import unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from app.account_schemas import Draft, SavedDashboard
from app.dashboard_export import render_dashboard_export, render_dashboard_pages
from app.db.accounts import accounts, dashboards, dashboard_versions
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/dashboards", tags=["dashboards"])

@router.get("/{dashboard_id}/versions")
def list_versions(dashboard_id: UUID, account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        items = connection.execute(select(dashboard_versions.c.version, dashboard_versions.c.created_at)
            .where(dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == dashboard_id)
            .order_by(dashboard_versions.c.version.desc()).limit(50)).all()
    response.headers["Cache-Control"] = "no-store"
    return [{"version": item.version, "createdAt": item.created_at.isoformat()} for item in items]

@router.post("/{dashboard_id}/versions/{version}/restore", dependencies=[Depends(require_browser_write)])
def restore_version(dashboard_id: UUID, version: int, account_id: AccountId, response: Response):
    with get_engine().begin() as connection:
        old = connection.execute(select(dashboard_versions.c.draft).where(
            dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == dashboard_id,
            dashboard_versions.c.version == version)).scalar_one_or_none()
        if old is None:
            raise ApiError(404, "version_not_found", "Dashboard version not found.")
        current = connection.execute(select(dashboards.c.draft).where(
            dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id).with_for_update()).scalar_one_or_none()
        if current is None:
            raise ApiError(404, "not_found", "Dashboard not found.")
        next_version = connection.scalar(select(func.coalesce(func.max(dashboard_versions.c.version), 0) + 1).where(
            dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == dashboard_id))
        now = datetime.now(UTC)
        connection.execute(insert(dashboard_versions).values(account_id=account_id, dashboard_id=dashboard_id, version=next_version, draft=current, created_at=now))
        connection.execute(update(dashboards).where(dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id)
            .values(draft=old, updated_at=now))
    response.headers["Cache-Control"] = "no-store"
    return Draft.model_validate(old)
MAX_DRAFT_BYTES = 3 * 1024 * 1024
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_EXPORT_BYTES = 32 * 1024 * 1024
MAX_EXPORT_PAGES = 13
export_capacity = BoundedSemaphore(2)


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
        previous = connection.execute(select(dashboards.c.draft).where(
            dashboards.c.account_id == account_id, dashboards.c.id == draft.id).with_for_update()).scalar_one_or_none()
        if previous is not None:
            version = connection.scalar(select(func.coalesce(func.max(dashboard_versions.c.version), 0) + 1).where(
                dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == draft.id))
            connection.execute(insert(dashboard_versions).values(account_id=account_id, dashboard_id=draft.id,
                version=version, draft=previous, created_at=datetime.now(UTC)))
            connection.execute(delete(dashboard_versions).where(
                dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == draft.id,
                dashboard_versions.c.version <= version - 50))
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


async def read_export_pages(request: Request) -> list[tuple[bytes, str]]:
    raw = await read_bounded_body(request, MAX_EXPORT_BYTES, "multipart/form-data")

    async def chunks():
        for start in range(0, len(raw), 64 * 1024):
            yield raw[start:start + 64 * 1024]

    try:
        form = await MultiPartParser(request.headers, chunks(), max_files=MAX_EXPORT_PAGES,
                                     max_fields=MAX_EXPORT_PAGES, max_part_size=1024).parse()
    except (MultiPartException, ValueError):
        raise ApiError(422, "invalid_export_pages", "Send up to 13 PNG pages and optional page titles.") from None
    try:
        files = form.getlist("pages")
        titles = form.getlist("titles")
        if (not files or set(form) - {"pages", "titles"} or (titles and len(titles) != len(files))
                or any(not isinstance(title, str) or not title.strip() or len(title) > 160 for title in titles)):
            raise ApiError(422, "invalid_export_pages", "Send PNG pages and one nonempty title per page, or omit titles.")
        pages = []
        for index, item in enumerate(files):
            if not isinstance(item, UploadFile) or item.content_type != "image/png":
                raise ApiError(422, "invalid_export_pages", "Each export page must be a PNG upload.")
            data = await item.read(MAX_IMAGE_BYTES + 1)
            if len(data) > MAX_IMAGE_BYTES:
                raise ApiError(413, "payload_too_large", "An export page exceeds 8 MiB.")
            pages.append((data, titles[index] if titles else f"Dashboard page {index + 1}"))
        return pages
    finally:
        await form.close()


@router.post("/export/{export_format}", dependencies=[Depends(require_browser_write)])
async def export_dashboard(export_format: Literal["pdf", "html"], request: Request, _: AccountId) -> Response:
    if not export_capacity.acquire(blocking=False):
        raise ApiError(429, "export_busy", "Exports are busy. Try again shortly.")
    try:
        multipart = request.headers.get("content-type", "").split(";", 1)[0].strip().lower() == "multipart/form-data"
        try:
            async with timeout(20):
                upload = await read_export_pages(request) if multipart else await read_bounded_body(request, MAX_IMAGE_BYTES, "image/png")
        except TimeoutError:
            raise ApiError(408, "request_timeout", "The export upload timed out.") from None
        renderer = render_dashboard_pages if multipart else render_dashboard_export
        payload, media_type = await run_in_threadpool(renderer, upload, export_format)
    finally:
        export_capacity.release()
    return Response(payload, media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="dashboard.{export_format}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    })
