from __future__ import annotations

from io import StringIO
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect


def test_alembic_migrations_create_the_current_schema(tmp_path):
    try:
        from alembic import command
        from alembic.config import Config
    except ImportError as exc:
        pytest.fail(f"Alembic migration support is not installed: {exc}")

    backend_root = Path(__file__).resolve().parents[1]
    config = Config(str(backend_root / "alembic.ini"))
    database_url = f"sqlite:///{tmp_path / 'migrated.db'}"
    config.set_main_option("sqlalchemy.url", database_url)

    command.upgrade(config, "head")

    inspector = inspect(create_engine(database_url))
    assert "opportunities" in inspector.get_table_names()
    assert "model_call_audits" in inspector.get_table_names()
    assert "opportunity_attachments" in inspector.get_table_names()
    opportunity_columns = {column["name"] for column in inspector.get_columns("opportunities")}
    opportunity_column_details = {
        column["name"]: column for column in inspector.get_columns("opportunities")
    }
    attachment_columns = {
        column["name"] for column in inspector.get_columns("opportunity_attachments")
    }
    model_call_columns = {column["name"] for column in inspector.get_columns("model_call_audits")}
    assert "result_data" in opportunity_columns
    assert {
        "published_at",
        "crawl_date",
        "collection_status",
        "collection_detail",
        "detail_html",
        "content_hash",
        "attachment_manifest_hash",
        "due_diligence_status",
        "due_diligence_result",
        "relevance_verdict",
        "screening_review_status",
        "screening_review_reason",
    } <= opportunity_columns
    assert opportunity_column_details["amount"]["nullable"] is True
    assert opportunity_column_details["deadline"]["nullable"] is True
    assert {
        "source_url",
        "attachment_identifier",
        "notice_version",
        "file_category",
        "parse_status",
        "parsed_pages",
    } <= attachment_columns
    assert {"purpose", "opportunity_id", "input_hash", "output_hash"} <= model_call_columns


def test_alembic_can_render_an_offline_upgrade_script():
    from alembic import command
    from alembic.config import Config

    backend_root = Path(__file__).resolve().parents[1]
    config = Config(str(backend_root / "alembic.ini"))
    output = StringIO()
    config.output_buffer = output

    command.upgrade(config, "head", sql=True)

    sql = output.getvalue()
    assert "CREATE TABLE opportunities" in sql
    assert "result_data" in sql
    assert "due_diligence_result" in sql
