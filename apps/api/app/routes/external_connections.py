from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import unquote
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field, ValidationError
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool

from app import external_connection_store as store
from app import external_sql as sql
from app.account_schemas import Contract, Dataset
from app.db.external_connections import query_history
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write
from app.routes.datasets import SavedDataset

router = APIRouter(prefix="/external-connections", tags=["external SQL"])
write = [Depends(require_browser_write)]


class SqlPreview(Dataset):
    # A new or empty table can still be previewed.
    rows: list[list[str]] = Field(max_length=10)


class Acknowledgement(Contract):
    ok: Literal[True] = True


class PublicConnection(Contract):
    model_config = {"extra": "ignore"}

    id: UUID
    name: str
    engine: Literal["postgresql", "mysql"]
    host: str
    port: int
    database: str
    username: str


class Source(Contract):
    id: UUID
    name: str
    connection_id: UUID


class SqlRelation(Contract):
    schema_name: str
    name: str
    kind: Literal["table", "view"]
    columns: list[str]


class QueryHistoryEntry(Contract):
    id: UUID
    query: str
    createdAt: str


async def parse_input[T: Contract](request: Request, model: type[T]) -> T:
    raw = await read_bounded_body(request, 16 * 1024, "application/json")
    try:
        return model.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "invalid_connection_input", "Check the connection or table fields and try again.") from None


def write_owner(request: Request, owner: AccountId, account: Annotated[RowMapping | None, Depends(current_account)]) -> UUID:
    expected = request.headers.get("X-Analyst-Account")
    if expected is not None and (account is None or unquote(expected) != account["email"]):
        raise ApiError(409, "session_changed", "The signed-in account changed. Sign in again to continue.")
    return owner


WriteOwner = Annotated[UUID, Depends(write_owner)]


def no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


@router.get("")
def list_connections(owner: AccountId, response: Response) -> list[PublicConnection]:
    no_store(response)
    return store.list_connections(owner)


@router.get("/imports")
def list_imports(owner: AccountId, response: Response) -> list[Source]:
    no_store(response)
    return store.list_sources(owner)


@router.post("/test", dependencies=write)
async def test_connection(request: Request, _: WriteOwner, response: Response) -> Acknowledgement:
    config = await parse_input(request, sql.ConnectionInput)
    await run_in_threadpool(sql.test_connection, config)
    no_store(response)
    return Acknowledgement()


@router.put("/{connection_id}", dependencies=write)
async def save_connection(connection_id: UUID, request: Request, owner: WriteOwner, response: Response) -> PublicConnection:
    config = await parse_input(request, sql.ConnectionInput)
    await run_in_threadpool(sql.test_connection, config)
    no_store(response)
    return await run_in_threadpool(store.save_connection, owner, connection_id, config)


@router.delete("/{connection_id}", status_code=204, dependencies=write)
def delete_connection(connection_id: UUID, owner: WriteOwner) -> Response:
    store.delete_connection(owner, connection_id)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.post("/{connection_id}/discover", dependencies=write)
async def discover(connection_id: UUID, owner: WriteOwner, response: Response) -> list[SqlRelation]:
    config = await run_in_threadpool(store.get_connection, owner, connection_id)
    no_store(response)
    return await run_in_threadpool(sql.discover, config)


@router.post("/{connection_id}/preview", dependencies=write)
async def preview(connection_id: UUID, request: Request, owner: WriteOwner, response: Response) -> SqlPreview:
    selection = await parse_input(request, sql.TableSelection)
    config = await run_in_threadpool(store.get_connection, owner, connection_id)
    no_store(response)
    return SqlPreview.model_validate(await run_in_threadpool(sql.preview_dataset, config, selection))


@router.get("/{connection_id}/query-history")
def get_query_history(connection_id: UUID, owner: AccountId, response: Response) -> list[QueryHistoryEntry]:
    with get_engine().connect() as connection:
        rows = connection.execute(select(query_history.c.id, query_history.c.query, query_history.c.created_at)
            .where(query_history.c.account_id == owner, query_history.c.connection_id == connection_id)
            .order_by(query_history.c.created_at.desc(), query_history.c.id.desc()).limit(50)).mappings().all()
    no_store(response)
    return [QueryHistoryEntry(id=row["id"], query=row["query"], createdAt=row["created_at"].isoformat()) for row in rows]


def save_query_history(owner: UUID, connection_id: UUID, query: str) -> None:
    with get_engine().begin() as connection:
        connection.execute(insert(query_history).values(
            account_id=owner, id=uuid4(), connection_id=connection_id, query=query, created_at=datetime.now(UTC),
        ))
        expired = select(query_history.c.id).where(
            query_history.c.account_id == owner, query_history.c.connection_id == connection_id,
        ).order_by(query_history.c.created_at.desc(), query_history.c.id.desc()).offset(100)
        connection.execute(delete(query_history).where(
            query_history.c.account_id == owner, query_history.c.connection_id == connection_id,
            query_history.c.id.in_(expired),
        ))


@router.post("/{connection_id}/query", dependencies=write)
async def run_saved_query(connection_id: UUID, request: Request, owner: WriteOwner, response: Response) -> sql.QueryResult:
    query_request = await parse_input(request, sql.QueryInput)
    config = await run_in_threadpool(store.get_connection, owner, connection_id)
    dataset = await run_in_threadpool(sql.run_query, config, query_request)
    await run_in_threadpool(save_query_history, owner, connection_id, query_request.query)
    no_store(response)
    return dataset


@router.post("/{connection_id}/import", status_code=201, dependencies=write)
async def import_dataset(connection_id: UUID, request: Request, owner: WriteOwner, response: Response) -> SavedDataset:
    selection = await parse_input(request, sql.TableSelection)
    config = await run_in_threadpool(store.get_connection, owner, connection_id)
    dataset = await run_in_threadpool(sql.read_dataset, config, selection)
    no_store(response)
    return await run_in_threadpool(
        store.save_source_dataset, owner, uuid4(), connection_id, selection.model_dump(), dataset,
    )


@router.post("/imports/{dataset_id}/refresh", dependencies=write)
async def refresh(dataset_id: UUID, owner: WriteOwner, response: Response) -> SavedDataset:
    connection_id, saved_selection = await run_in_threadpool(store.get_source, owner, dataset_id)
    config = await run_in_threadpool(store.get_connection, owner, connection_id)
    selection = sql.TableSelection.model_validate(saved_selection)
    dataset = await run_in_threadpool(sql.read_dataset, config, selection)
    no_store(response)
    return await run_in_threadpool(
        store.save_source_dataset, owner, dataset_id, connection_id, saved_selection, dataset, refresh=True,
    )
