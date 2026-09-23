from __future__ import annotations

import json
import os
from importlib import import_module
from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.database import Database
from seed_data import TEST_PASSWORD, seed_test_database


def build_client(
    tmp_path,
    *,
    source_fetcher=None,
    storage_root=None,
    agent_dispatcher=None,
    agent_execution_mode=None,
    model_gateway=None,
    anhui_group_adapter=None,
    regional_adapters=None,
) -> TestClient:
    try:
        create_app = import_module("app.main").create_app
    except ImportError as exc:
        pytest.fail(f"API application is not implemented: {exc}")
    database_url = f"sqlite:///{tmp_path / 'test.db'}"
    database = Database(database_url)
    database.create_all()
    with database.session() as session:
        seed_test_database(
            session,
            password=os.getenv("INITIAL_ADMIN_PASSWORD", TEST_PASSWORD),
        )
    kwargs = {"database_url": database_url}
    if source_fetcher is not None:
        kwargs["source_fetcher"] = source_fetcher
    if storage_root is not None:
        kwargs["storage_root"] = storage_root
    if agent_dispatcher is not None:
        kwargs["agent_dispatcher"] = agent_dispatcher
    if agent_execution_mode is not None:
        kwargs["agent_execution_mode"] = agent_execution_mode
    if model_gateway is not None:
        kwargs["model_gateway"] = model_gateway
    if anhui_group_adapter is not None:
        kwargs["anhui_group_adapter"] = anhui_group_adapter
    if regional_adapters is not None:
        kwargs["regional_adapters"] = regional_adapters
    app = create_app(**kwargs)
    return TestClient(app)


def docx_bytes(text: str) -> bytes:
    document = Document()
    document.add_paragraph(text)
    stream = BytesIO()
    document.save(stream)
    return stream.getvalue()


def xlsx_bytes(value: str) -> bytes:
    workbook = Workbook()
    workbook.active.append([value])
    stream = BytesIO()
    workbook.save(stream)
    workbook.close()
    return stream.getvalue()


def test_opportunity_center_exposes_safe_model_runtime_status(tmp_path):
    class ConfiguredGateway:
        def configuration_status(self):
            return {
                "configured": True,
                "endpoint": "gateway.example.cn",
                "model": "gpt-5.6-terra",
            }

    with build_client(
        tmp_path,
        storage_root=tmp_path / "objects",
        model_gateway=ConfiguredGateway(),
    ) as client:
        collector = login(client, "neiqin")

        response = client.get("/api/opportunities/model-status", headers=collector)

        assert response.status_code == 200
        assert set(response.json()) == {
            "configured",
            "endpoint",
            "model",
            "status",
            "running_tasks",
            "pending_opportunities",
            "last_call_at",
            "last_call_success",
            "last_route",
            "last_purpose",
        }
        assert "api_key" not in response.text.lower()
        assert response.json()["status"] == "configured_unverified"
        assert response.json()["last_call_at"] is None


def test_collector_can_submit_anhui_group_source_url_for_collection(tmp_path):
    hefei = import_module("app.hefei")
    target = __import__("datetime").date(2026, 9, 14)
    detail_url = (
        "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/20260914/"
        "5257d1f4-725a-488c-add6-f9b57a02cbe6.html"
    )

    class FakeAdapter:
        async def notices_from_url(self, source_url, *, target_date):
            assert source_url == detail_url
            assert target_date == target
            return [
                hefei.HefeiNotice(
                    external_id="5257d1f4-725a-488c-add6-f9b57a02cbe6",
                    title="安徽道路绿化工程",
                    region="安徽省",
                    project_number="AH-001",
                    published_at=hefei.datetime(2026, 9, 14, tzinfo=hefei.SHANGHAI),
                    source_url=detail_url,
                )
            ]

        async def fetch_detail(self, _notice):
            return hefei.HefeiDetail(
                html_snapshot="<main>安徽道路绿化工程</main>",
                text="安徽道路绿化工程",
                project_number="AH-001",
                tenderer="安徽建设单位",
                location="安徽省合肥市",
                amount=20_000_000,
                deadline=None,
                scope="道路绿化",
                qualification_text="企业须具备类似项目业绩。",
                evaluation_criteria_text="企业荣誉和人员证书参与评分。",
                attachments=[
                    hefei.HefeiAttachment(
                        "招标文件.pdf",
                        "https://www.ahggzyjt.com/download/tender.pdf",
                        "tender-1",
                    )
                ],
            )

        async def download_pdf(self, _attachment):
            return b"%PDF-1.4\nvalid"

    with build_client(
        tmp_path,
        storage_root=tmp_path / "objects",
        anhui_group_adapter=FakeAdapter(),
    ) as client:
        collector = login(client, "neiqin")
        writer = login(client, "bianzhi")
        forbidden = client.post(
            "/api/opportunities/source-collection",
            headers=writer,
            json={"source_url": detail_url},
        )
        response = client.post(
            "/api/opportunities/source-collection",
            headers=collector,
            json={"source_url": detail_url},
        )

        assert forbidden.status_code == 403
        assert response.status_code == 201
        assert response.json()["next_step"] == "scheduled_due_diligence_0910"
        opportunities = client.get("/api/opportunities", headers=collector).json()
        imported = next(
            item for item in opportunities if item["source_code"] == "ahggzyjt"
        )
        assert imported["due_diligence_status"] == "pending"
        assert imported["collection_status"] == "complete"


def test_collector_can_submit_maanshan_source_url_for_collection(tmp_path):
    hefei = import_module("app.hefei")
    source_url = (
        "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html"
    )
    detail_url = (
        "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/20260915/notice-1.html"
    )

    class FakeAdapter:
        async def notices_from_url(self, received_url, *, target_date):
            assert received_url == source_url
            assert target_date.isoformat() == "2026-09-15"
            return [
                hefei.HefeiNotice(
                    external_id="notice-1",
                    title="马鞍山市道路绿化工程",
                    region="马鞍山市",
                    project_number="MAS-001",
                    published_at=hefei.datetime(
                        2026, 9, 15, tzinfo=hefei.SHANGHAI
                    ),
                    source_url=detail_url,
                )
            ]

        async def fetch_detail(self, _notice):
            return hefei.HefeiDetail(
                html_snapshot="<main>马鞍山市道路绿化工程</main>",
                text="马鞍山市道路绿化工程",
                project_number="MAS-001",
                tenderer="马鞍山建设单位",
                location="马鞍山市",
                amount=20_000_000,
                deadline=None,
                scope="道路绿化",
                qualification_text="企业须具备类似项目业绩。",
                evaluation_criteria_text="企业荣誉和人员证书参与评分。",
                attachments=[],
            )

        async def download_pdf(self, _attachment):
            raise AssertionError("没有附件时不应下载")

    with build_client(
        tmp_path,
        storage_root=tmp_path / "objects",
        regional_adapters={"maanshan": FakeAdapter()},
    ) as client:
        collector = login(client, "neiqin")
        response = client.post(
            "/api/opportunities/source-collection",
            headers=collector,
            json={"source_url": source_url, "target_date": "2026-09-15"},
        )

        assert response.status_code == 201, response.text
        assert response.json()["completed_steps"] == ["collect:maanshan"]
        opportunities = client.get("/api/opportunities", headers=collector).json()
        assert any(item["source_code"] == "maanshan" for item in opportunities)


def test_manual_source_collection_rejects_unregistered_domain(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        response = client.post(
            "/api/opportunities/source-collection",
            headers=collector,
            json={"source_url": "https://example.com/tender/list.html"},
        )

        assert response.status_code == 422
        assert "暂不支持该信源" in response.json()["detail"]


def test_source_registry_exposes_five_daily_collection_sources(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        sources = client.get("/api/sources", headers=collector).json()

        assert {source["code"] for source in sources} == {
            "hefei",
            "ahggzyjt",
            "maanshan",
            "luan",
            "chuzhou",
        }
        assert all(source["crawl_interval_minutes"] == 1440 for source in sources if source["code"] != "hefei")
        assert next(source for source in sources if source["code"] == "hefei")["crawl_interval_minutes"] == 60


def test_admin_can_persist_source_schedule_without_exposing_disabled_source_to_collector(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        response = client.patch(
            "/api/sources/hefei",
            headers=admin,
            json={"enabled": False, "crawl_interval_minutes": 30},
        )
        assert response.status_code == 200, response.text
        assert response.json() == {"code": "hefei", "enabled": False, "crawl_interval_minutes": 30}
        assert "hefei" not in {source["code"] for source in client.get("/api/sources", headers=collector).json()}
        saved = next(source for source in client.get("/api/sources", headers=admin).json() if source["code"] == "hefei")
        assert saved["crawl_interval_minutes"] == 30
        assert saved["enabled"] is False


def login(client: TestClient, username: str) -> dict[str, str]:
    response = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Zhonghui@2026"},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_seeded_workbench_is_role_aware_and_auditable(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        manager = login(client, "fuzeren")

        dashboard = client.get("/api/dashboard", headers=collector)
        opportunities = client.get("/api/opportunities", headers=collector)
        forbidden = client.get("/api/admin/audit", headers=collector)
        audit = client.get("/api/admin/audit", headers=manager)

        assert dashboard.status_code == 200
        assert dashboard.json()["counts"]["discovered"] >= 3
        assert dashboard.json()["current_user"]["role"] == "collector"
        assert opportunities.status_code == 200
        assert len(opportunities.json()) >= 3
        assert forbidden.status_code == 403
        assert audit.status_code == 200
        assert any(item["action"] == "auth.login" for item in audit.json())


def test_api_enforces_three_gates_and_invalidates_approval_after_revision(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        collector = login(client, "neiqin")
        manager = login(client, "fuzeren")
        writer = login(client, "bianzhi")
        opportunity_id = client.get(
            "/api/opportunities", headers=collector
        ).json()[0]["id"]

        wrong_role = client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=writer,
            json={"approve": True, "reason": "越权审批"},
        )
        assert wrong_role.status_code == 403

        assert client.post(
            f"/api/opportunities/{opportunity_id}/confirm", headers=collector
        ).json()["status"] == "ready_for_decision"
        assert client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=manager,
            json={"approve": True, "reason": "资质和财务测算通过"},
        ).json()["status"] == "material_confirmation"
        assert client.post(
            f"/api/opportunities/{opportunity_id}/materials/confirm", headers=writer
        ).json()["status"] == "drafting"

        forbidden_reopen = client.post(
            f"/api/opportunities/{opportunity_id}/materials/reopen", headers=collector
        )
        assert forbidden_reopen.status_code == 403
        assert client.post(
            f"/api/opportunities/{opportunity_id}/materials/reopen", headers=writer
        ).json()["status"] == "material_confirmation"
        assert any(
            item["action"] == "workflow.materials_reopened"
            for item in client.get("/api/admin/audit", headers=manager).json()
        )
        assert client.post(
            f"/api/opportunities/{opportunity_id}/materials/confirm", headers=writer
        ).json()["status"] == "drafting"

        draft = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=writer,
            json={"notes": "采用景观绿化工程标准母版"},
        )
        assert draft.status_code == 200
        version_id = draft.json()["current_version"]["id"]

        blocked_reopen = client.post(
            f"/api/opportunities/{opportunity_id}/materials/reopen", headers=writer
        )
        assert blocked_reopen.status_code == 409

        reviewed = client.post(
            f"/api/opportunities/{opportunity_id}/review", headers=writer
        )
        assert reviewed.json()["status"] == "final_review"
        approved = client.post(
            f"/api/opportunities/{opportunity_id}/final-decision",
            headers=manager,
            json={
                "approve": True,
                "reason": "最终审核通过",
                "version_id": version_id,
            },
        )
        assert approved.json()["status"] == "ready_to_upload"
        assert approved.json()["final_approval"]["version_id"] == version_id

        revised = client.post(
            f"/api/opportunities/{opportunity_id}/revise",
            headers=writer,
            json={"reason": "更新施工报价", "content": "第二版投标文件"},
        )
        assert revised.json()["status"] == "ai_review"
        assert revised.json()["final_approval"] is None
        assert revised.json()["current_version"]["id"] != version_id

        events = client.get(
            f"/api/opportunities/{opportunity_id}/timeline", headers=manager
        ).json()
        assert any(event["action"] == "workflow.approval_invalidated" for event in events)


def test_human_review_archives_revision_material_without_leaking_remarks_to_audit(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        assert client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin).json()["status"] == "ready_for_decision"
        assert client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意投标"},
        ).json()["status"] == "material_confirmation"
        assert client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin).json()["status"] == "drafting"
        assert client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "生成初稿"},
        ).json()["status"] == "ai_review"
        assert client.post(f"/api/opportunities/{opportunity_id}/review", headers=admin).json()["status"] == "final_review"

        remarks = "核实项目经理业绩，并删除项目地域名称"
        rework = client.post(
            f"/api/opportunities/{opportunity_id}/human-review",
            headers=admin,
            files=[
                ("action", (None, "revise")),
                ("remarks", (None, remarks)),
                ("file", ("人工修改标书.docx", b"revised bid", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
            ],
        )

        assert rework.status_code == 200, rework.text
        assert rework.json()["status"] == "drafting"
        revision_files = [
            attachment
            for attachment in rework.json()["notice_files"]
            if attachment.get("file_category") == "human_review_revision"
        ]
        assert {attachment["original_filename"] for attachment in revision_files} == {
            "人工修改标书.docx",
            "人工审核-标书修改意见.txt",
        }
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        event = next(item for item in audit_rows if item["action"] == "workflow.human_review_rework_requested")
        assert event["detail"]["uploaded_file_count"] == 1
        assert event["detail"]["remarks_length"] == len(remarks)
        assert remarks not in json.dumps(event, ensure_ascii=False)


def test_human_review_approval_binds_the_current_bid_version(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意投标"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)
        draft = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "生成初稿"},
        ).json()
        client.post(f"/api/opportunities/{opportunity_id}/review", headers=admin)

        approved = client.post(
            f"/api/opportunities/{opportunity_id}/human-review",
            headers=admin,
            files=[
                ("action", (None, "approve")),
                ("remarks", (None, "人工审核通过")),
            ],
        )

        assert approved.status_code == 200, approved.text
        assert approved.json()["status"] == "ready_to_upload"
        assert approved.json()["final_approval"]["version_id"] == draft["current_version"]["id"]
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        assert any(item["action"] == "workflow.human_review_approved" for item in audit_rows)


def test_manual_email_delivery_requires_confirmation_and_archives_to_submitted_bucket(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意投标"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "生成初稿"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/review", headers=admin)
        assert client.post(
            f"/api/opportunities/{opportunity_id}/human-review",
            headers=admin,
            files=[("action", (None, "approve")), ("remarks", (None, "人工审核通过"))],
        ).json()["status"] == "ready_to_upload"

        rejected = client.post(
            f"/api/opportunities/{opportunity_id}/mark-uploaded",
            headers=admin,
            json={"delivery_channel": "email", "email_delivered": False},
        )
        assert rejected.status_code == 422
        assert "确认邮箱已投递" in rejected.json()["detail"]

        archived = client.post(
            f"/api/opportunities/{opportunity_id}/mark-uploaded",
            headers=admin,
            json={"delivery_channel": "email", "email_delivered": True},
        )
        assert archived.status_code == 200
        assert archived.json()["status"] == "submitted"

        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        event = next(item for item in audit_rows if item["action"] == "workflow.uploaded_manually")
        assert event["detail"] == {"delivery_channel": "email", "email_delivered": True}
        dashboard = client.get("/api/dashboard", headers=admin).json()
        assert opportunity_id in {item["id"] for item in dashboard["work_buckets"]["submitted"]}


def test_followable_project_can_be_archived_with_an_audit_event(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        assert client.post(f"/api/opportunities/{opportunity_id}/archive", headers=admin).status_code == 409
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        assert client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意投标"},
        ).json()["status"] == "material_confirmation"

        archived = client.post(f"/api/opportunities/{opportunity_id}/archive", headers=admin)
        assert archived.status_code == 200
        assert archived.json()["status"] == "archived"
        assert client.post(f"/api/opportunities/{opportunity_id}/archive", headers=admin).status_code == 409
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        assert any(item["action"] == "workflow.followable_archived" for item in audit_rows)


def test_manual_import_updates_existing_notice_instead_of_creating_duplicate(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        payload = {
            "source_code": "manual-hefei",
            "external_id": "HF-TEST-001",
            "title": "合肥市道路绿化提升工程",
            "region": "合肥市",
            "amount": 18_000_000,
            "deadline": "2026-09-20T09:30:00+08:00",
            "source_url": "https://example.invalid/notices/HF-TEST-001",
        }

        created = client.post("/api/opportunities/import", headers=collector, json=payload)
        payload["title"] = "合肥市道路绿化提升工程（变更）"
        updated = client.post("/api/opportunities/import", headers=collector, json=payload)

        assert created.status_code == 201
        assert updated.status_code == 200
        assert updated.json()["id"] == created.json()["id"]
        assert updated.json()["notice_version"] == 2
        assert updated.json()["qualification"]["overall"] == "insufficient_data"
        matching = [
            item
            for item in client.get("/api/opportunities", headers=collector).json()
            if item["external_id"] == "HF-TEST-001"
        ]
        assert len(matching) == 1


def test_opportunity_api_exposes_collection_fields_and_filters_without_breaking_list(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        all_items = client.get("/api/opportunities", headers=collector)

        assert all_items.status_code == 200
        assert isinstance(all_items.json(), list)
        item = all_items.json()[0]
        assert {
            "published_at",
            "crawl_date",
            "collection_status",
            "collection_detail",
            "due_diligence_status",
            "due_diligence_result",
            "relevance_verdict",
            "screening_review_status",
        } <= set(item)

        filtered = client.get(
            "/api/opportunities",
            headers=collector,
            params={
                "keyword": item["external_id"],
                "relevance": item["relevance_verdict"],
                "due_diligence_status": item["due_diligence_status"],
                "screening_review_status": item["screening_review_status"],
            },
        )
        assert filtered.status_code == 200
        assert [candidate["id"] for candidate in filtered.json()] == [item["id"]]


def test_screening_review_is_independent_of_relevance_and_respects_qualification(tmp_path):
    from sqlalchemy import select

    from app.database import Database
    from app.models import Opportunity

    database_url = f"sqlite:///{tmp_path / 'test.db'}"
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        opportunity_id = client.get("/api/opportunities", headers=collector).json()[0]["id"]
        database = Database(database_url)
        with database.session() as db:
            item = db.get(Opportunity, opportunity_id)
            item.due_diligence_status = "completed"
            item.qualification_overall = "insufficient_data"
            db.commit()

        accepted = client.post(
            f"/api/opportunities/{opportunity_id}/screening-review",
            headers=collector,
            json={"action": "follow_up", "reason": ""},
        )

        assert accepted.status_code == 200
        assert accepted.json()["status"] == "needs_data"
        assert accepted.json()["screening_review_status"] == "follow_up"

        with database.session() as db:
            item = db.get(Opportunity, opportunity_id)
            item.qualification_overall = "not_met"
            item.status = "discovered"
            item.screening_review_status = "pending"
            db.commit()
        cannot_override = client.post(
            f"/api/opportunities/{opportunity_id}/screening-review",
            headers=collector,
            json={"action": "follow_up", "reason": "业务负责人希望继续"},
        )
        ignored = client.post(
            f"/api/opportunities/{opportunity_id}/screening-review",
            headers=collector,
            json={"action": "ignore", "reason": "硬性资格不满足"},
        )
        assert cannot_override.status_code == 409
        assert ignored.status_code == 200
        assert ignored.json()["status"] == "archived"
        assert ignored.json()["screening_review_status"] == "ignored"


def test_screening_details_edit_and_follow_up_move_a_discovery_lead_to_followable(tmp_path):
    from app.models import Opportunity

    database_url = f"sqlite:///{tmp_path / 'test.db'}"
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=collector).json()[0]["id"]
        database = Database(database_url)
        with database.session() as db:
            item = db.get(Opportunity, opportunity_id)
            item.relevance_verdict = "matched"
            item.qualification_overall = "met"
            item.status = "discovered"
            item.screening_review_status = "pending"
            db.commit()

        updated = client.put(
            f"/api/opportunities/{opportunity_id}/screening-details",
            headers=collector,
            json={
                "title": "人工核对后的道路绿化工程",
                "region": "合肥市包河区",
                "amount": 38_000_000,
                "deadline": "2026-10-02T09:30:00+08:00",
            },
        )
        assert updated.status_code == 200, updated.text
        assert updated.json()["title"] == "人工核对后的道路绿化工程"
        assert updated.json()["region"] == "合肥市包河区"

        followed = client.post(
            f"/api/opportunities/{opportunity_id}/screening-review",
            headers=collector,
            json={"action": "follow_up", "reason": "人工核对后继续跟进"},
        )
        assert followed.status_code == 200, followed.text
        assert followed.json()["status"] == "ready_for_decision"

        dashboard = client.get("/api/dashboard", headers=collector).json()
        assert opportunity_id not in {item["id"] for item in dashboard["work_buckets"]["discovered"]}
        assert opportunity_id in {item["id"] for item in dashboard["work_buckets"]["followable"]}
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        assert any(
            item["action"] == "opportunity.screening_details_updated"
            and item["entity_id"] == str(opportunity_id)
            and item["detail"] == {"fields": ["title", "region", "amount", "deadline"]}
            for item in audit_rows
        )


def test_confirm_is_compatible_follow_up_entry_and_does_not_bypass_hard_qualification(tmp_path):
    from app.database import Database
    from app.models import Opportunity

    database_url = f"sqlite:///{tmp_path / 'test.db'}"
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        opportunity_id = client.get("/api/opportunities", headers=collector).json()[0]["id"]
        database = Database(database_url)
        with database.session() as db:
            item = db.get(Opportunity, opportunity_id)
            item.relevance_verdict = "matched"
            item.due_diligence_status = "completed"
            item.qualification_overall = "met"
            item.status = "discovered"
            db.commit()

        response = client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=collector)

        assert response.status_code == 200
        assert response.json()["screening_review_status"] == "follow_up"
        assert response.json()["status"] == "ready_for_decision"


def test_manual_agent_run_accepts_target_date_for_backfill(tmp_path):
    dispatched: list[tuple[str, str]] = []

    def dispatch(mode: str, task_id: str) -> None:
        dispatched.append((mode, task_id))

    with build_client(
        tmp_path,
        agent_dispatcher=dispatch,
        agent_execution_mode="celery",
    ) as client:
        collector = login(client, "neiqin")
        response = client.post(
            "/api/agents/run",
            headers=collector,
            json={"target_date": "2026-08-24", "min_amount": 5_000_000, "max_amount": 30_000_000},
        )

        assert response.status_code == 200
        assert response.json()["payload"]["target_date"] == "2026-08-24"
        assert response.json()["payload"]["min_amount"] == 5_000_000
        assert response.json()["payload"]["max_amount"] == 30_000_000
        assert dispatched == [("daily_collect", response.json()["id"])]


def test_manual_notice_upload_stores_files_and_starts_at_material_confirmation(tmp_path):
    storage_root = tmp_path / "objects"
    with build_client(tmp_path, storage_root=storage_root) as client:
        collector = login(client, "neiqin")
        payload = {
            "source_code": "manual",
            "external_id": "MANUAL-DD-001",
            "title": "合肥市公园景观提升工程",
            "region": "合肥市",
            "amount": 25_000_000,
            "deadline": "2026-11-20T09:30:00+08:00",
            "source_url": "",
            "category": "景观绿化工程",
        }

        response = client.post(
            "/api/opportunities/manual-upload",
            headers=collector,
            data={"payload": json.dumps(payload, ensure_ascii=False)},
            files=[
                ("file", ("招标公告.pdf", b"%PDF-1.4 notice", "application/pdf")),
                ("file", ("工程量清单.xlsx", b"PK spreadsheet", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
            ],
        )

        assert response.status_code == 201, response.text
        item = response.json()
        assert item["status"] == "material_confirmation"
        assert item["intake_mode"] == "manual_due_diligence"
        assert item["qualification"]["overall"] == "insufficient_data"
        assert [attachment["original_filename"] for attachment in item["notice_files"]] == [
            "招标公告.pdf",
            "工程量清单.xlsx",
        ]
        downloaded = client.get(
            f"/api/opportunities/{item['id']}/files/{item['notice_files'][0]['id']}",
            headers=collector,
        )
        assert downloaded.status_code == 200
        assert downloaded.content == b"%PDF-1.4 notice"
        assert any(storage_root.rglob("*.pdf"))

        manager = login(client, "fuzeren")
        events = client.get("/api/admin/audit", headers=manager).json()
        imported = next(event for event in events if event["action"] == "notice.manual_due_diligence_imported")
        assert imported["detail"]["skipped_stages"] == [
            "ai_discovery",
            "ai_screening",
            "human_bid_decision",
        ]


def test_writer_can_upload_project_background_materials_by_category(tmp_path):
    storage_root = tmp_path / "objects"
    with build_client(tmp_path, storage_root=storage_root) as client:
        admin = login(client, "admin")
        writer = login(client, "bianzhi")
        manager = login(client, "fuzeren")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]

        forbidden = client.post(
            f"/api/opportunities/{opportunity_id}/background-files",
            headers=manager,
            data={"file_category": "drawings"},
            files={"file": ("平面图.dwg", b"drawing", "application/octet-stream")},
        )
        assert forbidden.status_code == 403

        uploaded = client.post(
            f"/api/opportunities/{opportunity_id}/background-files",
            headers=writer,
            data={"file_category": "site_survey_photos"},
            files=[
                ("file", ("现场照片.jpg", b"photo", "image/jpeg")),
                ("file", ("踏勘说明.txt", b"site notes", "text/plain")),
            ],
        )

        assert uploaded.status_code == 200, uploaded.text
        attachments = [
            item
            for item in uploaded.json()["notice_files"]
            if item["file_category"] == "site_survey_photos"
        ]
        assert {item["original_filename"] for item in attachments} == {
            "现场照片.jpg",
            "踏勘说明.txt",
        }
        photo = next(item for item in attachments if item["original_filename"] == "现场照片.jpg")
        downloaded = client.get(
            f"/api/opportunities/{opportunity_id}/files/{photo['id']}",
            headers=writer,
        )
        assert downloaded.status_code == 200
        assert downloaded.content == b"photo"
        requirements = client.post(
            f"/api/opportunities/{opportunity_id}/background-files",
            headers=writer,
            data={"file_category": "construction_organization_requirements"},
            files={"file": ("施工组织设计要求.docx", b"organization requirements", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        assert requirements.status_code == 200, requirements.text
        requirement = next(
            item
            for item in requirements.json()["notice_files"]
            if item["file_category"] == "construction_organization_requirements"
        )
        requirement_download = client.get(
            f"/api/opportunities/{opportunity_id}/files/{requirement['id']}",
            headers=writer,
        )
        assert requirement_download.status_code == 200
        assert requirement_download.content == b"organization requirements"
        events = client.get("/api/admin/audit", headers=admin).json()
        assert any(
            event["action"] == "opportunity.background_material_uploaded"
            and event["entity_id"] == str(opportunity_id)
            and event["detail"] == {
                "file_category": "site_survey_photos",
                "file_count": 2,
                "total_bytes": len(b"photo") + len(b"site notes"),
            }
            for event in events
        )


def test_dashboard_returns_eight_clickable_work_buckets_with_matching_counts(tmp_path):
    from app.database import Database
    from app.models import Opportunity
    from sqlalchemy import select

    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        payload = {
            "source_code": "manual",
            "external_id": "MANUAL-DASH-001",
            "title": "六安道路绿化工程",
            "region": "六安市",
            "amount": 20_000_000,
            "deadline": "2026-12-01T09:30:00+08:00",
            "source_url": "",
        }
        manual = client.post(
            "/api/opportunities/manual-upload",
            headers=admin,
            data={"payload": json.dumps(payload, ensure_ascii=False)},
            files={"file": ("招标文件.pdf", b"%PDF manual", "application/pdf")},
        )
        assert manual.status_code == 201, manual.text
        database = Database(f"sqlite:///{tmp_path / 'test.db'}")
        with database.session() as db:
            won = db.scalar(select(Opportunity).where(Opportunity.source_code == "hefei"))
            won.status = "won"
            db.commit()

        dashboard = client.get("/api/dashboard", headers=admin)

        assert dashboard.status_code == 200
        data = dashboard.json()
        assert set(data["counts"]) == {
            "discovered",
            "followable",
            "pending",
            "processing",
            "submitted",
            "archived",
            "due_pending",
            "maintenance",
        }
        assert set(data["work_buckets"]) == set(data["counts"])
        assert data["counts"]["discovered"] == 3
        assert data["counts"]["followable"] == 1
        assert data["counts"]["pending"] == 1
        assert data["counts"]["due_pending"] == len(data["recent_opportunities"])
        assert data["counts"]["maintenance"] == 1
        assert data["work_buckets"]["maintenance"][0]["status"] == "won"
        assert data["work_buckets"]["due_pending"] == data["recent_opportunities"]
        assert data["work_buckets"]["pending"][0]["external_id"] == "MANUAL-DASH-001"
        for key, count in data["counts"].items():
            assert len(data["work_buckets"][key]) == count


def test_generated_bid_package_exports_a_real_docx(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        collector = login(client, "neiqin")
        manager = login(client, "fuzeren")
        writer = login(client, "bianzhi")
        opportunity_id = client.get(
            "/api/opportunities", headers=collector
        ).json()[0]["id"]

        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=collector)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=manager,
            json={"approve": True, "reason": "同意"},
        )
        client.post(
            f"/api/opportunities/{opportunity_id}/materials/confirm", headers=writer
        )
        client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=writer,
            json={"notes": "标准母版"},
        )

        exported = client.get(
            f"/api/opportunities/{opportunity_id}/export", headers=writer
        )

        assert exported.status_code == 200
        assert exported.headers["content-type"].startswith(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
        assert exported.content[:2] == b"PK"


def test_enterprise_evidence_is_admin_managed_and_audited(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        payload = {
            "evidence_type": "qualification",
            "name": "城市园林绿化项目履约证明",
            "reference_no": "ZH-LY-2026-01",
            "valid_until": "2028-08-20T00:00:00+08:00",
            "status": "valid",
            "source_file": "企业资料/履约证明.pdf",
            "metadata": {"issuer": "建设单位"},
        }

        forbidden = client.post("/api/enterprise/evidence", headers=collector, json=payload)
        created = client.post("/api/enterprise/evidence", headers=admin, json=payload)

        assert forbidden.status_code == 403
        assert created.status_code == 201, created.text
        evidence_id = created.json()["id"]
        updated = client.put(
            f"/api/enterprise/evidence/{evidence_id}",
            headers=admin,
            json={**payload, "status": "needs_review"},
        )
        assert updated.status_code == 200
        assert updated.json()["status"] == "needs_review"
        assert any(
            item["id"] == evidence_id
            for item in client.get("/api/enterprise/evidence", headers=collector).json()
        )


def test_manager_decision_does_not_depend_on_legacy_financial_result(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        manager = login(client, "fuzeren")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.put(
            f"/api/opportunities/{opportunity_id}/financial-assessment",
            headers=admin,
            json={
                "contract_revenue": 28_600_000,
                "tax": 2_574_000,
                "direct_cost": 24_000_000,
                "management_cost": 1_500_000,
                "bond_and_financing_cost": 450_000,
                "risk_reserve": 700_000,
                "bid_cost": 180_000,
                "probabilities": {"low": 0.02, "base": 0.03, "high": 0.04},
                "minimum_margin": 0.18,
            },
        )
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=collector)

        accepted = client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=manager,
            json={"approve": True, "reason": ""},
        )

        assert accepted.status_code == 200
        assert accepted.json()["status"] == "material_confirmation"


def test_failed_source_scan_is_persisted_and_can_resume(tmp_path):
    attempts = 0

    async def flaky_fetcher(_: str) -> str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise TimeoutError("来源连接超时")
        return """
        <html><body>
          <a href="/notice/1">合肥市道路绿化提升工程（预算金额：2860万元）</a>
        </body></html>
        """

    with build_client(tmp_path, source_fetcher=flaky_fetcher) as client:
        collector = login(client, "neiqin")

        failed = client.post("/api/agents/run", headers=collector)
        assert failed.status_code == 200, failed.text
        assert failed.json()["status"] == "failed"
        assert failed.json()["next_step"].startswith("fetch:")
        assert "来源连接超时" in failed.json()["error"]

        resumed = client.post(
            f"/api/agents/runs/{failed.json()['id']}/resume", headers=collector
        )
        assert resumed.status_code == 200, resumed.text
        assert resumed.json()["status"] == "waiting_human"
        assert resumed.json()["attempt"] == 2
        assert resumed.json()["result"]["candidates"]


def test_enterprise_evidence_file_is_stored_with_hash_and_can_be_downloaded(tmp_path):
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]
        content = docx_bytes("建筑工程施工总承包资质，证书编号 A-001。")

        forbidden = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=collector,
            files={"file": ("qualification.docx", content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files={"file": ("qualification.docx", content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )

        assert forbidden.status_code == 403
        assert uploaded.status_code == 200, uploaded.text
        assert uploaded.json()["source_file"] == "qualification.docx"
        assert len(uploaded.json()["metadata"]["sha256"]) == 64
        assert uploaded.json()["status"] == "valid"
        assert uploaded.json()["metadata"]["auto_approval"]["status"] == "approved"
        assert uploaded.json()["metadata"]["attachments"][-1]["reference_status"] == "indexed"
        downloaded = client.get(
            f"/api/enterprise/evidence/{evidence_id}/file", headers=collector
        )
        assert downloaded.status_code == 200
        assert downloaded.content == content


def test_default_enterprise_evidence_file_limit_is_900_mb(tmp_path, monkeypatch):
    from starlette.datastructures import UploadFile as StarletteUploadFile

    requested_sizes: list[int] = []
    original_read = StarletteUploadFile.read

    async def record_requested_size(self, size: int = -1):
        requested_sizes.append(size)
        return await original_read(self, size)

    monkeypatch.delenv("MAX_EVIDENCE_FILE_BYTES", raising=False)
    monkeypatch.setattr(StarletteUploadFile, "read", record_requested_size)
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]

        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files={"file": ("qualification.pdf", b"small file", "application/pdf")},
        )

        assert uploaded.status_code == 200, uploaded.text
        assert requested_sizes == [900 * 1024 * 1024 + 1]


def test_enterprise_evidence_batch_has_a_total_size_limit(tmp_path, monkeypatch):
    monkeypatch.setenv("MAX_EVIDENCE_FILE_BYTES", "10")
    monkeypatch.setenv("MAX_EVIDENCE_BATCH_BYTES", "12")
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]

        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files=[
                ("file", ("contract.pdf", b"1234567", "application/pdf")),
                ("file", ("acceptance.jpg", b"1234567", "image/jpeg")),
            ],
        )

        assert uploaded.status_code == 413
        assert "单次上传总大小" in uploaded.json()["detail"]


def test_enterprise_evidence_accepts_multiple_files_and_downloads_each(tmp_path):
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]
        license_content = b"%PDF-1.4\nbusiness license\n"
        appendix_content = b"qualification appendix"

        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files=[
                ("file", ("business-license.pdf", license_content, "application/pdf")),
                ("file", ("qualification-appendix.docx", appendix_content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
            ],
        )

        assert uploaded.status_code == 200, uploaded.text
        attachments = uploaded.json()["metadata"]["attachments"]
        assert [item["original_filename"] for item in attachments[-2:]] == [
            "business-license.pdf",
            "qualification-appendix.docx",
        ]
        assert all(len(item["sha256"]) == 64 for item in attachments[-2:])

        downloaded = [
            client.get(
                f"/api/enterprise/evidence/{evidence_id}/files/{item['id']}",
                headers=collector,
            )
            for item in attachments[-2:]
        ]
        assert [response.status_code for response in downloaded] == [200, 200]
        assert [response.content for response in downloaded] == [
            license_content,
            appendix_content,
        ]


def test_enterprise_evidence_deletes_one_attachment_but_keeps_record_and_other_files(tmp_path):
    storage_root = tmp_path / "objects"
    with build_client(tmp_path, storage_root=storage_root) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]
        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files=[
                ("file", ("business-license.pdf", b"license", "application/pdf")),
                ("file", ("qualification-certificate.pdf", b"certificate", "application/pdf")),
            ],
        )
        assert uploaded.status_code == 200, uploaded.text
        first, second = uploaded.json()["metadata"]["attachments"][-2:]
        first_file = storage_root / first["storage_key"]
        second_file = storage_root / second["storage_key"]
        assert first_file.exists()
        assert second_file.exists()

        forbidden = client.delete(
            f"/api/enterprise/evidence/{evidence_id}/files/{first['id']}",
            headers=collector,
        )
        assert forbidden.status_code == 403
        assert first_file.exists()

        deleted = client.delete(
            f"/api/enterprise/evidence/{evidence_id}/files/{first['id']}",
            headers=admin,
        )
        assert deleted.status_code == 200, deleted.text
        remaining = deleted.json()
        assert remaining["id"] == evidence_id
        assert [item["id"] for item in remaining["metadata"]["attachments"]] == [second["id"]]
        assert remaining["source_file"] == "qualification-certificate.pdf"
        assert not first_file.exists()
        assert second_file.exists()
        assert client.get(
            f"/api/enterprise/evidence/{evidence_id}/files/{first['id']}",
            headers=collector,
        ).status_code == 404
        assert client.get(
            f"/api/enterprise/evidence/{evidence_id}/files/{second['id']}",
            headers=collector,
        ).content == b"certificate"
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        assert any(
            event["action"] == "enterprise_evidence.file_deleted"
            and event["entity_id"] == str(evidence_id)
            for event in audit_rows
        )


def test_project_package_preserves_each_file_relative_path(tmp_path):
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        project = client.post(
            "/api/enterprise/evidence",
            headers=admin,
            json={
                "evidence_type": "performance",
                "name": "滨湖新区道路绿化提升项目",
                "reference_no": "ZH-2025-018",
                "valid_until": None,
                "status": "needs_review",
                "source_file": "",
                "metadata": {
                    "record_kind": "project_package",
                    "project": {
                        "category": "道路绿化",
                        "region": "合肥市",
                        "owner": "合肥市某建设单位",
                        "contract_amount": 28_600_000,
                        "completion_date": "2025-06-30",
                    },
                },
            },
        )
        assert project.status_code == 201, project.text

        uploaded = client.post(
            f"/api/enterprise/evidence/{project.json()['id']}/file",
            headers=admin,
            files=[
                ("file", ("contract.pdf", b"contract", "application/pdf")),
                ("file", ("acceptance.jpg", b"acceptance", "image/jpeg")),
                ("relative_path", (None, "滨湖项目/合同/contract.pdf")),
                ("relative_path", (None, "滨湖项目/验收/acceptance.jpg")),
            ],
        )

        assert uploaded.status_code == 200, uploaded.text
        attachments = uploaded.json()["metadata"]["attachments"]
        assert [item["relative_path"] for item in attachments] == [
            "滨湖项目/合同/contract.pdf",
            "滨湖项目/验收/acceptance.jpg",
        ]


def test_project_package_rejects_unsafe_relative_path(tmp_path):
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        evidence_id = client.get("/api/enterprise/evidence", headers=admin).json()[0]["id"]

        uploaded = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files=[
                ("file", ("contract.pdf", b"contract", "application/pdf")),
                ("relative_path", (None, "../contract.pdf")),
            ],
        )

        assert uploaded.status_code == 422
        assert "文件路径" in uploaded.json()["detail"]


def test_project_folder_upload_creates_one_package_and_reads_the_whole_folder(tmp_path):
    contract = docx_bytes("滨湖新区道路绿化提升项目施工合同，合同金额 2860 万元。")
    bill = xlsx_bytes("乔木栽植 120 株")
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        payload = {
            "evidence_type": "performance",
            "name": "滨湖新区道路绿化提升项目",
            "reference_no": "ZH-2026-021",
            "valid_until": None,
            "status": "needs_review",
            "source_file": "",
            "metadata": {
                "record_kind": "project_package",
                "project": {
                    "category": "道路绿化",
                    "region": "安徽省合肥市",
                    "owner": "合肥市某建设单位",
                    "contract_amount": 28_600_000,
                    "completion_date": "2026-06-30",
                },
            },
        }

        uploaded = client.post(
            "/api/enterprise/project-packages/folder",
            headers=admin,
            files=[
                ("file", ("施工合同.docx", contract, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
                ("file", ("工程量清单.xlsx", bill, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
                ("file", ("现场照片.jpg", b"\xff\xd8\xffphoto", "image/jpeg")),
                ("relative_path", (None, "滨湖项目/合同/施工合同.docx")),
                ("relative_path", (None, "滨湖项目/清单/工程量清单.xlsx")),
                ("relative_path", (None, "滨湖项目/现场资料/现场照片.jpg")),
                ("payload", (None, json.dumps(payload, ensure_ascii=False))),
            ],
        )

        assert uploaded.status_code == 201, uploaded.text
        package = uploaded.json()
        attachments = package["metadata"]["attachments"]
        ingestion = package["metadata"]["ingestion"]
        assert package["name"] == "滨湖新区道路绿化提升项目"
        assert [item["relative_path"] for item in attachments] == [
            "滨湖项目/合同/施工合同.docx",
            "滨湖项目/清单/工程量清单.xlsx",
            "滨湖项目/现场资料/现场照片.jpg",
        ]
        assert ingestion["folder_name"] == "滨湖项目"
        assert ingestion["file_count"] == 3
        assert len(ingestion["manifest_hash"]) == 64
        assert ingestion["status"] == "ready_with_warnings"
        assert package["status"] == "valid"
        assert package["metadata"]["auto_approval"]["status"] == "approved"

        evidence = client.get("/api/enterprise/evidence", headers=admin).json()
        assert sum(item["id"] == package["id"] for item in evidence) == 1
        runs = client.get("/api/agents/runs", headers=admin).json()
        task = next(run for run in runs if run["id"] == ingestion["task_id"])
        assert task["agent_type"] == "project_package_parse"
        assert task["completed_steps"] == ["inventory", "parse", "assemble_context", "analysis"]
        assert task["status"] == "completed"
        assert task["result"]["file_count"] == 3
        assert len(task["result"]["files"]) == 3
        assert {item["relative_path"] for item in task["result"]["files"]} == {
            "滨湖项目/合同/施工合同.docx",
            "滨湖项目/清单/工程量清单.xlsx",
            "滨湖项目/现场资料/现场照片.jpg",
        }


def test_project_folder_upload_rejects_mixed_folder_roots_without_creating_a_record(tmp_path):
    with build_client(tmp_path, storage_root=tmp_path / "objects") as client:
        admin = login(client, "admin")
        before = client.get("/api/enterprise/evidence", headers=admin).json()
        payload = {
            "evidence_type": "performance",
            "name": "混合目录测试",
            "status": "needs_review",
            "metadata": {"record_kind": "project_package", "project": {}},
        }

        response = client.post(
            "/api/enterprise/project-packages/folder",
            headers=admin,
            files=[
                ("file", ("合同.pdf", b"contract", "application/pdf")),
                ("file", ("验收.pdf", b"acceptance", "application/pdf")),
                ("relative_path", (None, "项目甲/合同/合同.pdf")),
                ("relative_path", (None, "项目乙/验收/验收.pdf")),
                ("payload", (None, json.dumps(payload, ensure_ascii=False))),
            ],
        )

        assert response.status_code == 422
        assert "同一个文件夹" in response.json()["detail"]
        after = client.get("/api/enterprise/evidence", headers=admin).json()
        assert len(after) == len(before)


def test_enterprise_evidence_delete_requires_admin_and_removes_record_files_and_tasks(tmp_path):
    storage_root = tmp_path / "objects"
    with build_client(tmp_path, storage_root=storage_root) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        payload = {
            "evidence_type": "performance",
            "name": "待删除项目资料包",
            "status": "needs_review",
            "metadata": {"record_kind": "project_package", "project": {}},
        }
        uploaded = client.post(
            "/api/enterprise/project-packages/folder",
            headers=admin,
            files=[
                ("file", ("合同.pdf", b"contract", "application/pdf")),
                ("relative_path", (None, "待删除项目/合同/合同.pdf")),
                ("payload", (None, json.dumps(payload, ensure_ascii=False))),
            ],
        )
        assert uploaded.status_code == 201, uploaded.text
        item = uploaded.json()
        evidence_id = item["id"]
        sibling = client.post(
            "/api/enterprise/evidence",
            headers=admin,
            json={
                "evidence_type": "performance",
                "name": "保留的其他项目",
                "status": "needs_review",
                "metadata": {"record_kind": "project_package", "project": {}},
            },
        )
        assert sibling.status_code == 201, sibling.text
        sibling_id = sibling.json()["id"]
        attachment = item["metadata"]["attachments"][0]
        stored_file = storage_root / attachment["storage_key"]
        task_id = item["metadata"]["ingestion"]["task_id"]
        assert stored_file.exists()

        forbidden = client.delete(f"/api/enterprise/evidence/{evidence_id}", headers=collector)
        assert forbidden.status_code == 403
        assert stored_file.exists()

        deleted = client.delete(f"/api/enterprise/evidence/{evidence_id}", headers=admin)
        assert deleted.status_code == 204, deleted.text
        remaining_records = client.get("/api/enterprise/evidence", headers=admin).json()
        assert all(record["id"] != evidence_id for record in remaining_records)
        assert any(record["id"] == sibling_id for record in remaining_records)
        assert not stored_file.exists()
        assert all(
            run["id"] != task_id
            for run in client.get("/api/agents/runs", headers=admin).json()
        )
        audit_rows = client.get("/api/admin/audit", headers=admin).json()
        assert any(
            event["action"] == "enterprise_evidence.deleted"
            and event["entity_id"] == str(evidence_id)
            for event in audit_rows
        )


def test_incomplete_hard_qualification_enters_needs_data_after_collector_follow_up(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        incomplete = next(
            item
            for item in client.get("/api/opportunities", headers=collector).json()
            if item["qualification"]["overall"] == "insufficient_data"
        )

        response = client.post(
            f"/api/opportunities/{incomplete['id']}/confirm", headers=collector
        )

        assert response.status_code == 200
        assert response.json()["status"] == "needs_data"
        assert response.json()["screening_review_status"] == "follow_up"


def test_followed_up_materials_can_move_directly_into_drafting(tmp_path):
    with build_client(tmp_path) as client:
        collector = login(client, "neiqin")
        writer = login(client, "bianzhi")
        incomplete = next(
            item
            for item in client.get("/api/opportunities", headers=collector).json()
            if item["qualification"]["overall"] == "insufficient_data"
        )

        assert client.post(
            f"/api/opportunities/{incomplete['id']}/confirm", headers=collector
        ).json()["status"] == "needs_data"

        response = client.post(
            f"/api/opportunities/{incomplete['id']}/materials/confirm", headers=writer
        )

        assert response.status_code == 200, response.text
        assert response.json()["status"] == "drafting"


def test_actual_bid_result_values_are_persisted_for_future_calibration(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意立项"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)
        draft = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "标准母版"},
        ).json()
        client.post(f"/api/opportunities/{opportunity_id}/review", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/final-decision",
            headers=admin,
            json={"approve": True, "reason": "审核通过", "version_id": draft["current_version"]["id"]},
        )
        client.post(f"/api/opportunities/{opportunity_id}/mark-uploaded", headers=admin)

        recorded = client.post(
            f"/api/opportunities/{opportunity_id}/result",
            headers=admin,
            json={
                "result": "won",
                "actual_cost": 20_500_000,
                "actual_revenue": 28_600_000,
                "payment_days": 120,
            },
        )

        assert recorded.status_code == 200, recorded.text
        assert recorded.json()["result_data"] == {
            "result": "won",
            "actual_cost": 20_500_000,
            "actual_revenue": 28_600_000,
            "payment_days": 120,
        }


def test_qualification_reassessment_uses_only_enterprise_evidence_and_unblocks_gate(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        writer = login(client, "bianzhi")
        evidence_id = next(
            item["id"]
            for item in client.get("/api/enterprise/evidence", headers=admin).json()
            if item["name"] == "市政公用工程施工总承包"
        )
        reviewed = client.post(
            f"/api/enterprise/evidence/{evidence_id}/file",
            headers=admin,
            files={
                "file": (
                    "qualification.docx",
                    docx_bytes("市政公用工程施工总承包资质"),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
        assert reviewed.status_code == 200, reviewed.text
        assert reviewed.json()["metadata"]["auto_approval"]["status"] == "approved"
        imported = client.post(
            "/api/opportunities/import",
            headers=collector,
            json={
                "source_code": "manual",
                "external_id": "QUAL-001",
                "title": "合肥市道路绿化资格核验项目",
                "region": "合肥市",
                "amount": 20_000_000,
                "deadline": "2026-10-20T09:30:00+08:00",
                "source_url": "https://example.invalid/qualification/1",
            },
        ).json()
        payload = {
            "requirements": [
                {"name": "市政公用工程施工总承包", "required": True}
            ]
        }

        forbidden = client.put(
            f"/api/opportunities/{imported['id']}/qualification-assessment",
            headers=writer,
            json=payload,
        )
        assessed = client.put(
            f"/api/opportunities/{imported['id']}/qualification-assessment",
            headers=collector,
            json=payload,
        )

        assert forbidden.status_code == 403
        assert assessed.status_code == 200, assessed.text
        assert assessed.json()["qualification"]["overall"] == "met"
        assert assessed.json()["qualification"]["items"][0]["evidence"] == "qualification.docx"
        confirmed = client.post(
            f"/api/opportunities/{imported['id']}/confirm", headers=collector
        )
        assert confirmed.status_code == 200
        assert confirmed.json()["status"] == "ready_for_decision"


def test_result_endpoint_rejects_unknown_outcome(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]

        response = client.post(
            f"/api/opportunities/{opportunity_id}/result",
            headers=admin,
            json={"result": "cancelled"},
        )

        assert response.status_code == 422
        assert "result" in response.text


def test_expired_enterprise_evidence_blocks_qualification_reassessment(tmp_path):
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        collector = login(client, "neiqin")
        evidence_name = "城市园林绿化项目业绩（已过期样例）"
        created = client.post(
            "/api/enterprise/evidence",
            headers=admin,
            json={
                "evidence_type": "performance",
                "name": evidence_name,
                "status": "expired",
                "source_file": "过期业绩证明.pdf",
            },
        )
        assert created.status_code == 201, created.text
        imported = client.post(
            "/api/opportunities/import",
            headers=collector,
            json={
                "source_code": "manual",
                "external_id": "QUAL-EXPIRED-001",
                "title": "安徽省道路绿化过期资料核验项目",
                "region": "合肥市",
                "amount": 18_000_000,
                "deadline": "2026-11-20T09:30:00+08:00",
                "source_url": "https://example.invalid/qualification/expired",
            },
        ).json()

        response = client.put(
            f"/api/opportunities/{imported['id']}/qualification-assessment",
            headers=collector,
            json={"requirements": [{"name": evidence_name, "required": True}]},
        )

        assert response.status_code == 200, response.text
        assert response.json()["qualification"]["overall"] == "insufficient_data"
        assert response.json()["status"] == "needs_data"


def test_drafting_and_review_model_calls_are_auditable(tmp_path):
    with build_client(tmp_path, model_gateway=StructuredGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意立项"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)
        draft = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "使用已审核企业资料"},
        )
        assert draft.status_code == 200, draft.text
        reviewed = client.post(
            f"/api/opportunities/{opportunity_id}/review", headers=admin
        )
        assert reviewed.status_code == 200, reviewed.text

        response = client.get("/api/admin/model-calls", headers=admin)

        assert response.status_code == 200, response.text
        calls = response.json()
        assert [call["purpose"] for call in calls[:2]] == ["review", "draft"]
        assert all(call["opportunity_id"] == opportunity_id for call in calls[:2])
        assert all(call["route"] == "external" for call in calls[:2])
        assert all(len(call["input_hash"]) == 64 for call in calls[:2])
        assert all(len(call["output_hash"]) == 64 for call in calls[:2])


def test_review_applies_human_rules_and_redacts_rule_text_from_audit(tmp_path):
    gateway = StructuredGateway()
    captured: dict[str, object] = {}
    original_execute = gateway.execute

    def capture_execute(**kwargs):
        if kwargs["task"] == "review":
            captured.update(kwargs)
        return original_execute(**kwargs)

    gateway.execute = capture_execute
    rule_text = "不得出现公司名称；不得出现项目地域名称"
    with build_client(tmp_path, model_gateway=gateway) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意立项"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)
        draft = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "施工组织设计初稿"},
        )
        assert draft.status_code == 200, draft.text
        reviewed = client.post(
            f"/api/opportunities/{opportunity_id}/review",
            headers=admin,
            json={"rules": rule_text, "roles": ["site_technical_lead", "evaluation_expert"]},
        )
        assert reviewed.status_code == 200, reviewed.text

        assert rule_text in str(captured["task_instruction"])
        assert "项目现场施工技术负责人" in str(captured["task_instruction"])
        assert "评标专家" in str(captured["task_instruction"])
        assert "manual_review_rules" in captured["sent_fields"]
        events = client.get("/api/admin/audit", headers=admin).json()
        event = next(item for item in events if item["action"] == "document.reviewed")
        assert event["detail"]["manual_rule_count"] == 2
        assert event["detail"]["manual_rules_hash"]
        assert rule_text not in json.dumps(event, ensure_ascii=False)


def test_manual_source_scan_is_dispatched_to_the_persistent_queue_in_celery_mode(tmp_path):
    dispatched: list[tuple[str, str]] = []

    def dispatch(mode: str, task_id: str) -> None:
        dispatched.append((mode, task_id))

    with build_client(
        tmp_path,
        agent_dispatcher=dispatch,
        agent_execution_mode="celery",
    ) as client:
        collector = login(client, "neiqin")

        response = client.post("/api/agents/run", headers=collector)

        assert response.status_code == 200, response.text
        task = response.json()
        assert task["status"] == "queued"
        assert task["result"] == {}
        assert dispatched == [("daily_collect", task["id"])]


def test_queue_dispatch_failure_is_persisted_for_manual_recovery(tmp_path):
    def failing_dispatch(mode: str, task_id: str) -> None:
        del mode, task_id
        raise ConnectionError("Redis broker unavailable")

    with build_client(
        tmp_path,
        agent_dispatcher=failing_dispatch,
        agent_execution_mode="celery",
    ) as client:
        collector = login(client, "neiqin")

        response = client.post("/api/agents/run", headers=collector)

        assert response.status_code == 503
        runs = client.get("/api/agents/runs", headers=collector).json()
        assert runs[0]["status"] == "failed"
        assert runs[0]["next_step"] == "queue_dispatch"
        assert "Redis broker unavailable" in runs[0]["error"]


def test_seeded_accounts_use_the_configured_initial_password(tmp_path, monkeypatch):
    monkeypatch.setenv("INITIAL_ADMIN_PASSWORD", "Configured-Password-2026")

    with build_client(tmp_path) as client:
        default_password = client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "Zhonghui@2026"},
        )
        configured_password = client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "Configured-Password-2026"},
        )

        assert default_password.status_code == 401
        assert configured_password.status_code == 200


def test_model_gateway_failure_creates_an_audited_human_task(tmp_path):
    agents_module = import_module("app.agents")

    class FailingGateway:
        def execute(self, **kwargs):
            del kwargs
            route = agents_module.ModelRoute(
                route="external",
                provider="enterprise-api",
                model="enterprise-long-context",
                reason="approved_external_task",
            )
            raise agents_module.ModelGatewayError(route, "企业模型网关超时")

    with build_client(tmp_path, model_gateway=FailingGateway()) as client:
        admin = login(client, "admin")
        opportunity_id = client.get("/api/opportunities", headers=admin).json()[0]["id"]
        client.post(f"/api/opportunities/{opportunity_id}/confirm", headers=admin)
        client.post(
            f"/api/opportunities/{opportunity_id}/decision",
            headers=admin,
            json={"approve": True, "reason": "同意立项"},
        )
        client.post(f"/api/opportunities/{opportunity_id}/materials/confirm", headers=admin)

        response = client.post(
            f"/api/opportunities/{opportunity_id}/draft",
            headers=admin,
            json={"notes": "调用企业模型"},
        )

        assert response.status_code == 502
        calls = client.get("/api/admin/model-calls", headers=admin).json()
        assert calls[0]["purpose"] == "draft"
        assert calls[0]["route"] == "external"
        assert calls[0]["success"] is False
        assert "超时" in calls[0]["error"]
        runs = client.get("/api/agents/runs", headers=admin).json()
        assert runs[0]["agent_type"] == "model_draft"
        assert runs[0]["status"] == "failed"
        assert runs[0]["next_step"] == "human_takeover"


class StructuredGateway:
    def __init__(self):
        self.tasks: list[str] = []

    def configuration_status(self):
        return {
            "configured": True,
            "endpoint": "gateway.example.cn",
            "model": "gpt5.6sol",
        }

    def check_connectivity(self):
        agents_module = import_module("app.agents")
        return agents_module.ModelExecution(
            content="OK",
            route="external",
            provider="enterprise-api",
            model="gpt5.6sol",
            data_classification="public",
            sent_fields=["connectivity_probe"],
            latency_ms=8,
        )

    def execute(self, **kwargs):
        agents_module = import_module("app.agents")
        task = kwargs["task"]
        self.tasks.append(task)
        outputs = {
            "notice_analysis": json.dumps(
                {
                    "summary": "安徽道路绿化项目，金额超过一千万元。",
                    "qualification_requirements": ["市政公用工程施工总承包资质"],
                    "risk_factors": ["工期要求待核对"],
                    "citations": ["项目名称与金额字段"],
                },
                ensure_ascii=False,
            ),
            "qualification_analysis": json.dumps(
                {
                    "matches": [
                        {
                            "requirement": "市政公用工程施工总承包资质",
                            "evidence_name": "市政公用工程施工总承包",
                            "reason": "语义相关但需人工核对",
                        }
                    ]
                },
                ensure_ascii=False,
            ),
            "financial_risk_analysis": json.dumps(
                {
                    "risk_factors": ["苗木价格波动"],
                    "parameter_suggestions": ["核实养护期成本"],
                    "invented_roi": 999,
                },
                ensure_ascii=False,
            ),
            "project_package_analysis": json.dumps(
                {
                    "summary": "已完工道路绿化项目资料包。",
                    "project_facts": ["包含合同与验收材料"],
                    "missing_items": ["回款证明待核验"],
                    "citations": ["项目资料/合同.docx"],
                },
                ensure_ascii=False,
            ),
            "draft": "测试模型生成的投标文件正文",
            "review": "[]",
        }
        if task not in outputs:
            raise AssertionError(f"测试模型未配置任务输出: {task}")
        content = outputs[task]
        return agents_module.ModelExecution(
            content=content,
            route="external",
            provider="enterprise-api",
            model="gpt5.6sol",
            data_classification="internal",
            sent_fields=kwargs["sent_fields"],
            latency_ms=12,
        )


def test_project_package_and_uploaded_notice_content_are_sent_to_analysis(tmp_path):
    gateway = StructuredGateway()
    captured: dict[str, str] = {}
    original_execute = gateway.execute

    def capture_execute(**kwargs):
        captured[kwargs["task"]] = kwargs["tender_text"]
        return original_execute(**kwargs)

    gateway.execute = capture_execute
    document = Document()
    document.add_paragraph("乔木栽植 120 株，养护期两年。")
    stream = BytesIO()
    document.save(stream)
    content = stream.getvalue()

    with build_client(
        tmp_path,
        storage_root=tmp_path / "objects",
        model_gateway=gateway,
    ) as client:
        admin = login(client, "admin")
        package_payload = {
            "evidence_type": "performance",
            "name": "道路绿化业绩包",
            "status": "needs_review",
            "metadata": {"record_kind": "project_package", "project": {}},
        }
        package = client.post(
            "/api/enterprise/project-packages/folder",
            headers=admin,
            files=[
                ("file", ("施工方案.docx", content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
                ("relative_path", (None, "业绩项目/施工方案.docx")),
                ("payload", (None, json.dumps(package_payload, ensure_ascii=False))),
            ],
        )
        assert package.status_code == 201, package.text
        assert package.json()["metadata"]["ai_analysis"]["summary"].startswith("已完工")
        assert "乔木栽植 120 株" in captured["project_package_analysis"]

        notice_payload = {
            "source_code": "manual",
            "external_id": "MANUAL-AI-001",
            "title": "人工尽调道路绿化工程",
            "region": "合肥市",
            "amount": 20_000_000,
            "deadline": "2026-12-20T09:30:00+08:00",
            "source_url": "https://example.invalid/manual-ai-001",
        }
        notice = client.post(
            "/api/opportunities/manual-upload",
            headers=admin,
            files=[
                ("file", ("招标文件.docx", content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
                ("payload", (None, json.dumps(notice_payload, ensure_ascii=False))),
            ],
        )
        assert notice.status_code == 201, notice.text
        assert "乔木栽植 120 株" in captured["notice_analysis"]

        client.post(
            f"/api/opportunities/{notice.json()['id']}/materials/confirm",
            headers=admin,
        )
        draft = client.post(
            f"/api/opportunities/{notice.json()['id']}/draft",
            headers=admin,
            json={"notes": "使用已审核材料"},
        )
        assert draft.status_code == 200, draft.text
        assert "乔木栽植 120 株" in captured["draft"]


def test_admin_can_inspect_and_test_model_gateway_without_secret_exposure(tmp_path):
    gateway = StructuredGateway()
    with build_client(tmp_path, model_gateway=gateway) as client:
        admin = login(client, "admin")

        status_response = client.get("/api/admin/model-gateway", headers=admin)
        test_response = client.post("/api/admin/model-gateway/test", headers=admin)

        assert status_response.status_code == 200
        assert status_response.json() == {
            "configured": True,
            "endpoint": "gateway.example.cn",
            "model": "gpt5.6sol",
            "data_classification": "restricted",
            "external_calls_enabled": False,
        }
        assert test_response.status_code == 200
        assert test_response.json()["status"] == "connected"
        assert "secret" not in (status_response.text + test_response.text).lower()
        calls = client.get("/api/admin/model-calls", headers=admin).json()
        assert calls[0]["purpose"] == "connectivity"
        assert calls[0]["opportunity_id"] is None
        runtime = client.get("/api/opportunities/model-status", headers=admin)
        assert runtime.status_code == 200
        assert runtime.json()["status"] == "connected"
        assert runtime.json()["last_call_success"] is True


def test_audit_and_model_call_errors_are_redacted(tmp_path):
    from app.database import Database
    from app.services import audit, record_model_call

    database_url = f"sqlite:///{tmp_path / 'test.db'}"
    with build_client(tmp_path) as client:
        admin = login(client, "admin")
        database = Database(database_url)
        with database.session() as db:
            audit(
                db,
                "agent.secret_probe",
                entity_type="agent_task",
                entity_id="redact-test",
                detail={
                    "api_key": "sk-test-secret-value",
                    "prompt": "完整敏感提示词",
                    "nested": {"authorization": "Bearer token-secret-value"},
                    "message": "upstream error contains sk-test-secret-value",
                },
            )
            record_model_call(
                db,
                purpose="connectivity",
                opportunity_id=None,
                document_version_id=None,
                input_data={"prompt": "完整敏感提示词"},
                output_data="",
                sent_fields=["connectivity_probe"],
                error="Authorization failed for sk-test-secret-value",
                success=False,
            )
            db.commit()

        audit_response = client.get("/api/admin/audit", headers=admin)
        calls_response = client.get("/api/admin/model-calls", headers=admin)

        assert audit_response.status_code == 200
        assert calls_response.status_code == 200
        serialized = audit_response.text + calls_response.text
        assert "sk-test-secret-value" not in serialized
        assert "Bearer token-secret-value" not in serialized
        assert "完整敏感提示词" not in serialized
        assert "完整提示词不入审计" in audit_response.text


def test_notice_and_qualification_ai_are_structured_and_audited(tmp_path):
    gateway = StructuredGateway()
    with build_client(tmp_path, model_gateway=gateway) as client:
        admin = login(client, "admin")
        imported = client.post(
            "/api/opportunities/import",
            headers=admin,
            json={
                "source_code": "test-source",
                "external_id": "AI-001",
                "title": "合肥市道路绿化提升工程",
                "region": "合肥市",
                "amount": 28_600_000,
                "deadline": "2026-11-20T09:30:00+08:00",
                "source_url": "https://example.invalid/notices/ai-001",
            },
        )
        assert imported.status_code == 201, imported.text
        opportunity = imported.json()
        assert opportunity["ai_analysis"]["summary"].startswith("安徽道路绿化")

        qualification = client.put(
            f"/api/opportunities/{opportunity['id']}/qualification-assessment",
            headers=admin,
            json={
                "requirements": [
                    {"name": "市政公用工程施工总承包资质", "required": True}
                ]
            },
        )
        assert qualification.status_code == 200, qualification.text
        qualification_item = qualification.json()["qualification"]["items"][0]
        assert qualification_item["verdict"] == "insufficient_data"
        assert qualification_item["ai_advice"]["evidence_name"] == "市政公用工程施工总承包"

        calls = client.get("/api/admin/model-calls", headers=admin).json()
        purposes = {call["purpose"] for call in calls}
        assert {"notice_analysis", "qualification_analysis"} <= purposes
