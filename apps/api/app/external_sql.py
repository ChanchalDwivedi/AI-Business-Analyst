import ipaddress
import json
import os
import re
import ssl
from collections.abc import Iterator
from contextlib import contextmanager
from threading import BoundedSemaphore
from typing import Annotated, Literal, TypedDict

from pydantic import Field, SecretStr, StringConstraints, field_validator, model_validator
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, Engine, URL
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

from app.account_schemas import Contract, Dataset
from app.errors import ApiError

MAX_RELATIONS = 100
MAX_CATALOG_COLUMNS = 3000
MAX_DATA_BYTES = 2 * 1024 * 1024
MAX_CELL_CHARS = 2000
MAX_SELECTED_COLUMNS = 30
CONNECT_SECONDS = 3
QUERY_MILLISECONDS = 5000
MAX_QUERY_CHARS = 4000
MAX_QUERY_ROWS = 3000
MAX_QUERY_COLUMNS = 30
_capacity = BoundedSemaphore(2)

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\p{Cc}]+$")]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=120, pattern=r"^[^\p{Cc}]+$")]
LoginPart = Annotated[str, StringConstraints(min_length=1, max_length=128, pattern=r"^[^\p{Cc}]+$")]


def normalize_host(host: str) -> str:
    if "%" in host:
        raise ValueError("IP scope IDs are not supported.")
    try:
        return str(ipaddress.ip_address(host))
    except ValueError:
        # A hostname has no delimiters or URL syntax, and is never a socket path.
        labels = host.lower().removesuffix(".").split(".")
        if all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels):
            return ".".join(labels)
        raise ValueError("Provide a host name or an IP address.") from None


class ConnectionInput(Contract):
    name: Label
    engine: Literal["postgresql", "mysql"]
    host: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=253)]
    port: int = Field(strict=True, ge=1, le=65535)
    database: LoginPart
    username: LoginPart
    password: SecretStr = Field(min_length=1, max_length=1024)

    @field_validator("host")
    @classmethod
    def validate_host(cls, value: str) -> str:
        return normalize_host(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: SecretStr) -> SecretStr:
        if "\0" in value.get_secret_value():
            raise ValueError("Passwords cannot contain NUL characters.")
        return value


class TableSelection(Contract):
    schema_name: Identifier
    table: Identifier
    columns: list[Identifier] = Field(min_length=1, max_length=MAX_SELECTED_COLUMNS)
    limit: int = Field(default=1000, strict=True, ge=1, le=3000)

    @field_validator("columns")
    @classmethod
    def unique_columns(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("Select each column at most once.")
        return value


class QueryInput(Contract):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUERY_CHARS)]
    limit: int = Field(default=1000, strict=True, ge=1, le=MAX_QUERY_ROWS)

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        # The server also opens a read-only transaction with a statement timeout. Keep the
        # editor to one SELECT/CTE and reject comment/statement delimiters so this endpoint
        # cannot become a multi-statement execution path.
        if "\0" in value or ";" in value or "--" in value or "/*" in value or "*/" in value:
            raise ValueError("Use one query without comments or statement separators.")
        words = re.findall(r"[A-Za-z_][A-Za-z_0-9]*", value)
        if not words or words[0].lower() not in {"select", "with"}:
            raise ValueError("Only SELECT queries are supported.")
        forbidden = {
            "alter", "attach", "call", "copy", "create", "deallocate", "delete", "detach",
            "do", "drop", "execute", "grant", "insert", "into", "load", "lock", "outfile",
            "prepare", "pragma", "revoke", "set", "truncate", "unlock", "update", "use",
            "vacuum",
        }
        if forbidden.intersection(word.lower() for word in words):
            raise ValueError("The query contains an unsupported operation.")
        unsafe_functions = {
            "benchmark", "get_lock", "load_file", "pg_advisory_lock", "pg_advisory_xact_lock",
            "pg_ls_dir", "pg_read_binary_file", "pg_read_file", "pg_stat_file", "pg_sleep",
            "release_lock", "setval", "sleep",
        }
        functions = {name.lower() for name in re.findall(r"\b([A-Za-z_][A-Za-z_0-9]*)\s*\(", value)}
        if unsafe_functions.intersection(functions):
            raise ValueError("The query calls a function that is not available in the SQL editor.")
        if re.search(r"\bFOR\s+(UPDATE|SHARE)\b", value, re.IGNORECASE):
            raise ValueError("Locking reads are not supported.")
        return value


class QueryResult(Contract):
    name: str = "SQL query"
    columns: list[Annotated[str, StringConstraints(min_length=1, max_length=120)]] = Field(min_length=1, max_length=MAX_QUERY_COLUMNS)
    rows: list[Annotated[list[Annotated[str, StringConstraints(max_length=MAX_CELL_CHARS)]], Field(max_length=MAX_QUERY_COLUMNS)]] = Field(max_length=MAX_QUERY_ROWS)

    @model_validator(mode="after")
    def validate_shape(self):
        if len(set(self.columns)) != len(self.columns) or any(len(row) != len(self.columns) for row in self.rows):
            raise ValueError("Query results must have unique columns and matching rows.")
        return self


class Relation(TypedDict):
    schema_name: str
    name: str
    kind: Literal["table", "view"]
    columns: list[str]


class Preview(TypedDict):
    name: str
    columns: list[str]
    rows: list[list[str]]


def target_key(host: str, port: int) -> str:
    return f"[{host}]:{port}" if ":" in host else f"{host}:{port}"


def allowed_targets(variable: str) -> set[str]:
    targets: set[str] = set()
    for item in os.getenv(variable, "").split(","):
        host, separator, port = item.strip().rpartition(":")
        if not separator or not port.isascii() or not port.isdecimal() or len(port) > 5:
            continue
        try:
            targets.add(target_key(normalize_host(host.removeprefix("[").removesuffix("]")), int(port)))
        except ValueError:
            continue
    return targets


def authorized_plaintext(config: ConnectionInput) -> bool:
    key = target_key(config.host, config.port)
    if key not in allowed_targets("EXTERNAL_SQL_ALLOWED_TARGETS"):
        raise ApiError(403, "external_sql_target_denied", "This database endpoint is not enabled by the server administrator.")
    if key not in allowed_targets("EXTERNAL_SQL_ALLOW_PLAINTEXT"):
        return False
    try:
        return ipaddress.ip_address(config.host).is_loopback
    except ValueError:
        # Use a literal loopback address to avoid trusting the hosts file for a TLS exception.
        return False


def mysql_engine(config: ConnectionInput, plaintext: bool, ca_file: str | None) -> Engine:
    import pymysql

    # PyMySQL 1.2.4 requires TLS when an SSLContext is supplied.
    ssl_context = None if plaintext else ssl.create_default_context(cafile=ca_file)

    def connect():
        return pymysql.connect(
            host=config.host, port=config.port, database=config.database, user=config.username,
            password=config.password.get_secret_value().encode("utf-8"), charset="utf8mb4",
            ssl=ssl_context, ssl_disabled=plaintext, local_infile=False,
            connect_timeout=CONNECT_SECONDS, read_timeout=6, write_timeout=6,
        )

    return create_engine("mysql+pymysql://", creator=connect, poolclass=NullPool, hide_parameters=True)


def external_engine(config: ConnectionInput) -> Engine:
    plaintext = authorized_plaintext(config)
    ca_file = os.getenv("EXTERNAL_SQL_CA_FILE") or None
    if config.engine == "mysql":
        return mysql_engine(config, plaintext, ca_file)
    url = URL.create(
        "postgresql+psycopg", username=config.username,
        password=config.password.get_secret_value(), host=config.host, port=config.port,
        database=config.database,
    )
    connect_args = {
        "connect_timeout": CONNECT_SECONDS, "gssencmode": "disable",
        "sslmode": "disable" if plaintext else "verify-full",
        "options": (
            f"-c default_transaction_read_only=on -c statement_timeout={QUERY_MILLISECONDS} "
            "-c lock_timeout=3000 -c idle_in_transaction_session_timeout=10000 -c search_path=pg_catalog"
        ),
    }
    if not plaintext:
        connect_args["sslrootcert"] = ca_file or "system"
    return create_engine(url, connect_args=connect_args, poolclass=NullPool, hide_parameters=True)


@contextmanager
def readonly_connection(config: ConnectionInput) -> Iterator[Connection]:
    if not _capacity.acquire(blocking=False):
        raise ApiError(429, "external_sql_busy", "Database import is busy. Try again shortly.")
    engine = None
    try:
        engine = external_engine(config)
        with engine.connect() as connection:
            if config.engine == "postgresql":
                connection.exec_driver_sql("SET TRANSACTION READ ONLY")
            else:
                connection.exec_driver_sql(f"SET SESSION MAX_EXECUTION_TIME = {QUERY_MILLISECONDS}")
                connection.exec_driver_sql("START TRANSACTION READ ONLY")
            yield connection
    except (SQLAlchemyError, OSError, ValueError, ImportError):
        raise ApiError(
            502, "external_sql_unavailable",
            "The database did not complete the request. Check the connection, TLS and read permissions.",
        ) from None
    finally:
        try:
            if engine is not None:
                engine.dispose()
        finally:
            _capacity.release()


def test_connection(config: ConnectionInput) -> None:
    with readonly_connection(config) as connection:
        connection.exec_driver_sql("SELECT 1").scalar_one()


CATALOG_SQL = """
    SELECT t.table_schema, t.table_name, t.table_type, c.column_name
    FROM information_schema.tables AS t
    JOIN information_schema.columns AS c
      ON c.table_schema = t.table_schema AND c.table_name = t.table_name
    WHERE t.table_type IN ('BASE TABLE', 'VIEW')
      AND t.table_schema NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys')
      AND LEFT(t.table_schema, 3) <> 'pg_'
      AND char_length(c.column_name) BETWEEN 1 AND 120
"""


def catalog(connection: Connection, config: ConnectionInput, selection: TableSelection | None = None) -> list[Relation]:
    query = CATALOG_SQL
    params = {"maximum": MAX_CATALOG_COLUMNS + 1}
    if config.engine == "mysql":
        query += " AND t.table_schema = :database"
        params["database"] = config.database
    if selection is not None:
        query += " AND t.table_schema = :schema_name AND t.table_name = :table"
        params.update(schema_name=selection.schema_name, table=selection.table)
    query += " ORDER BY t.table_schema, t.table_name, c.ordinal_position LIMIT :maximum"

    relations: dict[tuple[str, str], Relation] = {}
    for position, (schema_name, name, table_type, column) in enumerate(connection.execute(text(query), params), 1):
        key = schema_name, name
        if position > MAX_CATALOG_COLUMNS or (key not in relations and len(relations) >= MAX_RELATIONS):
            raise ApiError(422, "external_sql_catalog_limit", "The database exposes too many objects. Use a login with access to fewer tables.")
        relation = relations.setdefault(key, {
            "schema_name": schema_name, "name": name,
            "kind": "view" if table_type == "VIEW" else "table", "columns": [],
        })
        relation["columns"].append(column)
    return list(relations.values())


def discover(config: ConnectionInput) -> list[Relation]:
    with readonly_connection(config) as connection:
        return catalog(connection, config)


def read_rows(config: ConnectionInput, selection: TableSelection, limit: int) -> Preview:
    with readonly_connection(config) as connection:
        relations = catalog(connection, config, selection)
        # The server's identifier comparison may be case insensitive. Require an exact match.
        matching = next((relation for relation in relations
                         if relation["schema_name"] == selection.schema_name and relation["name"] == selection.table), None)
        if matching is None or not set(selection.columns).issubset(matching["columns"]):
            raise ApiError(422, "external_sql_selection", "The selected table or columns are unavailable. Discover the tables again.")
        quote = connection.dialect.identifier_preparer.quote_identifier
        quoted = [quote(column) for column in selection.columns]
        cast_type = "TEXT" if config.engine == "postgresql" else "CHAR CHARACTER SET utf8mb4"
        projected = ", ".join(f"LEFT(CAST({column} AS {cast_type}), {MAX_CELL_CHARS + 1})" for column in quoted)
        table = f"{quote(selection.schema_name)}.{quote(selection.table)}"
        placeholder = "%(row_limit)s" if config.engine == "postgresql" else "%s"
        parameters = {"row_limit": limit} if config.engine == "postgresql" else (limit,)
        statement = f"SELECT {projected} FROM {table} LIMIT {placeholder}"
        preview: Preview = {"name": f"{selection.schema_name}.{selection.table}", "columns": selection.columns, "rows": []}
        total_bytes = len(json.dumps(preview, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        with connection.exec_driver_sql(statement, parameters, execution_options={"stream_results": True}) as result:
            for record in result:
                row = ["" if cell is None else cell for cell in record]
                if any(len(cell) > MAX_CELL_CHARS for cell in row):
                    raise ApiError(422, "external_sql_cell_size", "The selection contains cells over 2,000 characters. Exclude those columns.")
                if any("\0" in cell for cell in row):
                    raise ApiError(422, "external_sql_cell_format", "The selection contains cells that cannot be stored as text.")
                total_bytes += 1 + len(json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
                if total_bytes > MAX_DATA_BYTES:
                    raise ApiError(422, "external_sql_data_size", "The selection exceeds 2 MiB. Select fewer columns or rows.")
                preview["rows"].append(row)
        return preview


def preview_dataset(config: ConnectionInput, selection: TableSelection) -> Preview:
    return read_rows(config, selection, min(10, selection.limit))


def read_dataset(config: ConnectionInput, selection: TableSelection) -> Dataset:
    preview = read_rows(config, selection, selection.limit)
    if not preview["rows"]:
        raise ApiError(422, "external_sql_empty", "The selected relation contains no rows.")
    return Dataset.model_validate(preview)


def run_query(config: ConnectionInput, request: QueryInput) -> QueryResult:
    from sqlalchemy import text

    statement = f"SELECT * FROM ({request.query}) AS analyst_query LIMIT :row_limit"
    with readonly_connection(config) as connection:
        result = connection.execute(text(statement), {"row_limit": request.limit})
        columns = list(result.keys())
        if not columns or len(columns) > MAX_QUERY_COLUMNS:
            raise ApiError(422, "external_sql_query_columns", "Return between 1 and 30 columns.")
        dataset: Preview = {"name": "SQL query", "columns": columns, "rows": []}
        total_bytes = len(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        for record in result:
            row = ["" if cell is None else str(cell) for cell in record]
            if any(len(cell) > MAX_CELL_CHARS for cell in row):
                raise ApiError(422, "external_sql_cell_size", "The query returned a cell over 2,000 characters.")
            if any("\0" in cell for cell in row):
                raise ApiError(422, "external_sql_cell_format", "The query returned a value that cannot be stored as text.")
            total_bytes += 1 + len(json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
            if total_bytes > MAX_DATA_BYTES:
                raise ApiError(422, "external_sql_data_size", "The query result exceeds 2 MiB. Return fewer columns or rows.")
            dataset["rows"].append(row)
    return QueryResult.model_validate(dataset)
