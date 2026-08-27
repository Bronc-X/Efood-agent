"""Store structured AI analysis on opportunities."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0004_opportunity_ai_analysis"
down_revision = "0003_opportunity_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "opportunities",
        sa.Column(
            "ai_analysis",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
    )


def downgrade() -> None:
    op.drop_column("opportunities", "ai_analysis")
