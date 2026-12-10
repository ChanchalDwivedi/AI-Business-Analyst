from datetime import UTC, datetime
from asyncio import timeout
from threading import BoundedSemaphore
from typing import Annotated, Literal
from urllib.parse import unquote
from uuid import UUID
from secrets import token_urlsafe
from hashlib import sha256
from datetime import timedelta
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from pydantic import BaseModel, ConfigDict, Field, model_validator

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
from app.db.accounts import accounts, dashboards, dashboard_versions, dashboard_shares, share_access_history, set_dashboard_access_context
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/dashboards", tags=["dashboards"])
share_hasher = PasswordHasher()

class ShareInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    visibility: Literal["private", "public"]
    accessMode: Literal["link", "invite"] = "link"
    inviteEmail: str | None = Field(default=None, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    permission: Literal["viewer", "editor"] = "viewer"
    password: str | None = Field(default=None, min_length=8, max_length=128)
    expiresInHours: int | None = Field(default=None, ge=1, le=8760)

    @model_validator(mode="after")
    def public_is_viewer(self):
        if self.visibility == "public" and self.permission != "viewer":
            raise ValueError("Public links must be viewer-only.")
        if self.visibility == "public" and self.accessMode != "link":
            raise ValueError("Public links cannot use invite-only access.")
        if (self.accessMode == "invite") != bool(self.inviteEmail):
            raise ValueError("Invite access requires exactly one email address.")
        return self

class ShareAccessInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str | None = Field(default=None, max_length=100)
    password: str | None = Field(default=None, max_length=128)

class ShareSaveInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str | None = Field(default=None, max_length=100)
    password: str | None = Field(default=None, max_length=128)
    draft: dict

@router.post("/{dashboard_id}/shares", dependencies=[Depends(require_browser_write)])
def create_share(dashboard_id: UUID, body: ShareInput, account_id: AccountId, response: Response):
    raw_token = token_urlsafe(32)
    share_id, now = UUID(bytes=__import__('os').urandom(16)), datetime.now(UTC)
    password_hash = share_hasher.hash(body.password) if body.password else None
    with get_engine().begin() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        exists = connection.scalar(select(dashboards.c.id).where(dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id))
        if exists is None:
            raise ApiError(404, "not_found", "Dashboard not found.")
        connection.execute(insert(dashboard_shares).values(id=share_id, account_id=account_id, dashboard_id=dashboard_id,
            token_hash=sha256(raw_token.encode()).hexdigest(), visibility=body.visibility, access_mode=body.accessMode,
            invite_email=body.inviteEmail.lower().strip() if body.inviteEmail else None, permission=body.permission,
            password_hash=password_hash, expires_at=now + timedelta(hours=body.expiresInHours) if body.expiresInHours else None,
            created_at=now))
    response.headers["Cache-Control"] = "no-store"
    return {"id": str(share_id), "token": raw_token, "url": f"/shared/#{raw_token}", "visibility": body.visibility,
            "permission": body.permission, "expiresAt": (now + timedelta(hours=body.expiresInHours)).isoformat() if body.expiresInHours else None}

@router.get("/{dashboard_id}/shares")
def list_shares(dashboard_id: UUID, account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        rows = connection.execute(select(dashboard_shares.c.id, dashboard_shares.c.visibility, dashboard_shares.c.permission,
            dashboard_shares.c.access_mode, dashboard_shares.c.invite_email, dashboard_shares.c.expires_at,
            dashboard_shares.c.revoked_at, dashboard_shares.c.created_at)
            .where(dashboard_shares.c.account_id == account_id, dashboard_shares.c.dashboard_id == dashboard_id)
            .order_by(dashboard_shares.c.created_at.desc())).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return [{**row, "id": str(row["id"]), "expires_at": row["expires_at"].isoformat() if row["expires_at"] else None,
             "revoked_at": row["revoked_at"].isoformat() if row["revoked_at"] else None,
             "created_at": row["created_at"].isoformat()} for row in rows]

@router.delete("/shares/{share_id}", status_code=204, dependencies=[Depends(require_browser_write)])
def revoke_share(share_id: UUID, account_id: AccountId):
    with get_engine().begin() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        result = connection.execute(update(dashboard_shares).where(dashboard_shares.c.id == share_id,
            dashboard_shares.c.account_id == account_id, dashboard_shares.c.revoked_at.is_(None)).values(revoked_at=datetime.now(UTC)))
    if not result.rowcount: raise ApiError(404, "not_found", "Share link not found.")

@router.get("/shares/{share_id}/access-history")
def share_history(share_id: UUID, account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        owned = connection.scalar(select(dashboard_shares.c.id).where(dashboard_shares.c.id == share_id, dashboard_shares.c.account_id == account_id))
        if owned is None: raise ApiError(404, "not_found", "Share link not found.")
        rows = connection.execute(select(share_access_history.c.accessed_at, share_access_history.c.outcome)
            .where(share_access_history.c.share_id == share_id).order_by(share_access_history.c.accessed_at.desc()).limit(100)).all()
    response.headers["Cache-Control"] = "no-store"
    return [{"accessedAt": row.accessed_at.isoformat(), "outcome": row.outcome} for row in rows]

@router.post("/shared/access")
@router.post("/shared/{token}/access")
def shared_dashboard(body: ShareAccessInput, response: Response, token: str | None = None,
                     user: Annotated[RowMapping | None, Depends(current_account)] = None):
    token = token or body.token or ""
    if len(token) > 100: raise ApiError(404, "not_found", "Share link not found.")
    with get_engine().begin() as connection:
        token_hash = sha256(token.encode()).hexdigest()
        set_dashboard_access_context(connection, account_id=user["id"] if user else None,
                                     email=user["email"] if user else None, token_hash=token_hash)
        share = connection.execute(select(dashboard_shares).where(dashboard_shares.c.token_hash == token_hash)).mappings().one_or_none()
        if share is None or share["revoked_at"] is not None or (share["expires_at"] and share["expires_at"] <= datetime.now(UTC)):
            raise ApiError(404, "not_found", "Share link not found or expired.")
        outcome = "granted"
        if share["visibility"] == "private" and user is None: outcome = "denied"
        if share["access_mode"] == "invite" and (user is None or user["email"].lower() != share["invite_email"]): outcome = "denied"
        if share["password_hash"]:
            try: share_hasher.verify(share["password_hash"], body.password or "")
            except VerifyMismatchError: outcome = "denied"
        connection.execute(insert(share_access_history).values(id=UUID(bytes=__import__('os').urandom(16)), share_id=share["id"], accessed_at=datetime.now(UTC), outcome=outcome))
        draft = connection.scalar(select(dashboards.c.draft).where(dashboards.c.account_id == share["account_id"], dashboards.c.id == share["dashboard_id"])) if outcome == "granted" else None
    if outcome == "denied": raise ApiError(403, "forbidden", "Sign in or enter the correct share password.")
    response.headers["Cache-Control"] = "no-store"
    return {"draft": Draft.model_validate(draft), "permission": share["permission"] if user else "viewer"}

@router.post("/shared/save", dependencies=[Depends(require_browser_write)])
@router.post("/shared/{token}/save", dependencies=[Depends(require_browser_write)])
async def save_shared_dashboard(request: Request, response: Response, token: str | None = None,
                          user: Annotated[RowMapping | None, Depends(current_account)] = None):
    try:
        raw = await read_bounded_body(request, MAX_DRAFT_BYTES + 2048, "application/json")
        body = ShareSaveInput.model_validate_json(raw)
        draft = Draft.model_validate(body.draft)
    except ValidationError: raise ApiError(422, "validation_error", "The dashboard draft is invalid.") from None
    token = token or body.token or ""
    if len(token) > 100 or user is None:
        raise ApiError(401, "authentication_required", "Sign in to edit this shared dashboard.")
    with get_engine().begin() as connection:
        token_hash = sha256(token.encode()).hexdigest()
        set_dashboard_access_context(connection, account_id=user["id"], email=user["email"], token_hash=token_hash)
        share = connection.execute(select(dashboard_shares).where(
            dashboard_shares.c.token_hash == token_hash).with_for_update()).mappings().one_or_none()
        valid = share is not None and share["visibility"] == "private" and share["permission"] == "editor" and share["revoked_at"] is None and (share["expires_at"] is None or share["expires_at"] > datetime.now(UTC))
        valid = valid and (share["access_mode"] == "link" or share["invite_email"] == user["email"].lower())
        if valid and share["password_hash"]:
            try: share_hasher.verify(share["password_hash"], body.password or "")
            except VerifyMismatchError: valid = False
        if not valid: raise ApiError(403, "forbidden", "This link does not grant dashboard editing access.")
        if draft.id != share["dashboard_id"]: raise ApiError(422, "validation_error", "The shared dashboard ID cannot change.")
        current = connection.execute(select(dashboards.c.draft).where(dashboards.c.account_id == share["account_id"], dashboards.c.id == draft.id).with_for_update()).scalar_one_or_none()
        if current is None: raise ApiError(404, "not_found", "Dashboard not found.")
        version = connection.scalar(select(func.coalesce(func.max(dashboard_versions.c.version), 0) + 1).where(dashboard_versions.c.account_id == share["account_id"], dashboard_versions.c.dashboard_id == draft.id))
        now = datetime.now(UTC)
        connection.execute(insert(dashboard_versions).values(account_id=share["account_id"], dashboard_id=draft.id, version=version, draft=current, created_at=now))
        connection.execute(update(dashboards).where(dashboards.c.account_id == share["account_id"], dashboards.c.id == draft.id).values(draft=draft.model_dump(mode="json", exclude_unset=True), updated_at=now))
    response.headers["Cache-Control"] = "no-store"
    return {"saved": True, "updatedAt": now.isoformat()}

@router.get("/{dashboard_id}/versions")
def list_versions(dashboard_id: UUID, account_id: AccountId, response: Response):
    with get_engine().connect() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        items = connection.execute(select(dashboard_versions.c.version, dashboard_versions.c.created_at)
            .where(dashboard_versions.c.account_id == account_id, dashboard_versions.c.dashboard_id == dashboard_id)
            .order_by(dashboard_versions.c.version.desc()).limit(50)).all()
    response.headers["Cache-Control"] = "no-store"
    return [{"version": item.version, "createdAt": item.created_at.isoformat()} for item in items]

@router.post("/{dashboard_id}/versions/{version}/restore", dependencies=[Depends(require_browser_write)])
def restore_version(dashboard_id: UUID, version: int, account_id: AccountId, response: Response):
    with get_engine().begin() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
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
        set_dashboard_access_context(connection, account_id=account_id)
        items = connection.execute(
            select(
                dashboards.c.id,
                dashboards.c.draft["dataset"]["name"].astext.label("name"),
                dashboards.c.draft["theme"].astext.label("theme"),
                func.jsonb_array_length(dashboards.c.draft["dataset"]["rows"]).label("row_count"),
                dashboards.c.updated_at,
            ).where(dashboards.c.account_id == account_id)
            .order_by(dashboards.c.updated_at.desc(), dashboards.c.id)
        ).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return [SavedDashboard(**item) for item in items]


@router.get("/{dashboard_id}", response_model_exclude_unset=True)
def get_dashboard(dashboard_id: UUID, account_id: AccountId, response: Response) -> Draft:
    with get_engine().connect() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
        payload = connection.execute(
            select(dashboards.c.draft).where(dashboards.c.account_id == account_id, dashboards.c.id == dashboard_id)
        ).scalar_one_or_none()
    if payload is None:
        raise ApiError(404, "not_found", "Dashboard not found.")
    response.headers["Cache-Control"] = "no-store"
    return Draft.model_validate(payload)


def upsert_dashboard(account_id: UUID, draft: Draft) -> None:
    with get_engine().begin() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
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
    return SavedDashboard(id=draft.id, name=draft.dataset.name, theme=draft.theme, row_count=len(draft.dataset.rows), updated_at=datetime.now(UTC))


@router.delete("/{dashboard_id}", status_code=204, dependencies=[Depends(require_browser_write)])
def remove_dashboard(dashboard_id: UUID, account_id: AccountId) -> Response:
    with get_engine().begin() as connection:
        set_dashboard_access_context(connection, account_id=account_id)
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
