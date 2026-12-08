import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

ALEMBIC_CONFIG = Path(__file__).resolve().parents[2] / "apps" / "api" / "alembic.ini"


def test_postgres_upgrade_retry_and_downgrade(monkeypatch: pytest.MonkeyPatch) -> None:
    test_database_url = os.getenv("TEST_DATABASE_URL")
    if not test_database_url:
        pytest.skip("Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.")

    url = make_url(test_database_url)
    schema = f"migration_test_{uuid4().hex}"
    schema_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    monkeypatch.setenv("DATABASE_URL", schema_url.render_as_string(hide_password=False))
    config = Config(str(ALEMBIC_CONFIG))
    head = ScriptDirectory.from_config(config).get_current_head()
    assert head is not None

    admin_engine = create_engine(url)
    verification_engine = create_engine(schema_url)
    try:
        with admin_engine.begin() as connection:
            connection.execute(CreateSchema(schema))
        try:
            command.upgrade(config, "head")
            command.upgrade(config, "head")
            with verification_engine.connect() as connection:
                assert connection.execute(text("SELECT version_num FROM alembic_version")).scalars().all() == [head]
                assert inspect(connection).get_pk_constraint("alembic_version")["constrained_columns"] == ["version_num"]

            command.downgrade(config, "base")
            with verification_engine.connect() as connection:
                assert connection.execute(text("SELECT version_num FROM alembic_version")).scalars().all() == []
        finally:
            verification_engine.dispose()
            with admin_engine.begin() as connection:
                connection.execute(DropSchema(schema, cascade=True))
    finally:
        admin_engine.dispose()
