import ssl

import pytest
from pydantic import ValidationError

from app import external_sql
from app.errors import ApiError


def config(**changes):
    return external_sql.ConnectionInput.model_validate({
        "name": "Example", "engine": "postgresql", "host": "db.example.test",
        "port": 5432, "database": "analytics", "username": "reader", "password": "fixture",
        **changes,
    })


def test_endpoint_must_be_explicitly_allowed(monkeypatch):
    monkeypatch.setenv("EXTERNAL_SQL_ALLOWED_TARGETS", "db.example.test:5433, [::1]:5432")
    monkeypatch.setenv("EXTERNAL_SQL_ALLOW_PLAINTEXT", "[::1]:5432,db.example.test:5433")
    with pytest.raises(ApiError, match="endpoint is not enabled"):
        external_sql.authorized_plaintext(config())
    assert not external_sql.authorized_plaintext(config(port=5433))
    assert external_sql.authorized_plaintext(config(host="::1"))


@pytest.mark.parametrize("value", ["user@db.example.test", "db.example.test:5432", "/tmp/postgres", "db.test,alternate.test"])
def test_requires_a_hostname_or_literal_ip(value):
    with pytest.raises(ValidationError):
        config(host=value)


def test_column_choices_are_unique_and_bounded():
    for params in ({"columns": ["Revenue", "Revenue"]}, {"columns": ["Revenue"], "limit": 3001}):
        with pytest.raises(ValidationError):
            external_sql.TableSelection(schema_name="public", table="orders", **params)


@pytest.mark.parametrize("query", [
    "DELETE FROM orders", "SELECT * FROM orders; DROP TABLE orders", "SELECT * FROM orders -- comment",
    "SELECT * FROM orders /* comment */", "SELECT amount INTO report FROM orders",
    "WITH changed AS (DELETE FROM orders RETURNING *) SELECT * FROM changed",
    "SELECT pg_read_file('/etc/passwd')", "SELECT SLEEP(10)", "SELECT * FROM orders FOR UPDATE",
])
def test_query_editor_rejects_non_read_only_or_unsafe_queries(query):
    with pytest.raises(ValidationError):
        external_sql.QueryInput(query=query)


def test_query_editor_accepts_bounded_select_and_cte():
    assert external_sql.QueryInput(query="WITH recent AS (SELECT id FROM orders) SELECT id FROM recent", limit=3000).limit == 3000
    for values in ({"query": "SELECT 1", "limit": 3001}, {"query": "SELECT 1" * 2001}):
        with pytest.raises(ValidationError):
            external_sql.QueryInput(**values)


def test_query_results_enforce_unique_headers_and_row_shape():
    with pytest.raises(ValidationError):
        external_sql.QueryResult(columns=["total", "total"], rows=[["1", "2"]])
    with pytest.raises(ValidationError):
        external_sql.QueryResult(columns=["total"], rows=[["1", "2"]])
    assert external_sql.QueryResult(columns=["total"], rows=[]).rows == []


def test_run_query_applies_server_limit_and_normalizes_values(monkeypatch):
    class Result:
        def keys(self):
            return ["total"]

        def __iter__(self):
            return iter([(42,), (None,)])

    class Connection:
        def execute(self, statement, params):
            assert "SELECT * FROM (SELECT amount AS total FROM orders) AS analyst_query LIMIT" in str(statement)
            assert params == {"row_limit": 2}
            return Result()

    from contextlib import contextmanager

    @contextmanager
    def read_only(_config):
        yield Connection()

    monkeypatch.setattr(external_sql, "readonly_connection", read_only)
    result = external_sql.run_query(config(), external_sql.QueryInput(query="SELECT amount AS total FROM orders", limit=2))
    assert result.model_dump() == {"name": "SQL query", "columns": ["total"], "rows": [["42"], [""]]}


def test_mysql_requires_verified_tls_by_default(monkeypatch):
    import pymysql

    monkeypatch.setenv("EXTERNAL_SQL_ALLOWED_TARGETS", "db.example.test:3306")
    captured = {}

    def capture(**params):
        captured.update(params)
        raise OSError

    monkeypatch.setattr(pymysql, "connect", capture)
    with pytest.raises(ApiError, match="Check the connection, TLS and read permissions"):
        external_sql.test_connection(config(engine="mysql", port=3306))
    assert captured["ssl"].check_hostname
    assert captured["ssl"].verify_mode == ssl.CERT_REQUIRED
    assert not captured["ssl_disabled"]
    assert not captured["local_infile"]
