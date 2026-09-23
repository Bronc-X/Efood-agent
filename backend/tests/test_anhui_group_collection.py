from __future__ import annotations

from datetime import date
from importlib import import_module

import httpx
import pytest
from sqlalchemy import func, select


SITE = "https://www.ahggzyjt.com"
TARGET_DATE = date(2026, 9, 14)
DETAIL_URL = (
    f"{SITE}/jiaoyxx/020001/020001003/20260914/"
    "5257d1f4-725a-488c-add6-f9b57a02cbe6.html"
)


def module():
    return import_module("app.anhui_group")


def listing_html() -> str:
    return f"""
    <html><body>
      <ul>
        <li><a href="{DETAIL_URL}">安徽省道路绿化提升工程招标公告</a><span>2026-09-14 16:20</span></li>
        <li><a href="/jiaoyxx/020001/020001003/20260913/old.html">历史公告</a></li>
      </ul>
      <a href="/jiaoyxx/020001/020001003/index_2.html">下一页</a>
    </body></html>
    """


def detail_html() -> str:
    return """
    <html><head><title>安徽省道路绿化提升工程招标公告</title></head><body>
      <main id="content">
        <h1>安徽省道路绿化提升工程招标公告</h1>
        <p>项目编号：AHJT-2026-0914</p>
        <p>招标人：安徽省建设单位</p>
        <p>建设地点：安徽省合肥市</p>
        <p>合同估算价：2580万元</p>
        <p>招标范围：道路绿化及景观提升工程。</p>
        <p>投标截止时间：2026年10月10日 09时30分</p>
        <section><h2>投标人资格要求</h2><p>企业须具备园林绿化类似项目业绩。</p></section>
        <section><h2>详细评审标准</h2><p>项目经理业绩、企业荣誉和人员职称证书参与评分。</p></section>
        <div class="attachments">
          <a href="/download/file?id=tender-1" title="招标文件下载">招标文件下载</a>
          <a href="/download/manual.pdf" title="投标工具操作手册.pdf">操作手册</a>
        </div>
      </main>
    </body></html>
    """


@pytest.mark.asyncio
async def test_adapter_discovers_previous_day_notices_across_listing_pages():
    item = module()
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        if request.url.path.endswith("index_2.html"):
            return httpx.Response(200, text="<html><body>没有更多公告</body></html>")
        return httpx.Response(200, text=listing_html())

    adapter = item.AnhuiGroupAdapter(
        transport=httpx.MockTransport(handler), request_delay=0
    )
    records = await adapter.list_notices(TARGET_DATE)

    assert [record.external_id for record in records] == [
        "5257d1f4-725a-488c-add6-f9b57a02cbe6"
    ]
    assert records[0].published_at.isoformat().startswith("2026-09-14T16:20")
    assert any(url.endswith("index_2.html") for url in calls)


def test_detail_parser_reads_bottom_pdf_qualification_and_review_criteria():
    item = module()

    detail = item.parse_anhui_group_detail(detail_html(), detail_url=DETAIL_URL)

    assert detail.project_number == "AHJT-2026-0914"
    assert detail.amount == 25_800_000
    assert detail.deadline.isoformat().startswith("2026-10-10T09:30")
    assert "类似项目业绩" in detail.qualification_text
    assert "企业荣誉" in detail.evaluation_criteria_text
    assert [attachment.filename for attachment in detail.attachments] == [
        "招标文件下载.pdf"
    ]
    assert detail.attachments[0].attachment_id == "tender-1"


@pytest.mark.asyncio
async def test_manual_detail_url_collects_pdf_and_waits_for_scheduled_analysis(tmp_path):
    item = module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/download/file":
            return httpx.Response(200, content=b"%PDF-1.4\nvalid tender")
        return httpx.Response(200, text=detail_html())

    adapter = item.AnhuiGroupAdapter(
        transport=httpx.MockTransport(handler), request_delay=0
    )
    database = database_module.Database(f"sqlite:///{tmp_path / 'anhui-group.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        summary = await item.collect_anhui_group_notices(
            db,
            adapter=adapter,
            storage=storage,
            target_date=TARGET_DATE,
            source_url=DETAIL_URL,
        )
        opportunity = db.scalar(
            select(models.Opportunity).where(
                models.Opportunity.source_code == "ahggzyjt"
            )
        )

        assert summary.new == 1
        assert opportunity.collection_status == "complete"
        assert opportunity.due_diligence_status == "pending"
        assert opportunity.crawl_date == TARGET_DATE
        assert "企业荣誉" in opportunity.collection_detail["evaluation_criteria_text"]
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 1
        assert db.get(models.Source, "ahggzyjt").base_url.endswith("/020001003/")


@pytest.mark.asyncio
async def test_nine_collection_waits_and_scheduled_task_runs_due_diligence(tmp_path):
    item = module()
    hefei = import_module("app.hefei")
    scanning = import_module("app.scanning")
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    class FakeAdapter:
        def __init__(self, prefix):
            self.prefix = prefix

        async def list_notices(self, target_date):
            return [
                hefei.HefeiNotice(
                    external_id=f"{self.prefix}-notice",
                    title=f"{self.prefix} 道路绿化工程",
                    region="安徽省",
                    project_number=f"{self.prefix}-001",
                    published_at=hefei.datetime(
                        target_date.year,
                        target_date.month,
                        target_date.day,
                        tzinfo=hefei.SHANGHAI,
                    ),
                    source_url=(
                        f"https://ggzy.hefei.gov.cn/{self.prefix}.html"
                        if self.prefix == "hefei"
                        else DETAIL_URL
                    ),
                )
            ]

        async def fetch_detail(self, _notice):
            return hefei.HefeiDetail(
                html_snapshot=f"<main>{self.prefix}</main>",
                text=self.prefix,
                project_number=f"{self.prefix}-001",
                tenderer="建设单位",
                location="安徽省合肥市",
                amount=20_000_000,
                deadline=None,
                scope="道路绿化",
                qualification_text="企业须具备类似项目业绩。",
                evaluation_criteria_text="企业荣誉参与评分。",
                attachments=[
                    hefei.HefeiAttachment(
                        "招标文件.pdf",
                        f"https://ggzy.hefei.gov.cn/{self.prefix}.pdf",
                        f"{self.prefix}-file",
                    )
                ],
            )

        async def download_pdf(self, _attachment):
            return b"%PDF-1.4\nnot fully parsed"

    database = database_module.Database(f"sqlite:///{tmp_path / 'split-schedule.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        db.add(
            models.Source(
                code="hefei",
                name="合肥",
                base_url="https://ggzy.hefei.gov.cn/",
                enabled=True,
            )
        )
        collection_task = models.AgentTask(
            agent_type="source_scan",
            status="queued",
            completed_steps=[],
            next_step="fetch",
            payload={"mode": "daily_collect", "target_date": TARGET_DATE.isoformat()},
            result={},
        )
        db.add(collection_task)
        db.commit()

        await scanning.execute_daily_collection(
            db,
            collection_task,
            hefei_adapter=FakeAdapter("hefei"),
            anhui_group_adapter=FakeAdapter("anhui"),
            storage=storage,
        )

        assert collection_task.status == "waiting_human"
        assert collection_task.next_step == "scheduled_due_diligence_0910"
        assert db.scalar(select(func.count(models.Opportunity.id))) == 2
        assert db.scalar(
            select(func.count(models.AgentTask.id)).where(
                models.AgentTask.agent_type == "opportunity_due_diligence"
            )
        ) == 0

        diligence_task = models.AgentTask(
            agent_type="scheduled_due_diligence",
            status="queued",
            completed_steps=[],
            next_step="due_diligence",
            payload={
                "mode": "daily_due_diligence",
                "target_date": TARGET_DATE.isoformat(),
            },
            result={},
        )
        db.add(diligence_task)
        db.commit()
        scanning.execute_scheduled_due_diligence(
            db, diligence_task, storage=storage
        )

        assert diligence_task.status == "waiting_human"
        assert diligence_task.next_step == "collector_review"
        assert diligence_task.result["total"] == 2
        assert db.scalar(
            select(func.count(models.AgentTask.id)).where(
                models.AgentTask.agent_type == "opportunity_due_diligence"
            )
        ) == 2


@pytest.mark.parametrize(
    "url",
    [
        "http://www.ahggzyjt.com/jiaoyxx/020001/020001003/",
        "https://evil.example/jiaoyxx/020001/020001003/",
        "https://www.ahggzyjt.com/unconfigured/category/",
    ],
)
def test_adapter_rejects_non_https_external_and_unconfigured_urls(url):
    with pytest.raises(module().AnhuiGroupCollectionError):
        module().normalize_anhui_group_url(url)


def test_source_url_accepts_site_root_and_detail_without_html_suffix():
    item = module()
    assert item.normalize_anhui_group_url("https://www.ahggzyjt.com").endswith(
        "/jiaoyxx/020001/020001003/"
    )
    assert item.normalize_anhui_group_url(DETAIL_URL.removesuffix(".html")).endswith(
        ".html"
    )


@pytest.mark.asyncio
async def test_adapter_reports_local_server_connection_failure_separately():
    item = module()
    attempts = 0

    def connection_handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ConnectError("blocked", request=request)

    adapter = item.AnhuiGroupAdapter(
        transport=httpx.MockTransport(connection_handler),
        request_delay=0,
    )
    with pytest.raises(
        item.AnhuiGroupCollectionError,
        match="本地服务器无法连接安徽交易集团",
    ):
        await adapter.list_notices(TARGET_DATE)
    assert attempts == 3
