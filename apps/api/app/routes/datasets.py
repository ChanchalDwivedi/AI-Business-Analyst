from typing import Annotated, Literal
from urllib.parse import unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import RowMapping
from starlette.concurrency import run_in_threadpool

from app.account_schemas import Contract, Dataset
from app.db.datasets import (
    DatasetVersion, SavedDataset, dataset_lineages, dataset_versions, datasets, lock_account_for_writes,
    upsert_dataset_in_transaction, version_scope,
)
from app.db.session import get_engine
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import AccountId, current_account, require_browser_write

router = APIRouter(prefix="/datasets", tags=["datasets"])
MAX_DATASET_BYTES = 3 * 1024 * 1024


class JoinStep(Contract):
    kind: Literal["inner", "left", "right", "full", "union"]
    leftKey: str = Field(max_length=120)
    rightKey: str = Field(max_length=120)

    @model_validator(mode="after")
    def validate_keys(self):
        if self.kind != "union" and not (self.leftKey and self.rightKey):
            raise ValueError("Join keys are required.")
        if "\0" in self.leftKey or "\0" in self.rightKey:
            raise ValueError("Join keys cannot contain NUL characters.")
        return self


class Lineage(Contract):
    sources: list[UUID] = Field(min_length=2, max_length=5)
    steps: list[JoinStep] = Field(min_length=1, max_length=4)

    @model_validator(mode="after")
    def validate_recipe(self):
        if len(set(self.sources)) != len(self.sources) or len(self.steps) != len(self.sources) - 1:
            raise ValueError("Use distinct sources and one operation for each additional source.")
        return self


class UnifiedDataset(Lineage):
    dataset: Dataset


@router.get("/{dataset_id}/lineage")
def get_lineage(dataset_id: UUID, account_id: AccountId, response: Response) -> Lineage:
    with get_engine().connect() as connection:
        recipe = connection.scalar(select(dataset_lineages.c.recipe).where(
            dataset_lineages.c.account_id == account_id, dataset_lineages.c.dataset_id == dataset_id,
        ))
    if recipe is None:
        raise ApiError(404, "not_found", "Dataset lineage not found.")
    response.headers["Cache-Control"] = "no-store"
    return Lineage.model_validate(recipe)


def save_unified_dataset(account_id: UUID, dataset_id: UUID, payload: UnifiedDataset) -> SavedDataset:
    with get_engine().begin() as connection:
        lock_account_for_writes(connection, account_id)
        owned = datasets.c.account_id == account_id
        lineage_owned = dataset_lineages.c.account_id == account_id
        # Source snapshots must still exist at commit. Retain the recipe if a source is later deleted.
        source_ids = connection.scalars(select(datasets.c.id).where(
            owned, datasets.c.id.in_(payload.sources),
        ).order_by(datasets.c.id).with_for_update(key_share=True, read=True)).all()
        if len(source_ids) != len(payload.sources):
            raise ApiError(404, "not_found", "A source dataset is unavailable.")
        if dataset_id in payload.sources or connection.scalar(select(dataset_lineages.c.dataset_id).where(
            lineage_owned, dataset_lineages.c.dataset_id.in_(payload.sources),
        ).limit(1)) is not None:
            raise ApiError(422, "validation_error", "Select source datasets that are not unified outputs.")
        existing = connection.scalar(select(datasets.c.id).where(owned, datasets.c.id == dataset_id).with_for_update())
        previous = connection.scalar(select(dataset_lineages.c.recipe).where(
            lineage_owned, dataset_lineages.c.dataset_id == dataset_id,
        ))
        if existing is not None and previous is None:
            raise ApiError(409, "dataset_exists", "Choose a new dataset ID for this unified output.")
        saved = upsert_dataset_in_transaction(connection, account_id, dataset_id, payload.dataset, "Dataset integration")
        statement = insert(dataset_lineages).values(
            account_id=account_id, dataset_id=dataset_id, recipe=payload.model_dump(mode="json", exclude={"dataset"}),
        )
        connection.execute(statement.on_conflict_do_update(
            index_elements=[dataset_lineages.c.account_id, dataset_lineages.c.dataset_id],
            set_={"recipe": statement.excluded.recipe},
        ))
        return saved


@router.put("/{dataset_id}/lineage", dependencies=[Depends(require_browser_write)])
async def put_lineage(
    dataset_id: UUID, request: Request, account_id: AccountId, response: Response,
    account: Annotated[RowMapping | None, Depends(current_account)],
) -> SavedDataset:
    check_expected_account(request, account)
    raw = await read_bounded_body(request, MAX_DATASET_BYTES, "application/json")
    try:
        payload = UnifiedDataset.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "The unified dataset or its recipe could not be validated.") from None
    validate_dataset_text(payload.dataset)
    result = await run_in_threadpool(save_unified_dataset, account_id, dataset_id, payload)
    response.headers["Cache-Control"] = "no-store"
    return result


def check_expected_account(request: Request, account: RowMapping | None) -> None:
    expected = request.headers.get("X-Analyst-Account")
    if expected is not None and (account is None or unquote(expected) != account["email"]):
        raise ApiError(409, "session_changed", "The signed-in account changed. Sign in again to save this dataset.")


def validate_dataset_text(dataset: Dataset) -> None:
    if "\0" in dataset.name or any("\0" in column for column in dataset.columns) or any(
        "\0" in value for row in dataset.rows for value in row
    ):
        raise ApiError(422, "validation_error", "Remove NUL characters from the dataset and try again.")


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


@router.get("/{dataset_id}", response_model_exclude_none=True)
def get_dataset(dataset_id: UUID, account_id: AccountId, response: Response) -> Dataset:
    with get_engine().connect() as connection:
        record = connection.execute(
            select(datasets.c.name, datasets.c.column_names.label("columns"), datasets.c.rows, datasets.c.semantic)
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


@router.get("/{dataset_id}/versions/{version_id}", response_model_exclude_none=True)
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
    check_expected_account(request, account)
    raw = await read_bounded_body(request, MAX_DATASET_BYTES, "application/json")
    try:
        dataset = Dataset.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "The dataset could not be validated.") from None
    validate_dataset_text(dataset)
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
