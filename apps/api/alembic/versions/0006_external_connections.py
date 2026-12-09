"""Add private external connections and dataset refresh sources."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006_external_connections"
down_revision = "0005_account_datasets"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_external_connections",
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("engine", sa.String(16), nullable=False),
        sa.Column("host", sa.String(253), nullable=False),
        sa.Column("port", sa.Integer(), nullable=False),
        sa.Column("database", sa.String(255), nullable=False),
        sa.Column("username", sa.String(255), nullable=False),
        sa.Column("encrypted_password", sa.LargeBinary(), nullable=False),
        sa.CheckConstraint("engine IN ('postgresql', 'mysql')", name="ck_external_connections_engine"),
        sa.CheckConstraint("port BETWEEN 1 AND 65535", name="ck_external_connections_port"),
    )
    op.create_table(
        "account_dataset_sources",
        sa.Column("account_id", sa.Uuid(), primary_key=True),
        sa.Column("dataset_id", sa.Uuid(), primary_key=True),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column("selection", JSONB(), nullable=False),
        sa.ForeignKeyConstraint(
            ["account_id", "dataset_id"], ["account_datasets.account_id", "account_datasets.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["account_id", "connection_id"], ["account_external_connections.account_id", "account_external_connections.id"],
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_account_dataset_sources_connection", "account_dataset_sources", ["account_id", "connection_id"])


def downgrade() -> None:
    op.drop_table("account_dataset_sources")
    op.drop_table("account_external_connections")
