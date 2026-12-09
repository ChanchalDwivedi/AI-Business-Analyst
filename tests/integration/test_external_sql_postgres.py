import os
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app import external_sql


def test_postgres_external_read_round_trip(monkeypatch):
    database_url = os.getenv("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Requires the dedicated PostgreSQL test database.")
    url = make_url(database_url)
    if url.host not in {"127.0.0.1", "::1"}:
        pytest.skip("External import smoke test requires a loopback PostgreSQL target.")
    schema = f"import_{uuid4().hex}"
    endpoint = external_sql.target_key(url.host, url.port or 5432)
    monkeypatch.setenv("EXTERNAL_SQL_ALLOWED_TARGETS", endpoint)
    monkeypatch.setenv("EXTERNAL_SQL_ALLOW_PLAINTEXT", endpoint)
    connection = external_sql.ConnectionInput(
        name="Test", engine="postgresql", host=url.host, port=url.port or 5432,
        database=url.database, username=url.username, password=url.password,
    )
    engine = create_engine(url)
    try:
        with engine.begin() as db:
            db.execute(text(f'CREATE SCHEMA "{schema}"'))
            db.execute(text(f'CREATE TABLE "{schema}"."Sales report" ("Amount %" numeric, "Region name" text)'))
            db.execute(text(f"""INSERT INTO "{schema}"."Sales report" VALUES (42.5, 'North'), (8, NULL)"""))
            db.execute(text(f'CREATE VIEW "{schema}"."Totals view" AS SELECT * FROM "{schema}"."Sales report"'))
        external_sql.test_connection(connection)
        assert {
            (item["name"], item["kind"]) for item in external_sql.discover(connection) if item["schema_name"] == schema
        } == {("Sales report", "table"), ("Totals view", "view")}
        with external_sql.readonly_connection(connection) as db:
            assert db.exec_driver_sql("SHOW transaction_read_only").scalar_one() == "on"
        selection = external_sql.TableSelection(
            schema_name=schema, table="Totals view", columns=["Region name", "Amount %"], limit=20,
        )
        expected = [["North", "42.5"], ["", "8"]]
        assert sorted(external_sql.preview_dataset(connection, selection)["rows"]) == sorted(expected)
        assert sorted(external_sql.read_dataset(connection, selection).rows) == sorted(expected)
    finally:
        with engine.begin() as db:
            db.execute(text(f'DROP VIEW IF EXISTS "{schema}"."Totals view"'))
            db.execute(text(f'DROP TABLE IF EXISTS "{schema}"."Sales report"'))
            db.execute(text(f'DROP SCHEMA IF EXISTS "{schema}"'))
        engine.dispose()
