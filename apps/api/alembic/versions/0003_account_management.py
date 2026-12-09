"""Add optional account display names and hashed password recovery tokens."""
import sqlalchemy as sa
from alembic import op

revision = "0003_account_management"
down_revision = "0002_account_preferences"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("accounts", sa.Column("display_name", sa.String(80)))
    op.create_check_constraint(
        "ck_accounts_display_name", "accounts", "char_length(display_name) > 0"
    )
    op.create_table(
        "account_recovery_tokens",
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("account_recovery_tokens")
    op.drop_constraint("ck_accounts_display_name", "accounts", type_="check")
    op.drop_column("accounts", "display_name")
