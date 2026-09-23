from __future__ import annotations

import json
from datetime import date
from importlib import import_module

import httpx
import pytest
from sqlalchemy import func, select


SITE = "https://ggzy.hefei.gov.cn"
TARGET_DATE = date(2026, 8, 24)


def hefei_module():
    try:
        return import_module("app.hefei")
    except ImportError as exc:
        pytest.fail(f"Hefei source adapter is not implemented: {exc}")


def wrapped(value: object) -> dict:
    custom = str(value) if isinstance(value, int) else json.dumps(value, ensure_ascii=False)
    return {"controls": [], "custom": custom, "status": {"code": "200"}}


def listing(info_id: str, *, title: str = "合肥市道路绿化提升工程") -> dict:
    return {
        "categorynum": "002001001",
        "infoid": info_id,
        "title": title,
        "infod": "合肥",
        "infodate": "2026-08-24 17:20",
        "infodate2": "2026-08-24",
        "projectno": "2026BFAAZ50001",
    }


def detail_html(
    *,
    amount: str = "2315万元",
    attachment_name: str = "招标文件正文.pdf",
    include_second_tender: bool = True,
) -> str:
    second_tender = (
        '<a href="/files/tender-2" title="第二册招标文件.PDF">第二册招标文件.PDF</a>'
        if include_second_tender
        else ""
    )
    return f"""
    <html><body>
      <div data-id="tab-002001001">
        <h1>合肥市道路绿化提升工程招标公告</h1>
        <p>2.2 招标项目编号：2026BFAAZ50001</p>
        <p>1.4 招标人：合肥市建设单位</p>
        <p>2.5 建设地点：安徽省合肥市包河区</p>
        <p>2.7 合同估算价：{amount}</p>
        <p>2.9 招标范围：道路景观及绿化工程施工。</p>
        <p>投标文件递交的截止时间为2026年09月15日 09时30分。</p>
        <p>3.1 投标人须具备市政公用工程施工总承包二级资质。</p>
        <a href="/EpointWebBuilder/WebbuilderMIS/attach/downloadZtbAttach.jspx?attachGuid=tender-1" title="{attachment_name}">{attachment_name}</a>
        <a href="/EpointWebBuilder/WebbuilderMIS/attach/downloadZtbAttach.jspx?attachGuid=manual-1" title="网上投诉操作手册.pdf">网上投诉操作手册.pdf</a>
        {second_tender}
        <a href="https://evil.example/招标文件.pdf" title="招标文件.pdf">站外文件</a>
      </div>
      <div data-id="tab-002001007">
        <a href="/files/plan.pdf" title="项目招标文件.pdf">项目招标文件.pdf</a>
      </div>
    </body></html>
    """


@pytest.mark.asyncio
async def test_adapter_gets_count_then_uses_twenty_item_one_based_pages():
    module = hefei_module()
    calls: list[tuple[str, dict[str, str]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        calls.append((params.get("cmd", ""), params))
        if params["cmd"] == "getinfojyxxcountZfcg":
            return httpx.Response(200, json=wrapped(21))
        page = int(params["pageIndex"])
        rows = [listing(f"uuid-{page}-{index}") for index in range(20 if page == 1 else 1)]
        return httpx.Response(200, json=wrapped({"infoList": rows}))

    adapter = module.HefeiAdapter(transport=httpx.MockTransport(handler), request_delay=0)
    records = await adapter.list_notices(TARGET_DATE)

    assert len(records) == 21
    assert [call[0] for call in calls] == [
        "getinfojyxxcountZfcg",
        "getinfojyxxlistZfcg",
        "getinfojyxxlistZfcg",
    ]
    list_params = [params for command, params in calls if command.endswith("listZfcg")]
    assert [params["pageIndex"] for params in list_params] == ["1", "2"]
    assert all(params["pageSize"] == "20" for params in list_params)
    assert all(params["Categorynum"] == "002001001" for _, params in calls)
    assert all(params["ggstartdate"] == "2026-08-24" for _, params in calls)


def test_detail_parser_is_scoped_and_extracts_fields_and_only_tender_pdfs():
    module = hefei_module()

    detail = module.parse_hefei_detail(detail_html(), detail_url=f"{SITE}/notice/uuid-1.html")

    assert detail.project_number == "2026BFAAZ50001"
    assert detail.tenderer == "合肥市建设单位"
    assert detail.location == "安徽省合肥市包河区"
    assert detail.amount == 23_150_000
    assert detail.deadline.isoformat().startswith("2026-09-15T09:30:00")
    assert "道路景观及绿化工程施工" in detail.scope
    assert [item.filename for item in detail.attachments] == [
        "招标文件正文.pdf",
        "第二册招标文件.PDF",
    ]
    assert [item.attachment_id for item in detail.attachments] == ["tender-1", "tender-2"]
    assert all(item.url.startswith(SITE) for item in detail.attachments)
    assert 'data-id="tab-002001007"' not in detail.html_snapshot


def test_evaluation_section_recognizes_business_document_detailed_review_heading():
    module = hefei_module()

    section = module._evaluation_criteria_section(
        "商务文件详细评审\n企业业绩得2分，企业荣誉得1分。\n合同条款：按专用合同执行。"
    )

    assert section == "企业业绩得2分，企业荣誉得1分。"


def test_detail_parser_accepts_bottom_extensionless_tender_pdf_and_deduplicates():
    module = hefei_module()
    html = """
    <html><body>
      <div data-id="tab-002001001">
        <p><a href="/download.jspx?attachGuid=duplicate" title="招标文件下载">顶部重复链接</a></p>
        <p><a href="/download.jspx?attachGuid=manual" title="招标文件操作手册.pdf">操作手册</a></p>
        <p><a href="/download.jspx?attachGuid=docx" title="招标文件正文.docx">非 PDF</a></p>
        <div class="detail-attachments">
          <a href="/download.jspx?attachGuid=query-name&amp;fileName=项目招标文件.pdf">点击下载</a>
          <a href="/download.jspx?attachGuid=duplicate" title="项目招标文件下载">底部附件</a>
        </div>
      </div>
    </body></html>
    """

    detail = module.parse_hefei_detail(html, detail_url=f"{SITE}/")

    assert [item.filename for item in detail.attachments] == [
        "项目招标文件.pdf",
        "项目招标文件下载.pdf",
    ]
    assert [item.attachment_id for item in detail.attachments] == [
        "query-name",
        "duplicate",
    ]
    assert all(item.url.startswith(f"{SITE}/") for item in detail.attachments)


def test_detail_parser_keeps_tender_pdf_when_shared_attachment_row_has_manuals():
    module = hefei_module()
    html = """
    <html><body>
      <div data-id="tab-002001001">
        <p>招标项目编号：2026BFLGZ51125</p>
        <div class="attachments">
          附件：
          <a href="/download.jspx?attachGuid=manual-1" title="网上异议操作手册.pdf">网上异议操作手册.pdf</a>
          <a href="/download.jspx?attachGuid=manual-2" title="网上投诉操作手册.pdf">网上投诉操作手册.pdf</a>
          <a href="/download.jspx?attachGuid=tender-real" title="招标文件正文.pdf">招标文件正文.pdf</a>
        </div>
      </div>
    </body></html>
    """

    detail = module.parse_hefei_detail(html, detail_url=f"{SITE}/notice/item.html")

    assert [item.filename for item in detail.attachments] == ["招标文件正文.pdf"]
    assert [item.attachment_id for item in detail.attachments] == ["tender-real"]


@pytest.mark.asyncio
async def test_extensionless_tender_link_is_accepted_only_when_download_is_pdf():
    module = hefei_module()
    attachment = module.parse_hefei_detail(
        """
        <div data-id="tab-002001001">
          <a href="/download.jspx?attachGuid=no-suffix" title="招标文件下载">下载</a>
        </div>
        """,
        detail_url=f"{SITE}/notice/item.html",
    ).attachments[0]

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"%PDF-1.4\nvalid tender")

    adapter = module.HefeiAdapter(transport=httpx.MockTransport(handler), request_delay=0)
    content = await adapter.download_pdf(attachment)

    assert attachment.filename == "招标文件下载.pdf"
    assert content.startswith(b"%PDF-")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status_code", "body", "expected"),
    [
        (200, b"not a pdf", "PDF"),
        (403, b"forbidden", "人工"),
        (429, b"rate limited", "人工"),
    ],
)
async def test_attachment_download_rejects_fake_pdf_and_access_controls(status_code, body, expected):
    module = hefei_module()

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, content=body)

    adapter = module.HefeiAdapter(transport=httpx.MockTransport(handler), request_delay=0)
    attachment = module.HefeiAttachment("招标文件.pdf", f"{SITE}/file.pdf", "file-1")

    with pytest.raises(module.HefeiCollectionError, match=expected):
        await adapter.download_pdf(attachment)


@pytest.mark.asyncio
async def test_attachment_download_rejects_oversized_content_and_retries_timeout_twice():
    module = hefei_module()
    attempts = 0

    def timeout_handler(_: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ReadTimeout("slow")

    adapter = module.HefeiAdapter(
        transport=httpx.MockTransport(timeout_handler),
        request_delay=0,
        max_pdf_bytes=8,
    )
    attachment = module.HefeiAttachment("招标文件.pdf", f"{SITE}/file.pdf", "file-1")
    with pytest.raises(module.HefeiCollectionError, match="重试"):
        await adapter.download_pdf(attachment)
    assert attempts == 3

    def oversized_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"Content-Length": "9"}, content=b"%PDF-1234")

    oversized = module.HefeiAdapter(
        transport=httpx.MockTransport(oversized_handler),
        request_delay=0,
        max_pdf_bytes=8,
    )
    with pytest.raises(module.HefeiCollectionError, match="大小"):
        await oversized.download_pdf(attachment)


@pytest.mark.asyncio
async def test_adapter_reports_local_server_connection_failure_separately():
    module = hefei_module()
    attempts = 0

    def connection_handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ConnectError("blocked", request=request)

    adapter = module.HefeiAdapter(
        transport=httpx.MockTransport(connection_handler),
        request_delay=0,
    )
    with pytest.raises(module.HefeiCollectionError, match="本地服务器无法连接合肥交易中心"):
        await adapter.list_notices(TARGET_DATE)
    assert attempts == 3


@pytest.mark.asyncio
async def test_manual_amount_range_skips_outside_amount_before_archiving(tmp_path):
    module = hefei_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    class FakeAdapter:
        async def list_notices(self, target_date):
            return [module.HefeiNotice.from_mapping(listing("low")), module.HefeiNotice.from_mapping(listing("high"))]

        async def fetch_detail(self, notice):
            amount = 5_000_000 if notice.external_id == "low" else 20_000_000
            return module.HefeiDetail(
                html_snapshot=f"<main>{notice.title}</main>",
                text=notice.title,
                project_number=notice.project_number,
                tenderer=None,
                location=None,
                amount=amount,
                deadline=None,
                scope=None,
                qualification_text="",
                evaluation_criteria_text="",
                attachments=[],
            )

        async def download_pdf(self, attachment):
            raise AssertionError("No attachment should be downloaded")

    database = database_module.Database(f"sqlite:///{tmp_path / 'amount-filter.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        db.add(models.Source(code="hefei", name="合肥", base_url=SITE, enabled=True))
        db.commit()
        result = await module.collect_hefei_notices(
            db,
            adapter=FakeAdapter(),
            storage=storage,
            target_date=TARGET_DATE,
            min_amount=10_000_000,
            max_amount=30_000_000,
        )
        assert result.amount_filtered == 1
        assert result.new == 1
        assert [item.external_id for item in db.scalars(select(models.Opportunity)).all()] == ["high"]


@pytest.mark.asyncio
async def test_collection_persists_every_list_item_and_keeps_partial_failures(tmp_path):
    module = hefei_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    class FakeAdapter:
        async def list_notices(self, target_date):
            assert target_date == TARGET_DATE
            return [
                module.HefeiNotice.from_mapping(listing("ok")),
                module.HefeiNotice.from_mapping(listing("missing")),
                module.HefeiNotice.from_mapping(listing("broken")),
            ]

        async def fetch_detail(self, notice):
            if notice.external_id == "broken":
                raise module.HefeiCollectionError("详情超时")
            html = (
                detail_html()
                if notice.external_id == "ok"
                else detail_html(
                    attachment_name="公告正文.docx",
                    include_second_tender=False,
                )
            )
            return module.parse_hefei_detail(html, detail_url=notice.source_url)

        async def download_pdf(self, attachment):
            return b"%PDF-1.4\nvalid tender"

    database = database_module.Database(f"sqlite:///{tmp_path / 'collection.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        db.add(models.Source(code="hefei", name="合肥", base_url=SITE, enabled=True))
        db.commit()
        result = await module.collect_hefei_notices(
            db,
            adapter=FakeAdapter(),
            storage=storage,
            target_date=TARGET_DATE,
        )

        assert db.scalar(select(func.count(models.Opportunity.id))) == 3
        by_external = {
            item.external_id: item
            for item in db.scalars(select(models.Opportunity)).all()
        }
        assert by_external["ok"].collection_status == "complete"
        assert by_external["missing"].collection_status == "missing_tender_pdf"
        assert by_external["broken"].collection_status == "detail_failed"
        assert by_external["broken"].amount is None
        assert by_external["broken"].deadline is None
        assert result.total == 3
        assert result.new == 3
        assert result.complete == 1
        assert result.missing_attachments == 1
        assert result.failed == 1


@pytest.mark.asyncio
async def test_collection_is_idempotent_and_only_changes_version_when_content_changes(tmp_path):
    module = hefei_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")
    html = detail_html()

    class FakeAdapter:
        async def list_notices(self, _target_date):
            return [module.HefeiNotice.from_mapping(listing("same"))]

        async def fetch_detail(self, notice):
            return module.parse_hefei_detail(html, detail_url=notice.source_url)

        async def download_pdf(self, _attachment):
            return b"%PDF-1.4\nversion"

    database = database_module.Database(f"sqlite:///{tmp_path / 'versions.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    adapter = FakeAdapter()
    with database.session() as db:
        db.add(models.Source(code="hefei", name="合肥", base_url=SITE, enabled=True))
        db.commit()

        first = await module.collect_hefei_notices(db, adapter=adapter, storage=storage, target_date=TARGET_DATE)
        second = await module.collect_hefei_notices(db, adapter=adapter, storage=storage, target_date=TARGET_DATE)
        item = db.scalar(select(models.Opportunity).where(models.Opportunity.external_id == "same"))
        assert item.notice_version == 1
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 2
        assert first.analysis_opportunity_ids == [item.id]
        assert second.analysis_opportunity_ids == []

        html = detail_html(amount="2515万元")
        third = await module.collect_hefei_notices(db, adapter=adapter, storage=storage, target_date=TARGET_DATE)
        db.refresh(item)
        assert item.notice_version == 2
        assert item.amount == 25_150_000
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 4
        assert third.updated == 1
        assert third.analysis_opportunity_ids == [item.id]


@pytest.mark.asyncio
async def test_transient_pdf_download_failure_does_not_create_a_new_notice_version(tmp_path):
    module = hefei_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    class FlakyAdapter:
        def __init__(self):
            self.failed_once = False

        async def list_notices(self, _target_date):
            return [module.HefeiNotice.from_mapping(listing("flaky"))]

        async def fetch_detail(self, notice):
            return module.parse_hefei_detail(detail_html(), detail_url=notice.source_url)

        async def download_pdf(self, attachment):
            if attachment.attachment_id == "tender-1" and not self.failed_once:
                self.failed_once = True
                raise module.HefeiCollectionError("临时下载失败")
            return b"%PDF-1.4\nvalid tender"

    database = database_module.Database(f"sqlite:///{tmp_path / 'flaky.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    adapter = FlakyAdapter()
    with database.session() as db:
        db.add(models.Source(code="hefei", name="合肥", base_url=SITE, enabled=True))
        db.commit()

        first = await module.collect_hefei_notices(
            db, adapter=adapter, storage=storage, target_date=TARGET_DATE
        )
        item = db.scalar(
            select(models.Opportunity).where(models.Opportunity.external_id == "flaky")
        )
        assert item.notice_version == 1
        assert first.failed == 1
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 1

        second = await module.collect_hefei_notices(
            db, adapter=adapter, storage=storage, target_date=TARGET_DATE
        )
        db.refresh(item)
        assert item.notice_version == 1
        assert second.updated == 0
        assert second.complete == 1
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 2


@pytest.mark.asyncio
async def test_daily_scan_archives_notices_runs_due_diligence_and_waits_for_review(tmp_path):
    module = hefei_module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    scanning_module = import_module("app.scanning")
    storage_module = import_module("app.storage")

    class FakeAdapter:
        async def list_notices(self, target_date):
            assert target_date == TARGET_DATE
            return [module.HefeiNotice.from_mapping(listing("daily"))]

        async def fetch_detail(self, notice):
            return module.parse_hefei_detail(
                detail_html(include_second_tender=False),
                detail_url=notice.source_url,
            )

        async def download_pdf(self, _attachment):
            return b"%PDF-1.4\nvalid tender"

    async def unused_fetcher(_url):
        raise AssertionError("daily scan must use the Hefei adapter")

    database = database_module.Database(f"sqlite:///{tmp_path / 'daily.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        source = models.Source(code="hefei", name="合肥", base_url=f"{SITE}/", enabled=True)
        task = models.AgentTask(
            agent_type="source_scan",
            status="queued",
            completed_steps=[],
            next_step="fetch",
            payload={"mode": "daily", "target_date": TARGET_DATE.isoformat()},
            result={},
        )
        db.add_all([source, task])
        db.commit()

        result = await scanning_module.execute_source_scan(
            db,
            task,
            fetcher=unused_fetcher,
            hefei_adapter=FakeAdapter(),
            storage=storage,
        )

        opportunity = db.scalar(
            select(models.Opportunity).where(models.Opportunity.external_id == "daily")
        )
        child = db.scalar(
            select(models.AgentTask).where(
                models.AgentTask.agent_type == "opportunity_due_diligence"
            )
        )
        assert opportunity.published_at.date() == TARGET_DATE
        assert opportunity.crawl_date == TARGET_DATE
        assert opportunity.collection_status == "complete"
        assert opportunity.due_diligence_result["summary"]
        assert opportunity.screening_review_status == "pending"
        assert child.payload["opportunity_id"] == opportunity.id
        assert child.status == "waiting_human"
        assert child.next_step == "collector_review"
        assert result.status == "waiting_human"
        assert result.next_step == "collector_review"
        assert result.result["child_task_ids"] == [child.id]
        assert result.result["message"] == "合肥公告采集与尽调完成，等待内勤审阅"
