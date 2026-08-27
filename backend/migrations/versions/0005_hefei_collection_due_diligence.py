"""Add Hefei collection, versioning, and screening review fields."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0005_hefei_collection_due_diligence"
down_revision = "0004_opportunity_ai_analysis"
branch_labels = None
depends_on = None


def upgrade() -> None:
    context = op.get_context()
    if context.as_sql and context.dialect.name == "sqlite":
        op.alter_column("opportunities", "amount", existing_type=sa.Float(), nullable=True)
        op.alter_column(
            "opportunities",
            "deadline",
            existing_type=sa.DateTime(timezone=True),
            nullable=True,
        )
        opportunity_columns = [
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("crawl_date", sa.Date(), nullable=True),
            sa.Column("collection_status", sa.String(48), nullable=False, server_default="complete"),
            sa.Column("collection_detail", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
            sa.Column("detail_html", sa.Text(), nullable=False, server_default=""),
            sa.Column("content_hash", sa.String(64), nullable=False, server_default=""),
            sa.Column("attachment_manifest_hash", sa.String(64), nullable=False, server_default=""),
            sa.Column("due_diligence_status", sa.String(48), nullable=False, server_default="pending"),
            sa.Column("due_diligence_result", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
            sa.Column("relevance_verdict", sa.String(32), nullable=False, server_default="uncertain"),
            sa.Column("screening_review_status", sa.String(32), nullable=False, server_default="pending"),
            sa.Column("screening_review_reason", sa.Text(), nullable=False, server_default=""),
        ]
        for column in opportunity_columns:
            op.add_column("opportunities", column)
        for name in (
            "published_at",
            "crawl_date",
            "collection_status",
            "due_diligence_status",
            "relevance_verdict",
            "screening_review_status",
        ):
            op.create_index(f"ix_opportunities_{name}", "opportunities", [name])
        attachment_columns = [
            sa.Column("source_url", sa.String(2048), nullable=False, server_default=""),
            sa.Column("attachment_identifier", sa.String(255), nullable=False, server_default=""),
            sa.Column("notice_version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("file_category", sa.String(64), nullable=False, server_default="notice_file"),
            sa.Column("parse_status", sa.String(48), nullable=False, server_default="pending"),
            sa.Column("parsed_pages", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        ]
        for column in attachment_columns:
            op.add_column("opportunity_attachments", column)
        op.create_index(
            "ix_opportunity_attachments_notice_version",
            "opportunity_attachments",
            ["notice_version"],
        )
        return

    with op.batch_alter_table("opportunities") as batch:
        batch.alter_column("amount", existing_type=sa.Float(), nullable=True)
        batch.alter_column(
            "deadline",
            existing_type=sa.DateTime(timezone=True),
            nullable=True,
        )
        batch.add_column(sa.Column("published_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("crawl_date", sa.Date(), nullable=True))
        batch.add_column(
            sa.Column(
                "collection_status",
                sa.String(48),
                nullable=False,
                server_default="complete",
            )
        )
        batch.add_column(
            sa.Column(
                "collection_detail",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'{}'"),
            )
        )
        batch.add_column(
            sa.Column("detail_html", sa.Text(), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column("content_hash", sa.String(64), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column(
                "attachment_manifest_hash",
                sa.String(64),
                nullable=False,
                server_default="",
            )
        )
        batch.add_column(
            sa.Column(
                "due_diligence_status",
                sa.String(48),
                nullable=False,
                server_default="pending",
            )
        )
        batch.add_column(
            sa.Column(
                "due_diligence_result",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'{}'"),
            )
        )
        batch.add_column(
            sa.Column(
                "relevance_verdict",
                sa.String(32),
                nullable=False,
                server_default="uncertain",
            )
        )
        batch.add_column(
            sa.Column(
                "screening_review_status",
                sa.String(32),
                nullable=False,
                server_default="pending",
            )
        )
        batch.add_column(
            sa.Column(
                "screening_review_reason",
                sa.Text(),
                nullable=False,
                server_default="",
            )
        )
        batch.create_index("ix_opportunities_published_at", ["published_at"])
        batch.create_index("ix_opportunities_crawl_date", ["crawl_date"])
        batch.create_index("ix_opportunities_collection_status", ["collection_status"])
        batch.create_index("ix_opportunities_due_diligence_status", ["due_diligence_status"])
        batch.create_index("ix_opportunities_relevance_verdict", ["relevance_verdict"])
        batch.create_index(
            "ix_opportunities_screening_review_status", ["screening_review_status"]
        )

    with op.batch_alter_table("opportunity_attachments") as batch:
        batch.add_column(
            sa.Column("source_url", sa.String(2048), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column(
                "attachment_identifier",
                sa.String(255),
                nullable=False,
                server_default="",
            )
        )
        batch.add_column(
            sa.Column("notice_version", sa.Integer(), nullable=False, server_default="1")
        )
        batch.add_column(
            sa.Column(
                "file_category",
                sa.String(64),
                nullable=False,
                server_default="notice_file",
            )
        )
        batch.add_column(
            sa.Column(
                "parse_status",
                sa.String(48),
                nullable=False,
                server_default="pending",
            )
        )
        batch.add_column(
            sa.Column(
                "parsed_pages",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'[]'"),
            )
        )
        batch.create_index(
            "ix_opportunity_attachments_notice_version", ["notice_version"]
        )


def downgrade() -> None:
    with op.batch_alter_table("opportunity_attachments") as batch:
        batch.drop_index("ix_opportunity_attachments_notice_version")
        for column in (
            "parsed_pages",
            "parse_status",
            "file_category",
            "notice_version",
            "attachment_identifier",
            "source_url",
        ):
            batch.drop_column(column)

    with op.batch_alter_table("opportunities") as batch:
        batch.drop_index("ix_opportunities_screening_review_status")
        batch.drop_index("ix_opportunities_relevance_verdict")
        batch.drop_index("ix_opportunities_due_diligence_status")
        batch.drop_index("ix_opportunities_collection_status")
        batch.drop_index("ix_opportunities_crawl_date")
        batch.drop_index("ix_opportunities_published_at")
        for column in (
            "screening_review_reason",
            "screening_review_status",
            "relevance_verdict",
            "due_diligence_result",
            "due_diligence_status",
            "attachment_manifest_hash",
            "content_hash",
            "detail_html",
            "collection_detail",
            "collection_status",
            "crawl_date",
            "published_at",
        ):
            batch.drop_column(column)
        batch.alter_column(
            "deadline",
            existing_type=sa.DateTime(timezone=True),
            nullable=False,
        )
        batch.alter_column("amount", existing_type=sa.Float(), nullable=False)
