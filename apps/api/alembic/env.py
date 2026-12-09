from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.engine import Connection
from sqlalchemy.pool import NullPool

from app.db.base import Base
from app.db import accounts, datasets, external_connections, workspaces, reports  # Register tables in Alembic metadata.
from app.db.session import CONNECT_TIMEOUT_SECONDS, get_database_url


def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    context.configure(
        dialect_name="postgresql",
        target_metadata=Base.metadata,
        literal_binds=True,
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    supplied_connection = context.config.attributes.get("connection")
    if supplied_connection is not None:
        run_migrations(supplied_connection)
    else:
        engine = create_engine(
            get_database_url(),
            connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
            poolclass=NullPool,
            hide_parameters=True,
        )
        try:
            with engine.connect() as connection:
                run_migrations(connection)
        finally:
            engine.dispose()
