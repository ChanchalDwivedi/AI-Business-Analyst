from sqlalchemy import CheckConstraint, Column, Computed, DateTime, ForeignKey, Integer, String, Table, Uuid
from sqlalchemy.dialects.postgresql import JSONB

from app.db.base import Base

datasets = Table(
    "account_datasets", Base.metadata,
    Column("account_id", Uuid, ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("name", String(255), nullable=False),
    Column("column_names", JSONB, nullable=False),
    Column("rows", JSONB, nullable=False),
    Column("row_count", Integer, Computed("jsonb_array_length(rows)", persisted=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("char_length(name) > 0", name="ck_account_datasets_name"),
    CheckConstraint("jsonb_array_length(column_names) BETWEEN 1 AND 30", name="ck_account_datasets_columns"),
    CheckConstraint("row_count BETWEEN 1 AND 3000", name="ck_account_datasets_rows"),
)
