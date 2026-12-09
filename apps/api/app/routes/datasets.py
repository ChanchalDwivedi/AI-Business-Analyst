from typing import Annotated
from urllib.parse import unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool

from app.account_schemas import Dataset
from app.db.datasets import (
    DatasetVersion, SavedDataset, dataset_versions, datasets, lock_account_for_writes,
    upsert_dataset_in_transaction, version_scope,
)
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/datasets", tags=["datasets"])
MAX_DATASET_BYTES = 3 * 1024 * 1024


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


@router.get("/{dataset_id}/versions")
def list_versions(dataset_id: UUID, account_id: AccountId, response: Response) -> list[DatasetVersion]:
    with get_engine().connect() as connection:
        versions = connection.execute(select(dataset_versions.c.id, dataset_versions.c.created_at, dataset_versions.c.label)
            .where(*version_scope(account_id, dataset_id))
            .order_by(dataset_versions.c.created_at.desc(), dataset_versions.c.id.desc())).mappings().all()
    if not versions:
        raise ApiError(404, "not_found", "Dataset not found.")
    response.headers["Cache-Control"] = "no-store"
    return [DatasetVersion.model_validate(version) for version in versions]


@router.get("/{dataset_id}/versions/{version_id}")
def get_version(dataset_id: UUID, version_id: UUID, account_id: AccountId, response: Response) -> Dataset:
    with get_engine().connect() as connection:
        snapshot = connection.scalar(select(dataset_versions.c.snapshot)
            .where(*version_scope(account_id, dataset_id), dataset_versions.c.id == version_id))
    if snapshot is None:
        raise ApiError(404, "not_found", "Dataset version not found.")
    response.headers["Cache-Control"] = "no-store"
    return Dataset.model_validate(snapshot)


def upsert_dataset(account_id: UUID, dataset_id: UUID, dataset: Dataset, label: str | None = None) -> SavedDataset:
    with get_engine().begin() as connection:
        lock_account_for_writes(connection, account_id)
        return upsert_dataset_in_transaction(connection, account_id, dataset_id, dataset, label)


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
    label = unquote(request.headers.get("X-Analyst-Version-Label", "")).strip() or None
    if label is not None and (len(label) > 200 or any(not character.isprintable() for character in label)):
        raise ApiError(422, "validation_error", "Use a version label of up to 200 printable characters.")
    result = await run_in_threadpool(upsert_dataset, account_id, dataset_id, dataset, label)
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
