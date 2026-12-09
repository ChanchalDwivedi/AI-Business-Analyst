from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, LargeBinary, String, Table, Uuid
from sqlalchemy.dialects.postgresql import JSONB

from app.db.base import Base

connections = Table(
    "account_external_connections", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("name", String(120), nullable=False),
    Column("engine", String(16), nullable=False),
    Column("host", String(253), nullable=False),
    Column("port", Integer, nullable=False),
    Column("database", String(255), nullable=False),
    Column("username", String(255), nullable=False),
    Column("encrypted_password", LargeBinary, nullable=False),
    CheckConstraint("engine IN ('postgresql', 'mysql')", name="ck_external_connections_engine"),
    CheckConstraint("port BETWEEN 1 AND 65535", name="ck_external_connections_port"),
)

dataset_sources = Table(
    "account_dataset_sources", Base.metadata,
    Column("account_id", Uuid, primary_key=True),
    Column("dataset_id", Uuid, primary_key=True),
    Column("connection_id", Uuid, nullable=False),
    Column("selection", JSONB, nullable=False),
    ForeignKeyConstraint(
        ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"],
        ondelete="CASCADE",
    ),
    ForeignKeyConstraint(
        ["account_id", "connection_id"], ["account_external_connections.account_id", "account_external_connections.id"],
        ondelete="CASCADE",
    ),
    Index("ix_account_dataset_sources_connection", "account_id", "connection_id"),
)

query_history = Table(
    "account_sql_query_history", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("connection_id", Uuid, nullable=False),
    Column("query", String(4000), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(
        ["account_id", "connection_id"], ["account_external_connections.account_id", "account_external_connections.id"],
        ondelete="CASCADE",
    ),
    Index("ix_sql_query_history_recent", "account_id", "connection_id", "created_at", "id"),
)
