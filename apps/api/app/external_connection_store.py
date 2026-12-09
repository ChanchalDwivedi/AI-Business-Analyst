import json
import os
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert

from app.account_schemas import Dataset
from app.db.datasets import SavedDataset, datasets, lock_account_for_writes, upsert_dataset_in_transaction
from app.db.external_connections import connections, dataset_sources
from app.db.session import get_engine
from app.errors import ApiError
from app.external_sql import ConnectionInput

MAX_CONNECTIONS = 10
PUBLIC_FIELDS = (
    connections.c.id, connections.c.name, connections.c.engine, connections.c.host, connections.c.port,
    connections.c.database, connections.c.username,
)


def cipher() -> Fernet:
    try:
        return Fernet(os.environ["EXTERNAL_SQL_SECRET_KEY"].encode("ascii"))
    except (KeyError, ValueError):
        raise ApiError(503, "connection_key_unavailable", "The server needs a valid external SQL encryption key.") from None


def credential_scope(account_id: UUID, connection_id: UUID, config) -> list:
    return [str(account_id), str(connection_id), *(config[column.name] for column in PUBLIC_FIELDS[2:])]


def connection_missing() -> ApiError:
    return ApiError(404, "not_found", "Database connection not found.")


def source_missing() -> ApiError:
    return ApiError(404, "not_found", "The imported dataset is no longer linked to a database connection.")


def list_connections(account_id: UUID) -> list[dict]:
    with get_engine().connect() as connection:
        rows = connection.execute(select(*PUBLIC_FIELDS)
            .where(connections.c.account_id == account_id)
            .order_by(connections.c.name, connections.c.id)).mappings().all()
    return [dict(row) for row in rows]


def save_connection(account_id: UUID, connection_id: UUID, config: ConnectionInput) -> dict:
    fields = config.model_dump(exclude={"password"})
    encrypted = cipher().encrypt(json.dumps({
        "scope": credential_scope(account_id, connection_id, fields),
        "password": config.password.get_secret_value(),
    }).encode())
    with get_engine().begin() as connection:
        lock_account_for_writes(connection, account_id)
        owned = connections.c.account_id == account_id
        exists = connection.scalar(select(connections.c.id).where(owned, connections.c.id == connection_id)) is not None
        if not exists and connection.scalar(select(func.count()).select_from(connections).where(owned)) >= MAX_CONNECTIONS:
            raise ApiError(409, "connection_limit", f"Delete a connection before adding another. The account limit is {MAX_CONNECTIONS}.")
        statement = insert(connections).values(
            account_id=account_id, id=connection_id, **fields, encrypted_password=encrypted,
        )
        row = connection.execute(statement.on_conflict_do_update(
            index_elements=[connections.c.account_id, connections.c.id],
            set_={**fields, "encrypted_password": encrypted},
        ).returning(*PUBLIC_FIELDS)).mappings().one()
    return dict(row)


def get_connection(account_id: UUID, connection_id: UUID) -> ConnectionInput:
    with get_engine().connect() as connection:
        row = connection.execute(select(*PUBLIC_FIELDS, connections.c.encrypted_password).where(
            connections.c.account_id == account_id, connections.c.id == connection_id,
        )).mappings().one_or_none()
    if row is None:
        raise connection_missing()
    try:
        payload = json.loads(cipher().decrypt(row["encrypted_password"]))
        if payload["scope"] != credential_scope(account_id, connection_id, row):
            raise InvalidToken
    except (InvalidToken, ValueError, KeyError, TypeError):
        raise ApiError(503, "connection_key_unavailable", "Saved credentials could not be opened. Check the server encryption key or save new credentials.") from None
    return ConnectionInput(**{column.name: row[column.name] for column in PUBLIC_FIELDS[1:]}, password=payload["password"])


def delete_connection(account_id: UUID, connection_id: UUID) -> None:
    with get_engine().begin() as connection:
        lock_account_for_writes(connection, account_id)
        removed = connection.scalar(delete(connections).where(
            connections.c.account_id == account_id, connections.c.id == connection_id,
        ).returning(connections.c.id))
        if removed is None:
            raise connection_missing()


def list_sources(account_id: UUID) -> list[dict]:
    with get_engine().connect() as connection:
        rows = connection.execute(select(datasets.c.id, datasets.c.name, dataset_sources.c.connection_id)
            .join(dataset_sources, and_(
                datasets.c.account_id == dataset_sources.c.account_id, datasets.c.id == dataset_sources.c.dataset_id,
            ))
            .where(datasets.c.account_id == account_id)
            .order_by(datasets.c.updated_at.desc(), datasets.c.id)).mappings().all()
    return [dict(row) for row in rows]


def get_source(account_id: UUID, dataset_id: UUID) -> tuple[UUID, dict]:
    with get_engine().connect() as connection:
        row = connection.execute(select(dataset_sources.c.connection_id, dataset_sources.c.selection).where(
            dataset_sources.c.account_id == account_id, dataset_sources.c.dataset_id == dataset_id,
        )).mappings().one_or_none()
    if row is None:
        raise source_missing()
    return row["connection_id"], row["selection"]


def save_source_dataset(
    account_id: UUID, dataset_id: UUID, connection_id: UUID, selection: dict, dataset: Dataset, *, refresh: bool = False,
) -> SavedDataset:
    with get_engine().begin() as connection:
        lock_account_for_writes(connection, account_id)
        if connection.scalar(select(connections.c.id).where(
            connections.c.account_id == account_id, connections.c.id == connection_id,
        )) is None:
            raise source_missing() if refresh else connection_missing()
        if refresh:
            # Lock the snapshot before checking its link so a concurrent delete cannot be undone by upsert.
            snapshot = connection.scalar(select(datasets.c.id).where(
                datasets.c.account_id == account_id, datasets.c.id == dataset_id,
            ).with_for_update())
            source = connection.execute(select(dataset_sources.c.connection_id, dataset_sources.c.selection).where(
                dataset_sources.c.account_id == account_id, dataset_sources.c.dataset_id == dataset_id,
            )).one_or_none()
            if snapshot is None or source is None or source.connection_id != connection_id or source.selection != selection:
                raise source_missing()
        saved = upsert_dataset_in_transaction(
            connection, account_id, dataset_id, dataset, "External SQL refresh" if refresh else "Original SQL import",
        )
        if not refresh:
            connection.execute(insert(dataset_sources).values(
                account_id=account_id, dataset_id=dataset_id, connection_id=connection_id, selection=selection,
            ))
    return saved
