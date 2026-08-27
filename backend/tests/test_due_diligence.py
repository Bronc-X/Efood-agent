from __future__ import annotations

from datetime import datetime, timedelta, timezone
from io import BytesIO
from importlib import import_module

import pytest
from pypdf import PdfWriter


def due_diligence_module():
    try:
        return import_module("app.due_diligence")
    except ImportError as exc:
        pytest.fail(f"Due diligence service is not implemented: {exc}")


def blank_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.parametrize(
    ("region", "title", "amount", "expected"),
    [
        ("合肥市", "道路景观绿化提升工程", 28_000_000, "matched"),
        ("合肥市", "办公楼电梯采购工程", 28_000_000, "not_matched"),
        ("南京市", "道路景观绿化提升工程", 28_000_000, "not_matched"),
        ("合肥市", "道路景观绿化提升工程", 9_000_000, "not_matched"),
        ("合肥市", "道路景观绿化提升工程", None, "uncertain"),
    ],
)
def test_relevance_requires_anhui_landscape_scope_and_ten_million(region, title, amount, expected):
    module = due_diligence_module()

    assessment = module.assess_relevance(
        region=region,
        title=title,
        scope=title,
        amount=amount,
    )

    assert assessment["verdict"] == expected
    assert len(assessment["reasons"]) == 3


def test_pdf_parser_preserves_page_numbers_and_marks_scanned_files_for_attention():
    module = due_diligence_module()

    parsed = module.extract_pdf_pages(blank_pdf())

    assert parsed["status"] == "needs_attention"
    assert parsed["pages"] == [{"page": 1, "text": ""}]
    assert "扫描" in parsed["reason"] or "文本" in parsed["reason"]


def test_qualification_can_only_be_met_by_valid_unexpired_reviewed_evidence():
    module = due_diligence_module()
    now = datetime.now(timezone.utc)
    evidence = [
        {
            "name": "市政公用工程施工总承包二级资质证书",
            "status": "valid",
            "valid_until": now + timedelta(days=90),
        },
        {
            "name": "项目负责人一级建造师证书",
            "status": "valid",
            "valid_until": now - timedelta(days=1),
        },
    ]

    matches = module.match_qualification_evidence(
        ["市政公用工程施工总承包二级资质", "项目负责人一级建造师"],
        evidence,
        now=now,
    )

    assert matches[0]["verdict"] == "met"
    assert matches[1]["verdict"] == "insufficient_data"
    assert "过期" in matches[1]["reason"]


def test_due_diligence_result_has_fixed_sections_and_page_citations():
    module = due_diligence_module()
    result = module.build_due_diligence_result(
        title="合肥市道路景观绿化提升工程",
        project={
            "project_number": "2026BFAAZ50001",
            "tenderer": "合肥市建设单位",
            "location": "安徽省合肥市",
            "amount": 28_000_000,
            "deadline": "2026-09-15T09:30:00+08:00",
            "scope": "道路景观绿化",
        },
        qualification_text="投标人须具备市政公用工程施工总承包二级资质。",
        evidence=[],
        document_pages=[{"filename": "招标文件正文.pdf", "page": 3, "text": "投标人须具备市政公用工程施工总承包二级资质。"}],
    )

    assert set(result) == {
        "summary",
        "project",
        "relevance",
        "mandatory_qualifications",
        "evidence_matches",
        "risks",
        "missing_information",
        "recommendation",
        "citations",
    }
    assert result["citations"][0]["page"] == 3
    assert "市政公用工程" in result["citations"][0]["quote"]


def test_due_diligence_marks_an_opportunity_without_current_tender_pdf_for_attention(tmp_path):
    module = due_diligence_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    database = database_module.Database(f"sqlite:///{tmp_path / 'missing-pdf.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        opportunity = models.Opportunity(
            source_code="hefei",
            external_id="missing-pdf",
            title="合肥市道路景观绿化提升工程",
            region="合肥市",
            category="工程建设",
            source_url="https://ggzy.hefei.gov.cn/notice/missing-pdf",
            notice_version=1,
            collection_detail={"scope": "道路景观绿化"},
        )
        task = models.AgentTask(
            agent_type="opportunity_due_diligence",
            status="queued",
            completed_steps=[],
            next_step="parse_pdf",
            payload={},
            result={},
        )
        db.add_all([opportunity, task])
        db.commit()

        module.execute_opportunity_due_diligence(db, task, opportunity, storage=storage)

        assert opportunity.due_diligence_status == "needs_attention"
        assert "招标文件" in opportunity.due_diligence_result["risks"][1]
