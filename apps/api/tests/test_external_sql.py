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
