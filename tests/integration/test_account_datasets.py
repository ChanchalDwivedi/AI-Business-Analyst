import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, insert, inspect, select
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app import external_connection_store as store
from app.account_schemas import Dataset
from app.db import datasets as dataset_storage, session
from app.db.accounts import accounts
from app.db.datasets import datasets as dataset_table
from app.db.external_connections import connections
from app.errors import ApiError
from app.external_sql import ConnectionInput, TableSelection
from app.main import create_app
from app.routes import datasets

CONFIG = Path(__file__).resolve().parents[2] / "apps" / "api" / "alembic.ini"
ENDPOINT = "/api/v1/datasets"
WRITE = {"X-Analyst-Write": "1"}


def test_guest_cannot_read_or_save_datasets():
    path = f"{ENDPOINT}/{uuid4()}"
    with TestClient(create_app()) as guest:
        assert guest.get(ENDPOINT).status_code == 401
        assert guest.get(path).status_code == 401
        assert guest.get(f"{path}/versions").status_code == 401
        assert guest.get(f"{path}/lineage").status_code == 401
        assert guest.put(f"{path}/lineage", headers=WRITE, json={}).status_code == 401
        assert guest.get(f"{path}/versions/{uuid4()}").status_code == 401
        assert guest.put(path, headers=WRITE, json={}).status_code == 401
        assert guest.delete(path, headers=WRITE).status_code == 401


@pytest.fixture
def datasets_database(monkeypatch):
    database = os.getenv("TEST_DATABASE_URL")
    if not database:
        pytest.skip("Set TEST_DATABASE_URL to test account datasets on PostgreSQL.")
    url = make_url(database)
    schema = f"dataset_test_{uuid4().hex}"
    admin = create_engine(url)
    engine = create_engine(url.update_query_dict({"options": f"-csearch_path={schema}"}))
    config = Config(str(CONFIG))
    monkeypatch.setattr(session, "_engine", engine)
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "true")
    try:
        with admin.begin() as connection:
            connection.execute(CreateSchema(schema))
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        yield engine, config
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True, if_exists=True))
        admin.dispose()


def test_unified_dataset_lineage(datasets_database):
    ids = [str(uuid4()) for _ in range(3)]
    left, right, output = (f"{ENDPOINT}/{value}" for value in ids)
    path = f"{output}/lineage"
    dataset = {"name": "Combined", "columns": ["ID"], "rows": [["1"]]}
    payload = {"dataset": dataset, "sources": ids[:2], "steps": [{"kind": "inner", "leftKey": "ID", "rightKey": "ID"}]}
    with (
        TestClient(create_app(), base_url="https://testserver") as owner,
        TestClient(create_app(), base_url="https://testserver") as other,
    ):
        for client, email in ((owner, "lineage@example.test"), (other, "other-lineage@example.test")):
            assert client.post("/api/v1/account/register", headers=WRITE, json={
                "email": email, "password": "fixture-password",
            }).status_code == 201
        assert owner.put(left, headers=WRITE, json=dataset).status_code == 200
        assert other.put(right, headers=WRITE, json=dataset).status_code == 200
        assert owner.put(path, headers=WRITE, json=payload).status_code == 404
        assert owner.get(output).status_code == 404
        assert owner.put(right, headers=WRITE, json=dataset).status_code == 200
        saved = owner.put(path, headers=WRITE, json=payload)
        assert saved.status_code == 200, saved.text
        assert owner.get(path).json() == {key: payload[key] for key in ("sources", "steps")}
        assert other.get(path).status_code == 404
        assert owner.put(path, headers=WRITE, json={**payload, "sources": [ids[0], ids[2]]}).status_code == 422
        assert owner.put(f"{left}/lineage", headers=WRITE, json={**payload, "sources": [ids[1], ids[2]]}).status_code == 422
        assert owner.delete(right, headers=WRITE).status_code == 204
        assert owner.get(path).status_code == 200
        assert owner.put(path, headers=WRITE, json=payload).status_code == 404
        assert owner.get(output).json() == dataset


def test_private_dataset_storage_ownership_validation_and_quota(datasets_database, monkeypatch):
    monkeypatch.setattr(dataset_storage, "MAX_SAVED_DATASETS", 1)
    base = create_app()
    data = {"name": "sales.xlsx", "columns": ["Region", "Sales"], "rows": [["North", "12"]]}
    dataset_id = str(uuid4())
    path = f"{ENDPOINT}/{dataset_id}"
    with (
        TestClient(base, base_url="https://testserver") as owner,
        TestClient(base, base_url="https://testserver") as other,
    ):
        for client, email in ((owner, "owner@example.test"), (other, "other@example.test")):
            registered = client.post("/api/v1/account/register", headers=WRITE, json={
                "email": email, "password": "fixture-password",
            })
            assert registered.status_code == 201, registered.text

        wrong_owner = {**WRITE, "X-Analyst-Account": "other%40example.test"}
        assert owner.put(path, headers=wrong_owner, json=data).status_code == 409
        assert owner.put(path, json=data).status_code == 403
        assert owner.put(path, headers=WRITE, json={**data, "rows": [["bad"]]}).status_code == 422
        assert owner.put(path, headers=WRITE, json={**data, "rows": [["a\0", "12"]]}).status_code == 422
        monkeypatch.setattr(datasets, "MAX_DATASET_BYTES", 32)
        assert owner.put(path, headers=WRITE, json=data).status_code == 413
        monkeypatch.setattr(datasets, "MAX_DATASET_BYTES", 3 * 1024 * 1024)

        saved = owner.put(path, headers=WRITE, json=data)
        assert saved.status_code == 200, saved.text
        summary = {"id": dataset_id, "name": data["name"], "row_count": 1}
        assert saved.json() == summary
        assert saved.headers["Cache-Control"] == "no-store"
        assert owner.get(path).json() == data
        assert owner.get(ENDPOINT).json() == [summary]
        assert other.get(ENDPOINT).json() == []
        assert other.get(path).status_code == 404
        assert other.delete(path, headers=WRITE).status_code == 404

        assert owner.put(f"{ENDPOINT}/{uuid4()}", headers=WRITE, json=data).status_code == 409
        updated = {**data, "rows": [["North", "12"], ["South", "23"]]}
        tagged = {**WRITE, "X-Analyst-Version-Label": "Cleaned%20rows"}
        assert owner.put(path, headers=tagged, json=updated).json() == {**summary, "row_count": 2}
        assert owner.put(path, headers=tagged, json=updated).status_code == 200
        assert owner.get(path).json() == updated
        versions = owner.get(f"{path}/versions").json()
        assert [version["label"] for version in versions] == ["Cleaned rows", "Original dataset"]
        original_path = f'{path}/versions/{versions[1]["id"]}'
        assert owner.get(original_path).json() == data
        assert other.get(f"{path}/versions").status_code == 404
        assert other.get(original_path).status_code == 404
        assert owner.put(path, headers={**WRITE, "X-Analyst-Version-Label": "Restored"}, json=data).status_code == 200
        assert owner.get(f"{path}/versions").json()[0]["label"] == "Restored"
        assert owner.delete(path, headers=WRITE).status_code == 204
        assert owner.get(ENDPOINT).json() == []
        assert owner.get(original_path).status_code == 404


def test_dataset_migration_downgrades_and_upgrades(datasets_database):
    engine, config = datasets_database
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "0004_workspaces")
        assert not inspect(connection).has_table("account_datasets")
        command.upgrade(config, "head")
        assert inspect(connection).has_table("account_datasets")
        assert inspect(connection).has_table("account_dataset_versions")


def test_external_connections_encrypt_secrets_and_scope_refresh(datasets_database, monkeypatch):
    engine, _ = datasets_database
    key = Fernet.generate_key().decode()
    monkeypatch.setenv("EXTERNAL_SQL_SECRET_KEY", key)
    monkeypatch.setattr(store, "MAX_CONNECTIONS", 1)
    monkeypatch.setattr(dataset_storage, "MAX_SAVED_DATASETS", 1)
    owner, other, connection_id, dataset_id = (uuid4() for _ in range(4))
    with engine.begin() as connection:
        connection.execute(insert(accounts), [
            {"id": owner, "email": "owner@example.test", "password_hash": "fixture"},
            {"id": other, "email": "other@example.test", "password_hash": "fixture"},
        ])
    config = ConnectionInput(
        name="Reporting", engine="postgresql", host="localhost", port=5432,
        database="reporting", username="readonly", password="external-test-password",
    )
    selected = TableSelection(schema_name="public", table="sales", columns=["Amount"], limit=5).model_dump()
    snapshot = Dataset(name="sales", columns=["Amount"], rows=[["8"]])
    changed = Dataset(name="sales", columns=["Amount"], rows=[["9"], ["10"]])

    summary = store.save_connection(owner, connection_id, config)
    assert summary == {"id": connection_id, **config.model_dump(exclude={"password"})}
    assert store.list_connections(owner) == [summary]
    assert store.list_connections(other) == []
    with engine.connect() as connection:
        encrypted = connection.scalar(select(connections.c.encrypted_password))
    assert b"external-test-password" not in encrypted
    assert store.get_connection(owner, connection_id).password.get_secret_value() == "external-test-password"

    with pytest.raises(ApiError, match="connection not found"):
        store.get_connection(other, connection_id)
    with pytest.raises(ApiError, match="connection not found"):
        store.delete_connection(other, connection_id)
    monkeypatch.setenv("EXTERNAL_SQL_SECRET_KEY", Fernet.generate_key().decode())
    with pytest.raises(ApiError, match="could not be opened"):
        store.get_connection(owner, connection_id)
    monkeypatch.setenv("EXTERNAL_SQL_SECRET_KEY", key)
    with pytest.raises(ApiError, match="account limit"):
        store.save_connection(owner, uuid4(), config)

    assert store.save_source_dataset(owner, dataset_id, connection_id, selected, snapshot).row_count == 1
    assert store.get_source(owner, dataset_id) == (connection_id, selected)
    assert store.list_sources(owner) == [{"id": dataset_id, "name": snapshot.name, "connection_id": connection_id}]
    assert store.list_sources(other) == []
    with pytest.raises(ApiError, match="connection not found"):
        store.save_source_dataset(other, uuid4(), connection_id, selected, snapshot)
    with pytest.raises(ApiError, match="account limit"):
        store.save_source_dataset(owner, uuid4(), connection_id, selected, snapshot)
    assert store.save_source_dataset(owner, dataset_id, connection_id, selected, changed, refresh=True).row_count == 2
    with pytest.raises(ApiError, match="no longer linked"):
        store.save_source_dataset(owner, dataset_id, connection_id, {**selected, "limit": 10}, changed, refresh=True)

    with engine.begin() as connection:
        connection.execute(delete(dataset_table).where(dataset_table.c.account_id == owner, dataset_table.c.id == dataset_id))
    with pytest.raises(ApiError, match="no longer linked"):
        store.save_source_dataset(owner, dataset_id, connection_id, selected, snapshot, refresh=True)
    store.save_source_dataset(owner, dataset_id, connection_id, selected, snapshot)
    store.delete_connection(owner, connection_id)
    assert store.list_sources(owner) == []
    with engine.connect() as connection:
        assert connection.scalar(select(dataset_table.c.rows)) == [["8"]]
    assert store.list_connections(owner) == []


def test_external_postgres_import_and_refresh(datasets_database, monkeypatch):
    engine, _ = datasets_database
    if engine.url.host != "127.0.0.1":
        pytest.skip("The external SQL integration test uses a literal loopback server.")
    monkeypatch.setenv("EXTERNAL_SQL_SECRET_KEY", Fernet.generate_key().decode())
    target = f"{engine.url.host}:{engine.url.port or 5432}"
    monkeypatch.setenv("EXTERNAL_SQL_ALLOWED_TARGETS", target)
    monkeypatch.setenv("EXTERNAL_SQL_ALLOW_PLAINTEXT", target)
    role = f"external_reader_{uuid4().hex}"
    password = uuid4().hex
    with engine.begin() as connection:
        can_create_role = connection.exec_driver_sql(
            "SELECT rolsuper OR rolcreaterole FROM pg_catalog.pg_roles WHERE rolname = current_user"
        ).scalar_one()
        if not can_create_role:
            pytest.skip("The PostgreSQL test account needs permission to provision a read-only fixture role.")
        schema_name = connection.exec_driver_sql("SELECT current_schema()").scalar_one()
        schema = connection.dialect.identifier_preparer.quote_identifier(schema_name)
        connection.exec_driver_sql("CREATE TABLE sales (amount integer, region text)")
        connection.exec_driver_sql("INSERT INTO sales VALUES (8, 'North')")
        connection.exec_driver_sql("CREATE VIEW sales_view AS SELECT amount FROM sales")
        # The generated role and password contain only known-safe ASCII.
        connection.exec_driver_sql(f"CREATE ROLE {role} LOGIN PASSWORD '{password}'")
        connection.exec_driver_sql(f"GRANT USAGE ON SCHEMA {schema} TO {role}")
        connection.exec_driver_sql(f"GRANT SELECT ON sales, sales_view TO {role}")
    try:
        base = "/api/v1/external-connections"
        connection_id = str(uuid4())
        path = f"{base}/{connection_id}"
        config = {
            "name": "Reporting", "engine": "postgresql", "host": engine.url.host,
            "port": engine.url.port or 5432, "database": engine.url.database,
            "username": role, "password": password,
        }
        selection = {"schema_name": schema_name, "table": "sales", "columns": ["amount"], "limit": 5}
        with TestClient(create_app(), base_url="https://testserver") as client:
            assert client.get(base).status_code == 401
            assert client.post("/api/v1/account/register", headers=WRITE, json={
                "email": "sql@example.test", "password": "fixture-password",
            }).status_code == 201
            tested = client.post(f"{base}/test", headers=WRITE, json=config)
            assert tested.json() == {"ok": True}, tested.text
            saved = client.put(path, headers=WRITE, json=config)
            assert saved.status_code == 200, saved.text
            assert "password" not in saved.json()
            discovered = client.post(f"{path}/discover", headers=WRITE)
            assert discovered.status_code == 200, discovered.text
            assert [(row["name"], row["kind"]) for row in discovered.json()] == [("sales", "table"), ("sales_view", "view")]
            previewed = client.post(f"{path}/preview", headers=WRITE, json=selection)
            assert previewed.status_code == 200, previewed.text
            assert previewed.json()["rows"] == [["8"]]
            imported = client.post(f"{path}/import", headers=WRITE, json=selection)
            assert imported.status_code == 201, imported.text
            dataset_id = imported.json()["id"]
            snapshot_path = f"{ENDPOINT}/{dataset_id}"
            semantic = {
                "domain": "finance", "classification": "transactions",
                "fields": [{"name": "amount", "kind": "number", "role": "measure", "semantic": "Order amount", "unit": "USD"}],
            }
            snapshot = client.get(snapshot_path).json()
            assert client.put(snapshot_path, headers=WRITE, json={**snapshot, "semantic": semantic}).status_code == 200
            history = client.get(f"{snapshot_path}/versions").json()
            assert client.get(f"{snapshot_path}/versions/{history[0]['id']}").json()["semantic"] == semantic
            assert client.get(f"{base}/imports").json()[0]["id"] == dataset_id
            with engine.begin() as connection:
                connection.exec_driver_sql("UPDATE sales SET amount = 9")
            refresh = f"{base}/imports/{dataset_id}/refresh"
            assert client.post(refresh, headers=WRITE).status_code == 200
            dataset = client.get(f"{ENDPOINT}/{dataset_id}").json()
            assert dataset["columns"] == ["amount"]
            assert dataset["rows"] == [["9"]]
            assert dataset["semantic"] == semantic
            assert client.delete(path, headers=WRITE).status_code == 204
            assert client.post(refresh, headers=WRITE).status_code == 404
            assert client.get(f"{ENDPOINT}/{dataset_id}").json() == dataset
    finally:
        with engine.begin() as connection:
            connection.exec_driver_sql(f"REVOKE SELECT ON sales, sales_view FROM {role}")
            connection.exec_driver_sql(f"REVOKE USAGE ON SCHEMA {schema} FROM {role}")
            connection.exec_driver_sql(f"DROP ROLE {role}")
