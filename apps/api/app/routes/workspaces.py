from datetime import UTC, datetime
from typing import TypeVar, cast
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.engine import Connection
from starlette.concurrency import run_in_threadpool

from app.account_schemas import Contract, Draft, SavedDashboard
from app.db.accounts import accounts
from app.db.session import get_engine
from app.db.workspaces import dashboards, members, workspaces
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, require_browser_write
from app.routes.dashboards import MAX_DRAFT_BYTES
from app.workspace_schemas import MemberEmail, Workspace, WorkspaceMember, WorkspaceName, WorkspaceRole

MAX_WORKSPACE_DASHBOARDS = 20
ADMIN = ("admin",)
EDITORS = ("admin", "editor")
InputModel = TypeVar("InputModel", bound=Contract)
WRITE = [Depends(require_browser_write)]


def no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/workspaces", tags=["workspaces"], dependencies=[Depends(no_store)])


async def read_json(request: Request, model: type[InputModel], limit: int = 4096) -> InputModel:
    payload = await read_bounded_body(request, limit, "application/json")
    try:
        return model.model_validate_json(payload)
    except ValidationError:
        raise ApiError(422, "validation_error", "The workspace request could not be validated.") from None


def workspace_role(
    connection: Connection,
    workspace_id: UUID,
    account_id: UUID,
    *,
    write: bool = False,
    allowed_roles: tuple[str, ...] = (),
) -> WorkspaceRole:
    membership = select(members.c.role).where(
        members.c.workspace_id == workspace_id, members.c.account_id == account_id,
    )
    # Authorize against the latest membership after taking the same lock used by role mutations.
    workspace = connection.scalar(
        select(workspaces.c.id)
        .where(workspaces.c.id == workspace_id, membership.exists())
        .with_for_update(read=not write)
    )
    role = connection.scalar(membership) if workspace is not None else None
    if role is None:
        raise ApiError(404, "not_found", "Workspace not found.")
    if allowed_roles and role not in allowed_roles:
        raise ApiError(403, "forbidden", "Your workspace role does not allow this action.")
    return cast(WorkspaceRole, role)


@router.get("")
def list_workspaces(account_id: AccountId) -> list[Workspace]:
    with get_engine().connect() as connection:
        rows = connection.execute(
            select(workspaces.c.id, workspaces.c.name, members.c.role)
            .join(members, members.c.workspace_id == workspaces.c.id)
            .where(members.c.account_id == account_id)
            .order_by(workspaces.c.name, workspaces.c.id)
        ).mappings()
        return [Workspace(**row) for row in rows]


def create_workspace_for(account_id: UUID, name: str) -> Workspace:
    workspace_id = uuid4()
    with get_engine().begin() as connection:
        connection.execute(insert(workspaces).values(id=workspace_id, name=name))
        connection.execute(insert(members).values(workspace_id=workspace_id, account_id=account_id, role="admin"))
    return Workspace(id=workspace_id, name=name, role="admin")


@router.post("", status_code=201, dependencies=WRITE)
async def create_workspace(request: Request, account_id: AccountId) -> Workspace:
    body = await read_json(request, WorkspaceName)
    return await run_in_threadpool(create_workspace_for, account_id, body.name)


def rename_workspace_for(workspace_id: UUID, account_id: UUID, name: str) -> Workspace:
    with get_engine().begin() as connection:
        role = workspace_role(connection, workspace_id, account_id, write=True, allowed_roles=ADMIN)
        connection.execute(update(workspaces).where(workspaces.c.id == workspace_id).values(name=name))
    return Workspace(id=workspace_id, name=name, role=role)


@router.put("/{workspace_id}", dependencies=WRITE)
async def rename_workspace(workspace_id: UUID, request: Request, account_id: AccountId) -> Workspace:
    body = await read_json(request, WorkspaceName)
    return await run_in_threadpool(rename_workspace_for, workspace_id, account_id, body.name)


@router.get("/{workspace_id}/members")
def list_members(workspace_id: UUID, account_id: AccountId) -> list[WorkspaceMember]:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id)
        rows = connection.execute(
            select(accounts.c.email, members.c.role)
            .join(accounts, accounts.c.id == members.c.account_id)
            .where(members.c.workspace_id == workspace_id)
            .order_by(accounts.c.email)
        ).mappings()
        return [WorkspaceMember(**row) for row in rows]


def change_member(workspace_id: UUID, account_id: UUID, email: str, role: WorkspaceRole | None) -> None:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id, write=True, allowed_roles=ADMIN)
        target_id = connection.scalar(select(accounts.c.id).where(accounts.c.email == email))
        if target_id is None:
            message = "Member not found." if role is None else "Registered account not found."
            raise ApiError(404, "not_found", message)

        target = (members.c.workspace_id == workspace_id, members.c.account_id == target_id)
        previous_role = connection.scalar(select(members.c.role).where(*target))
        if previous_role == "admin" and role != "admin":
            another_admin_exists = (
                select(members.c.account_id)
                .where(members.c.workspace_id == workspace_id, members.c.role == "admin", members.c.account_id != target_id)
                .exists()
            )
            if not connection.scalar(select(another_admin_exists)):
                raise ApiError(409, "last_admin", "A workspace must have at least one admin.")

        if role is None:
            if previous_role is None:
                raise ApiError(404, "not_found", "Member not found.")
            connection.execute(delete(members).where(*target))
            return
        statement = pg_insert(members).values(workspace_id=workspace_id, account_id=target_id, role=role)
        connection.execute(statement.on_conflict_do_update(
            index_elements=[members.c.workspace_id, members.c.account_id],
            set_={"role": statement.excluded.role},
        ))


@router.put("/{workspace_id}/members", status_code=204, dependencies=WRITE)
async def save_member(workspace_id: UUID, request: Request, account_id: AccountId) -> Response:
    body = await read_json(request, WorkspaceMember)
    await run_in_threadpool(change_member, workspace_id, account_id, body.email, body.role)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.delete("/{workspace_id}/members", status_code=204, dependencies=WRITE)
async def remove_member(workspace_id: UUID, request: Request, account_id: AccountId) -> Response:
    body = await read_json(request, MemberEmail)
    await run_in_threadpool(change_member, workspace_id, account_id, body.email, None)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.get("/{workspace_id}/dashboards")
def list_dashboards(workspace_id: UUID, account_id: AccountId) -> list[SavedDashboard]:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id)
        rows = connection.execute(
            select(
                dashboards.c.id,
                dashboards.c.draft["dataset"]["name"].astext.label("name"),
                dashboards.c.draft["theme"].astext.label("theme"),
                func.jsonb_array_length(dashboards.c.draft["dataset"]["rows"]).label("row_count"),
            )
            .where(dashboards.c.workspace_id == workspace_id)
            .order_by(dashboards.c.updated_at.desc(), dashboards.c.id)
        ).mappings()
        return [SavedDashboard(**row) for row in rows]


@router.get("/{workspace_id}/dashboards/{dashboard_id}", response_model_exclude_unset=True)
def get_dashboard(workspace_id: UUID, dashboard_id: UUID, account_id: AccountId) -> Draft:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id)
        payload = connection.scalar(select(dashboards.c.draft).where(
            dashboards.c.workspace_id == workspace_id, dashboards.c.id == dashboard_id,
        ))
    if payload is None:
        raise ApiError(404, "not_found", "Dashboard not found.")
    return Draft.model_validate(payload)


def upsert_dashboard(workspace_id: UUID, account_id: UUID, draft: Draft) -> None:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id, write=True, allowed_roles=EDITORS)
        scoped = dashboards.c.workspace_id == workspace_id
        exists = connection.scalar(select(dashboards.c.id).where(scoped, dashboards.c.id == draft.id))
        if exists is None and connection.scalar(
            select(func.count()).select_from(dashboards).where(scoped)
        ) >= MAX_WORKSPACE_DASHBOARDS:
            raise ApiError(409, "dashboard_limit", "Delete a workspace dashboard before adding another.")
        statement = pg_insert(dashboards).values(
            workspace_id=workspace_id, id=draft.id, draft=draft.model_dump(mode="json", exclude_unset=True), updated_at=datetime.now(UTC),
        )
        connection.execute(statement.on_conflict_do_update(
            index_elements=[dashboards.c.workspace_id, dashboards.c.id],
            set_={"draft": statement.excluded.draft, "updated_at": statement.excluded.updated_at},
        ))


@router.put("/{workspace_id}/dashboards/{dashboard_id}", dependencies=WRITE)
async def save_dashboard(workspace_id: UUID, dashboard_id: UUID, request: Request, account_id: AccountId) -> SavedDashboard:
    draft = await read_json(request, Draft, MAX_DRAFT_BYTES)
    if dashboard_id != draft.id:
        raise ApiError(422, "validation_error", "Dashboard IDs must match.")
    await run_in_threadpool(upsert_dashboard, workspace_id, account_id, draft)
    return SavedDashboard(id=draft.id, name=draft.dataset.name, theme=draft.theme, row_count=len(draft.dataset.rows))


@router.delete("/{workspace_id}/dashboards/{dashboard_id}", status_code=204, dependencies=WRITE)
def remove_dashboard(workspace_id: UUID, dashboard_id: UUID, account_id: AccountId) -> Response:
    with get_engine().begin() as connection:
        workspace_role(connection, workspace_id, account_id, write=True, allowed_roles=ADMIN)
        deleted = connection.scalar(delete(dashboards).where(
            dashboards.c.workspace_id == workspace_id, dashboards.c.id == dashboard_id,
        ).returning(dashboards.c.id))
    if deleted is None:
        raise ApiError(404, "not_found", "Dashboard not found.")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
