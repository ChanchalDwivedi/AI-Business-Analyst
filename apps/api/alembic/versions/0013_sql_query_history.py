"""Add account-owned external SQL query history."""
import sqlalchemy as sa
from alembic import op

revision = "0013_sql_query_history"
down_revision = "0012_dashboard_sharing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_sql_query_history",
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column("query", sa.String(4000), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["account_id", "connection_id"],
            ["account_external_connections.account_id", "account_external_connections.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("account_id", "id"),
    )
    op.create_index(
        "ix_sql_query_history_recent", "account_sql_query_history",
        ["account_id", "connection_id", "created_at", "id"],
    )


def downgrade() -> None:
    op.drop_index("ix_sql_query_history_recent", table_name="account_sql_query_history")
    op.drop_table("account_sql_query_history")
