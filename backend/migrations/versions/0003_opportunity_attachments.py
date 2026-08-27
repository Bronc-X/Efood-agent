"""Store files uploaded with manually investigated opportunities."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0003_opportunity_attachments"
down_revision = "0002_results_and_model_audit"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "opportunity_attachments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "opportunity_id",
            sa.Integer(),
            sa.ForeignKey("opportunities.id"),
            nullable=False,
        ),
        sa.Column("original_filename", sa.String(512), nullable=False),
        sa.Column("content_type", sa.String(160), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("storage_key", sa.String(1024), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_opportunity_attachments_opportunity_id",
        "opportunity_attachments",
        ["opportunity_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_opportunity_attachments_opportunity_id",
        table_name="opportunity_attachments",
    )
    op.drop_table("opportunity_attachments")
