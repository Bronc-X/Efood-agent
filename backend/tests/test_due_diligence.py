from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from io import BytesIO
from importlib import import_module
from threading import Event, Thread
from types import SimpleNamespace

import pytest
import httpx
from pypdf import PdfWriter
from sqlalchemy import func, select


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


def test_pdf_parser_preserves_page_numbers_and_marks_scanned_files_for_attention():
    module = due_diligence_module()

    parsed = module.extract_pdf_pages(blank_pdf())

    assert parsed["status"] == "needs_attention"
    assert parsed["pages"] == [{"page": 1, "text": ""}]
    assert "扫描" in parsed["reason"] or "文本" in parsed["reason"]


def test_tender_pdf_sections_are_limited_to_qualification_and_business_review_blocks():
    module = due_diligence_module()

    sections = module.extract_tender_document_sections(
        [
            {
                "page": 8,
                "text": (
                    "第三章 资格审查\n投标人资格要求\n"
                    "投标人须具备市政公用工程施工总承包二级资质。\n"
                    "项目经理须具有一级建造师证书。\n"
                    "近五年须具有类似项目业绩。\n"
                    "招标文件获取\n业绩材料下载说明。"
                ),
            },
            {
                "page": 32,
                "text": (
                    "第四章 评标办法\n商务文件详细评审\n"
                    "企业业绩每项得2分。\n获得行业奖项或企业荣誉得3分。\n"
                    "技术文件详细评审\n技术负责人荣誉情况不参与商务评分。"
                ),
            },
        ]
    )

    assert "市政公用工程施工总承包二级资质" in sections["qualification_text"]
    assert "项目经理须具有一级建造师" in sections["qualification_text"]
    assert "业绩材料下载说明" not in sections["qualification_text"]
    assert "企业业绩每项得2分" in sections["evaluation_criteria_text"]
    assert "行业奖项或企业荣誉" in sections["evaluation_criteria_text"]
    assert "技术负责人荣誉情况" not in sections["evaluation_criteria_text"]


def test_qualification_can_only_be_met_by_valid_unexpired_reviewed_evidence():
    module = due_diligence_module()
    now = datetime.now(timezone.utc)
    evidence = [
        {
            "name": "市政公用工程施工总承包二级资质证书",
            "evidence_type": "qualification",
            "status": "valid",
            "valid_until": now + timedelta(days=90),
        },
        {
            "name": "项目负责人一级建造师证书",
            "evidence_type": "personnel",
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


def test_qualification_only_extracts_qualification_manager_and_performance_requirements():
    module = due_diligence_module()

    requirements = module.extract_qualification_requirements(
        "投标人须具有独立法人资格；须具备市政公用工程施工总承包二级资质；"
        "项目经理须具有一级建造师证书；近五年须具有类似项目业绩；"
        "投标人须提供财务报表。"
    )

    assert requirements == [
        "须具备市政公用工程施工总承包二级资质",
        "项目经理须具有一级建造师证书",
        "近五年须具有类似项目业绩",
    ]


def test_qualification_matches_are_isolated_by_enterprise_evidence_category():
    module = due_diligence_module()
    evidence = [
        {
            "name": "市政公用工程施工总承包二级资质",
            "evidence_type": "honor",
            "status": "valid",
        },
        {
            "name": "市政公用工程施工总承包二级资质证书",
            "evidence_type": "qualification",
            "status": "valid",
        },
        {
            "name": "王建华 一级建造师",
            "evidence_type": "personnel",
            "status": "valid",
        },
        {
            "name": "滨湖新区绿化提升类似项目业绩",
            "evidence_type": "performance",
            "status": "valid",
        },
    ]

    matches = module.match_qualification_evidence(
        [
            "须具备市政公用工程施工总承包二级资质",
            "项目经理须具有一级建造师证书",
            "近五年须具有类似项目业绩",
        ],
        evidence,
    )

    assert [item["evidence_type"] for item in matches] == [
        "qualification",
        "personnel",
        "performance",
    ]
    assert [item["requirement_type"] for item in matches] == [
        "qualification",
        "project_manager",
        "performance",
    ]
    assert all(item["review_section"] == "qualification" for item in matches)


def test_qualification_does_not_use_a_disallowed_category_even_for_an_exact_name():
    module = due_diligence_module()

    matches = module.match_qualification_evidence(
        ["须具备市政公用工程施工总承包二级资质"],
        [
            {
                "name": "须具备市政公用工程施工总承包二级资质",
                "evidence_type": "honor",
                "status": "valid",
            }
        ],
    )

    assert matches[0]["verdict"] == "insufficient_data"
    assert matches[0]["evidence"] is None
    assert matches[0]["source_categories"] == ["qualification", "other"]


def test_detailed_review_only_matches_performance_award_and_honor_terms():
    module = due_diligence_module()
    criteria = module.extract_detailed_review_criteria(
        "技术方案完整得5分；企业类似项目业绩每项得2分；"
        "获得行业奖项或企业荣誉得3分；人员职称证书得1分。"
    )

    assert criteria == [
        "企业类似项目业绩每项得2分",
        "获得行业奖项或企业荣誉得3分",
    ]

    matches = module.match_qualification_evidence(
        criteria,
        [
            {
                "name": "类似项目业绩证明",
                "evidence_type": "performance",
                "status": "valid",
            },
            {
                "name": "行业奖项及企业荣誉证书",
                "evidence_type": "honor",
                "status": "valid",
            },
            {
                "name": "行业奖项及企业荣誉证书",
                "evidence_type": "other",
                "status": "valid",
            },
        ],
        section="detailed_review",
    )

    assert [item["evidence_type"] for item in matches] == ["performance", "honor"]
    assert matches[0]["source_categories"] == ["performance"]
    assert matches[1]["source_categories"] == ["honor"]


def test_extraction_ignores_proof_material_instructions_without_requirement_or_score():
    module = due_diligence_module()

    qualification = module.extract_qualification_requirements(
        "投标人业绩要求：近五年须具有类似项目业绩；"
        "业绩证明材料同投标人须知前附表；"
        "项目经理业绩情况表中应注明证明材料；"
        "（资质最低条件）；附录5资格审查条件（项目经理要求）；"
        "项目经理业绩具体要求见招标公告；"
        "投标人应提供资质证书。"
    )
    review = module.extract_detailed_review_criteria(
        "投标人业绩每项得2分；业绩证明材料应附合同；"
        "企业荣誉情况表按顺序列明；资格评审业绩不予计分。"
    )

    assert qualification == ["投标人业绩要求：近五年须具有类似项目业绩"]
    assert review == ["投标人业绩每项得2分"]


def test_detailed_review_without_target_keywords_skips_matching():
    module = due_diligence_module()
    result = module.build_due_diligence_result(
        title="测试项目",
        project={
            "project_number": "TEST-001",
            "tenderer": "测试招标人",
            "location": "合肥市",
            "amount": 1_000_000,
            "deadline": "2026-09-30T09:00:00+08:00",
            "scope": "园林绿化",
        },
        qualification_text="投标人须具备市政公用工程施工总承包二级资质。",
        evaluation_criteria_text="技术方案完整得5分；人员职称证书得1分。",
        evidence=[
            {
                "name": "市政公用工程施工总承包二级资质证书",
                "evidence_type": "qualification",
                "status": "valid",
            }
        ],
        document_pages=[],
    )

    assert result["detailed_review_criteria"] == []
    assert all(
        item["review_section"] == "qualification"
        for item in result["evidence_matches"]
    )
    assert "无需执行该部分尽调" in result["recommendation"]


def test_detailed_review_with_performance_and_honor_creates_two_isolated_matches():
    module = due_diligence_module()

    matches = module.match_qualification_evidence(
        ["企业业绩及企业荣誉每项得2分"],
        [
            {
                "name": "企业业绩证明",
                "evidence_type": "performance",
                "status": "valid",
            },
            {
                "name": "企业荣誉证书",
                "evidence_type": "honor",
                "status": "valid",
            },
        ],
        section="detailed_review",
    )

    assert [item["requirement_type"] for item in matches] == [
        "performance",
        "honor",
    ]
    assert [item["source_categories"] for item in matches] == [
        ["performance"],
        ["honor"],
    ]
    assert [item["evidence_type"] for item in matches] == ["performance", "honor"]


def test_model_matching_scopes_send_only_top_category_candidates_without_attachments():
    module = due_diligence_module()
    evidence = [
        {
            "name": f"市政公用工程施工资质候选{i}",
            "reference_no": f"Q-{i}",
            "evidence_type": "qualification",
            "status": "valid",
            "metadata": {
                "qualification_name": "市政公用工程施工总承包",
                "attachments": [{"id": i, "original_filename": f"证书{i}.pdf"}],
                "auto_approval": {"status": "approved"},
            },
        }
        for i in range(6)
    ]
    evidence.append(
        {
            "name": "同名荣誉不能外发到资质作用域",
            "evidence_type": "honor",
            "status": "valid",
        }
    )

    scopes = module._model_matching_scopes(
        ["须具备市政公用工程施工总承包二级资质"],
        [],
        evidence,
    )

    assert len(scopes) == 1
    assert scopes[0]["allowed_evidence_types"] == ["qualification", "other"]
    assert len(scopes[0]["enterprise_evidence"]) == 5
    assert all(
        item["evidence_type"] == "qualification"
        for item in scopes[0]["enterprise_evidence"]
    )
    assert all(
        "attachments" not in item.get("metadata", {})
        and "auto_approval" not in item.get("metadata", {})
        for item in scopes[0]["enterprise_evidence"]
    )


def test_valid_evidence_is_citable_without_a_review_gate():
    module = due_diligence_module()
    models = import_module("app.models")

    approved = models.EnterpriseEvidence(
        evidence_type="qualification",
        name="建筑工程施工总承包资质",
        status="valid",
        metadata_json={"auto_approval": {"status": "approved"}},
    )
    pending = models.EnterpriseEvidence(
        evidence_type="honor",
        name="已上传荣誉",
        status="valid",
        metadata_json={"auto_approval": {"status": "approved"}},
    )
    legacy = models.EnterpriseEvidence(
        evidence_type="personnel",
        name="历史有效人员资料",
        status="valid",
        metadata_json={},
    )

    assert module.is_citable_evidence(approved) is True
    assert module.is_citable_evidence(pending) is True
    assert module.is_citable_evidence(legacy) is True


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
        "mandatory_qualifications",
        "detailed_review_criteria",
        "evidence_matches",
        "risks",
        "missing_information",
        "recommendation",
        "citations",
    }
    assert result["citations"][0]["page"] == 3
    assert "市政公用工程" in result["citations"][0]["quote"]
    assert "relevance" not in result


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


def test_due_diligence_uses_configured_model_for_notice_and_evidence_advice(tmp_path):
    module = due_diligence_module()
    agents_module = import_module("app.agents")
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append(
            {
                "authorization": request.headers.get("authorization"),
                "model": body["model"],
                "prompt": body["messages"][0]["content"],
            }
        )
        if "公告摘要" in body["messages"][0]["content"]:
            content = json.dumps(
                {
                    "summary": "模型已解析该道路绿化项目。",
                    "qualification_requirements": ["市政公用工程施工总承包二级资质"],
                    "risk_factors": ["工期需复核"],
                    "citations": ["资格条款 3.1"],
                },
                ensure_ascii=False,
            )
        else:
            content = json.dumps(
                {
                    "matches": [
                        {
                            "requirement": "市政公用工程施工总承包二级资质",
                            "evidence_name": "市政公用工程施工总承包二级资质证书",
                            "reason": "名称语义相关，仍需以本地有效期和审核状态校验",
                        }
                    ]
                },
                ensure_ascii=False,
            )
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    gateway = agents_module.ModelGateway(
        router=agents_module.ModelRouter(
            external_endpoint="https://gateway.example.cn/v1",
            external_model="gpt-5.6-terra",
        ),
        api_key="local-secret",
        retry_delay_seconds=0,
        transport=httpx.MockTransport(handler),
    )
    database = database_module.Database(f"sqlite:///{tmp_path / 'model-due-diligence.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        opportunity = models.Opportunity(
            source_code="hefei",
            external_id="model-analysis",
            title="合肥市道路绿化提升工程",
            region="合肥市",
            category="工程建设",
            amount=28_000_000,
            source_url="https://ggzy.hefei.gov.cn/notice/model-analysis",
            notice_version=1,
            collection_status="missing_tender_pdf",
            collection_detail={
                "scope": "道路景观绿化",
                "qualification_text": "市政公用工程施工总承包二级资质。",
            },
        )
        evidence = models.EnterpriseEvidence(
            evidence_type="企业资质",
            name="市政公用工程施工总承包二级资质证书",
            reference_no="TEST-001",
            valid_until=datetime.now(timezone.utc) + timedelta(days=90),
            status="valid",
        )
        task = models.AgentTask(
            agent_type="opportunity_due_diligence",
            status="queued",
            completed_steps=[],
            next_step="parse_pdf",
            payload={},
            result={},
        )
        db.add_all([opportunity, evidence, task])
        db.commit()

        module.execute_opportunity_due_diligence(
            db,
            task,
            opportunity,
            storage=storage,
            gateway=gateway,
            data_classification="internal",
        )

        assert len(calls) == 2
        assert all(call["authorization"] == "Bearer local-secret" for call in calls)
        assert all(call["model"] == "gpt-5.6-terra" for call in calls)
        assert "matching_scopes" in calls[1]["prompt"]
        assert (
            '\"allowed_evidence_types\": [\"qualification\", \"other\"]'
            in calls[1]["prompt"]
        )
        assert opportunity.ai_analysis["summary"] == "模型已解析该道路绿化项目。"
        assert opportunity.qualification_overall == "met"
        assert opportunity.due_diligence_result["ai_qualification_advice"][0]["reason"]
        assert task.result["model_analysis_status"] == "completed"
        assert db.scalar(select(func.count(models.ModelCallAudit.id))) == 2


def test_due_diligence_releases_sqlite_before_waiting_for_model(tmp_path):
    module = due_diligence_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")
    database = database_module.Database(f"sqlite:///{tmp_path / 'concurrent.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    entered_model = Event()
    release_model = Event()
    failures: list[Exception] = []

    class BlockingGateway:
        def execute(self, *, task, sent_fields, data_classification, **_kwargs):
            if not entered_model.is_set():
                entered_model.set()
                release_model.wait(timeout=10)
            content = (
                {
                    "summary": "公告摘要",
                    "qualification_requirements": [],
                    "risk_factors": [],
                    "citations": [],
                }
                if task == "notice_analysis"
                else {"matches": []}
            )
            return SimpleNamespace(
                content=json.dumps(content, ensure_ascii=False),
                sent_fields=sent_fields,
                provider="test",
                model="test-model",
                route="external",
                data_classification=data_classification,
                latency_ms=1,
            )

    with database.session() as db:
        opportunity = models.Opportunity(
            source_code="hefei",
            external_id="concurrent-model",
            title="并发事务测试项目",
            region="合肥市",
            category="工程建设",
            source_url="https://ggzy.hefei.gov.cn/notice/concurrent-model",
            notice_version=1,
            collection_status="missing_tender_pdf",
            collection_detail={},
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
        opportunity_id = opportunity.id
        task_id = task.id

    def run_due_diligence() -> None:
        try:
            with database.session() as db:
                module.execute_opportunity_due_diligence(
                    db,
                    db.get(models.AgentTask, task_id),
                    db.get(models.Opportunity, opportunity_id),
                    storage=storage,
                    gateway=BlockingGateway(),
                    data_classification="internal",
                )
        except Exception as exc:
            failures.append(exc)

    worker = Thread(target=run_due_diligence)
    worker.start()
    assert entered_model.wait(timeout=5)
    try:
        with database.session() as db:
            db.add(
                models.AgentTask(
                    agent_type="source_scan",
                    status="queued",
                    completed_steps=[],
                    next_step="fetch",
                    payload={},
                    result={},
                )
            )
            db.commit()
    finally:
        release_model.set()
        worker.join(timeout=10)

    assert not worker.is_alive()
    assert failures == []
