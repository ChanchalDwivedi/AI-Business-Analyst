from datetime import UTC, datetime
from typing import Annotated
from urllib.parse import unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field, ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool

from app.account_schemas import Contract, Dataset
from app.db.accounts import accounts
from app.db.datasets import datasets
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/datasets", tags=["datasets"])
MAX_DATASET_BYTES = 3 * 1024 * 1024
MAX_SAVED_DATASETS = 20


class SavedDataset(Contract):
    id: UUID
    name: str
    row_count: int = Field(ge=1)


@router.get("")
def list_datasets(account_id: AccountId, response: Response) -> list[SavedDataset]:
    with get_engine().connect() as connection:
        records = connection.execute(
            select(datasets.c.id, datasets.c.name, datasets.c.row_count)
            .where(datasets.c.account_id == account_id)
            .order_by(datasets.c.updated_at.desc(), datasets.c.id)
        ).mappings().all()
    response.headers["Cache-Control"] = "no-store"
    return [SavedDataset(**record) for record in records]


@router.get("/{dataset_id}")
def get_dataset(dataset_id: UUID, account_id: AccountId, response: Response) -> Dataset:
    with get_engine().connect() as connection:
        record = connection.execute(
            select(datasets.c.name, datasets.c.column_names.label("columns"), datasets.c.rows)
            .where(datasets.c.account_id == account_id, datasets.c.id == dataset_id)
        ).mappings().one_or_none()
    if record is None:
        raise ApiError(404, "not_found", "Dataset not found.")
    response.headers["Cache-Control"] = "no-store"
    return Dataset.model_validate(record)


def upsert_dataset(account_id: UUID, dataset_id: UUID, dataset: Dataset) -> SavedDataset:
    with get_engine().begin() as connection:
        # Serialize saves per account so concurrent new datasets cannot exceed the quota.
        account_exists = connection.scalar(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update())
        if account_exists is None:
            raise ApiError(401, "authentication_required", "Sign in to continue.")
        owned = datasets.c.account_id == account_id
        exists = connection.scalar(select(datasets.c.id).where(owned, datasets.c.id == dataset_id)) is not None
        if not exists and connection.scalar(select(func.count()).select_from(datasets).where(owned)) >= MAX_SAVED_DATASETS:
            raise ApiError(409, "dataset_limit", f"Delete a saved dataset before adding another. The account limit is {MAX_SAVED_DATASETS}.")

        statement = insert(datasets).values(
            account_id=account_id, id=dataset_id, name=dataset.name,
            column_names=dataset.columns, rows=dataset.rows, updated_at=datetime.now(UTC),
        )
        record = connection.execute(statement.on_conflict_do_update(
            index_elements=[datasets.c.account_id, datasets.c.id],
            set_={
                "name": statement.excluded.name, "column_names": statement.excluded.column_names,
                "rows": statement.excluded.rows, "updated_at": statement.excluded.updated_at,
            },
        ).returning(datasets.c.id, datasets.c.name, datasets.c.row_count)).mappings().one()
    return SavedDataset(**record)


@router.put("/{dataset_id}", dependencies=[Depends(require_browser_write)])
async def save_dataset(
    dataset_id: UUID, request: Request, account_id: AccountId, response: Response,
    account: Annotated[RowMapping | None, Depends(current_account)],
) -> SavedDataset:
    expected = request.headers.get("X-Analyst-Account")
    if expected is not None and (account is None or unquote(expected) != account["email"]):
        raise ApiError(409, "session_changed", "The signed-in account changed. Sign in again to save this dataset.")
    raw = await read_bounded_body(request, MAX_DATASET_BYTES, "application/json")
    try:
        dataset = Dataset.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "The dataset could not be validated.") from None
    if "\0" in dataset.name or any("\0" in column for column in dataset.columns) or any(
        "\0" in value for row in dataset.rows for value in row
    ):
        raise ApiError(422, "validation_error", "Remove NUL characters from the dataset and try again.")
    result = await run_in_threadpool(upsert_dataset, account_id, dataset_id, dataset)
    response.headers["Cache-Control"] = "no-store"
    return result


@router.delete("/{dataset_id}", status_code=204, dependencies=[Depends(require_browser_write)])
def remove_dataset(dataset_id: UUID, account_id: AccountId) -> Response:
    with get_engine().begin() as connection:
        removed = connection.scalar(
            delete(datasets).where(datasets.c.account_id == account_id, datasets.c.id == dataset_id)
            .returning(datasets.c.id)
        )
    if removed is None:
        raise ApiError(404, "not_found", "Dataset not found.")
    return Response(status_code=204, headers={"Cache-Control": "no-store"})
