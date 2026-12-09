from datetime import UTC, datetime
from uuid import UUID, uuid4

from pydantic import Field
from sqlalchemy import Boolean, CheckConstraint, Column, Computed, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Table, Uuid, delete, func, select
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.engine import Connection

from app.account_schemas import Contract, Dataset
from app.db.accounts import accounts
from app.db.base import Base
from app.errors import ApiError

MAX_SAVED_DATASETS = 20
MAX_RECENT_VERSIONS = 19

datasets = Table(
    "account_datasets", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("name", String(255), nullable=False),
    Column("column_names", JSONB, nullable=False),
    Column("semantic", JSONB(none_as_null=True)),
    Column("rows", JSONB, nullable=False),
    Column("row_count", Integer, Computed("jsonb_array_length(rows)", persisted=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("char_length(name) > 0", name="ck_account_datasets_name"),
    CheckConstraint("jsonb_array_length(column_names) BETWEEN 1 AND 30", name="ck_account_datasets_columns"),
    CheckConstraint("row_count BETWEEN 1 AND 3000", name="ck_account_datasets_rows"),
)

dataset_versions = Table(
    "account_dataset_versions", Base.metadata,
    Column("account_id", Uuid, primary_key=True),
    Column("dataset_id", Uuid, primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("label", String(200), nullable=False),
    Column("snapshot", JSONB, nullable=False),
    Column("original", Boolean, nullable=False),
    ForeignKeyConstraint(
        ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"], ondelete="CASCADE",
    ),
    Index("ix_dataset_versions_history", "account_id", "dataset_id", "created_at", "id"),
)

dataset_lineages = Table(
    "account_dataset_lineages", Base.metadata,
    Column("account_id", Uuid, primary_key=True),
    Column("dataset_id", Uuid, primary_key=True),
    Column("recipe", JSONB, nullable=False),
    ForeignKeyConstraint(
        ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"], ondelete="CASCADE",
    ),
)


def version_scope(account_id: UUID, dataset_id: UUID):
    return (dataset_versions.c.account_id == account_id, dataset_versions.c.dataset_id == dataset_id)


def record_version(connection: Connection, account_id: UUID, dataset_id: UUID, dataset: Dataset, label: str, original: bool) -> None:
    connection.execute(dataset_versions.insert().values(
        account_id=account_id, dataset_id=dataset_id, id=uuid4(), created_at=datetime.now(UTC),
        label=label, snapshot=dataset.model_dump(mode="json"), original=original,
    ))
    if not original:
        recent = version_scope(account_id, dataset_id) + (dataset_versions.c.original.is_(False),)
        expired = select(dataset_versions.c.id).where(*recent).order_by(
            dataset_versions.c.created_at.desc(), dataset_versions.c.id.desc(),
        ).offset(MAX_RECENT_VERSIONS)
        connection.execute(delete(dataset_versions).where(*recent, dataset_versions.c.id.in_(expired)))


class DatasetVersion(Contract):
    id: UUID
    created_at: datetime
    label: str


class SavedDataset(Contract):
    id: UUID
    name: str
    row_count: int = Field(ge=1)


def lock_account_for_writes(connection: Connection, account_id: UUID) -> None:
    # Serialize quota checks and linked writes for the same account.
    account_exists = connection.scalar(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update())
    if account_exists is None:
        raise ApiError(401, "authentication_required", "Sign in to continue.")


def upsert_dataset_in_transaction(
    connection: Connection, account_id: UUID, dataset_id: UUID, dataset: Dataset, label: str | None = None,
) -> SavedDataset:
    owned = datasets.c.account_id == account_id
    prior = connection.execute(select(datasets.c.name, datasets.c.column_names.label("columns"), datasets.c.rows, datasets.c.semantic)
        .where(owned, datasets.c.id == dataset_id).with_for_update()).mappings().one_or_none()
    exists = prior is not None
    if prior and prior["semantic"] and "semantic" not in dataset.model_fields_set and prior["columns"] == dataset.columns:
        dataset = Dataset.model_validate({**dataset.model_dump(), "semantic": prior["semantic"]})
    if not exists and connection.scalar(select(func.count()).select_from(datasets).where(owned)) >= MAX_SAVED_DATASETS:
        raise ApiError(409, "dataset_limit", f"Delete a saved dataset before adding another. The account limit is {MAX_SAVED_DATASETS}.")

    statement = insert(datasets).values(
        account_id=account_id, id=dataset_id, name=dataset.name,
        column_names=dataset.columns, rows=dataset.rows, updated_at=datetime.now(UTC),
        semantic=dataset.semantic.model_dump(mode="json") if dataset.semantic else None,
    )
    record = connection.execute(statement.on_conflict_do_update(
        index_elements=[datasets.c.account_id, datasets.c.id],
        set_={
            "name": statement.excluded.name, "column_names": statement.excluded.column_names,
            "rows": statement.excluded.rows, "updated_at": statement.excluded.updated_at,
            "semantic": statement.excluded.semantic,
        },
    ).returning(datasets.c.id, datasets.c.name, datasets.c.row_count)).mappings().one()
    if not exists or Dataset.model_validate(prior) != dataset:
        record_version(connection, account_id, dataset_id, dataset, label or ("Dataset updated" if exists else "Original dataset"), not exists)
    return SavedDataset(**record)
