"""Add result calibration data and traceable model-call context."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0002_results_and_model_audit"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "opportunities",
        sa.Column(
            "result_data",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'{}'"),
        )
    )

    op.add_column("model_call_audits", sa.Column("purpose", sa.String(64), nullable=False, server_default="unknown"))
    op.add_column("model_call_audits", sa.Column("opportunity_id", sa.Integer()))
    op.add_column("model_call_audits", sa.Column("document_version_id", sa.String(36)))
    op.add_column("model_call_audits", sa.Column("input_hash", sa.String(64), nullable=False, server_default="0" * 64))
    op.add_column("model_call_audits", sa.Column("output_hash", sa.String(64), nullable=False, server_default="0" * 64))
    op.add_column("model_call_audits", sa.Column("error", sa.Text()))
    op.create_index("ix_model_call_audits_purpose", "model_call_audits", ["purpose"])
    op.create_index("ix_model_call_audits_opportunity_id", "model_call_audits", ["opportunity_id"])
    op.create_index("ix_model_call_audits_document_version_id", "model_call_audits", ["document_version_id"])


def downgrade() -> None:
    op.drop_index("ix_model_call_audits_document_version_id", table_name="model_call_audits")
    op.drop_index("ix_model_call_audits_opportunity_id", table_name="model_call_audits")
    op.drop_index("ix_model_call_audits_purpose", table_name="model_call_audits")
    op.drop_column("model_call_audits", "error")
    op.drop_column("model_call_audits", "output_hash")
    op.drop_column("model_call_audits", "input_hash")
    op.drop_column("model_call_audits", "document_version_id")
    op.drop_column("model_call_audits", "opportunity_id")
    op.drop_column("model_call_audits", "purpose")
    op.drop_column("opportunities", "result_data")
