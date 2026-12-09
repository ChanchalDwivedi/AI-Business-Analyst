import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app.db import session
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


def test_private_dataset_storage_ownership_validation_and_quota(datasets_database, monkeypatch):
    monkeypatch.setattr(datasets, "MAX_SAVED_DATASETS", 1)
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
        assert owner.put(path, headers=WRITE, json=updated).json() == {**summary, "row_count": 2}
        assert owner.get(path).json() == updated
        assert owner.delete(path, headers=WRITE).status_code == 204
        assert owner.get(ENDPOINT).json() == []


def test_dataset_migration_downgrades_and_upgrades(datasets_database):
    engine, config = datasets_database
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "0004_workspaces")
        assert not inspect(connection).has_table("account_datasets")
        command.upgrade(config, "head")
        assert inspect(connection).has_table("account_datasets")
