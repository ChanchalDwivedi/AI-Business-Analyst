import logging
import os
from threading import Lock

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, URL, make_url
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger(__name__)

CONNECT_TIMEOUT_SECONDS = 3
_engine: Engine | None = None
_engine_lock = Lock()


class DatabaseConfigurationError(RuntimeError):
    """The application database has not been configured correctly."""


def get_database_url() -> URL:
    raw_url = os.getenv("DATABASE_URL")
    if not raw_url:
        raise DatabaseConfigurationError("Set DATABASE_URL to the PostgreSQL connection URL.")

    try:
        url = make_url(raw_url)
    except (SQLAlchemyError, ValueError):
        raise DatabaseConfigurationError("DATABASE_URL is not a valid connection URL.") from None

    if url.drivername != "postgresql+psycopg" or not url.database:
        raise DatabaseConfigurationError("DATABASE_URL must name a database and use postgresql+psycopg.")
    return url


def get_engine() -> Engine:
    global _engine
    with _engine_lock:
        if _engine is None:
            _engine = create_engine(
                get_database_url(),
                connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
                pool_pre_ping=True,
                pool_size=5,
                max_overflow=0,
                pool_timeout=3,
                hide_parameters=True,
            )
        return _engine


def database_ready() -> bool:
    try:
        with get_engine().connect() as connection:
            return connection.execute(text("SELECT 1")).scalar_one() == 1
    except (DatabaseConfigurationError, SQLAlchemyError) as exc:
        logger.warning("Database readiness check failed (%s)", type(exc).__name__)
        return False
