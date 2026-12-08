"""Establish Alembic version tracking before the first application tables."""

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Record the baseline in Alembic's version table."""


def downgrade() -> None:
    """Remove the baseline from Alembic's version history."""
