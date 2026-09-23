from __future__ import annotations

from datetime import date
from importlib import import_module

import httpx
import pytest
from sqlalchemy import func, select


TARGET_DATE = date(2026, 9, 15)


def module():
    return import_module("app.regional_sources")


@pytest.mark.parametrize(
    ("code", "url"),
    [
        (
            "maanshan",
            "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html",
        ),
        ("luan", "http://ggzy.luan.gov.cn/jyxx/001001/jysearch.html"),
        (
            "chuzhou",
            "https://ggzy.chuzhou.gov.cn/jiaoyixinxi/005001/005001003/"
            "bussinessiBulid.html?cnum=005001003",
        ),
    ],
)
def test_registered_source_urls_are_accepted(code, url):
    item = module()
    config = item.REGIONAL_SOURCE_CONFIGS[code]

    assert item.config_for_source_url(url) == config
    assert item.normalize_regional_source_url(url, config) == url


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.example/masggzynew/jyxx/002001/trade_info.html",
        "http://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html",
        "https://zbcg.mas.gov.cn/unregistered/list.html",
    ],
)
def test_registered_source_rejects_wrong_host_scheme_and_path(url):
    item = module()
    config = item.REGIONAL_SOURCE_CONFIGS["maanshan"]

    with pytest.raises(item.RegionalSourceError):
        item.normalize_regional_source_url(url, config)


def test_generic_parser_reads_target_day_and_bottom_tender_pdf():
    item = module()
    config = item.REGIONAL_SOURCE_CONFIGS["maanshan"]
    listing_url = config.list_url
    detail_url = (
        "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/20260915/notice-1.html"
    )
    listing = f"""
    <ul>
      <li><a href="{detail_url}">道路绿化工程招标公告</a><span>2026-09-15</span></li>
      <li><a href="/masggzynew/jyxx/002001/20260914/old.html">历史公告</a><span>2026-09-14</span></li>
    </ul>
    """
    notices, _ = item.parse_regional_listing(
        listing,
        page_url=listing_url,
        target_date=TARGET_DATE,
        config=config,
    )
    detail = item.parse_regional_detail(
        """
        <main>
          <h1>道路绿化工程招标公告</h1>
          <p>项目编号：MAS-2026-001</p>
          <p>招标人：马鞍山建设单位</p>
          <p>建设地点：马鞍山市</p>
          <p>合同估算价：2600万元</p>
          <h2>投标人资格要求</h2><p>企业须具备类似项目业绩。</p>
          <h2>详细评审标准</h2><p>企业荣誉和人员职称参与评分。</p>
          <a href="/downloads/manual.pdf">投标工具操作手册.pdf</a>
          <a href="/downloads/tender?id=file-1" title="招标文件下载">招标文件下载</a>
        </main>
        """,
        detail_url=detail_url,
        config=config,
    )

    assert [notice.external_id for notice in notices] == ["notice-1"]
    assert detail.project_number == "MAS-2026-001"
    assert detail.amount == 26_000_000
    assert "类似项目业绩" in detail.qualification_text
    assert "企业荣誉" in detail.evaluation_criteria_text
    assert [attachment.filename for attachment in detail.attachments] == [
        "招标文件下载.pdf"
    ]


@pytest.mark.asyncio
async def test_regional_collection_persists_notice_and_pdf(tmp_path):
    item = module()
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")
    config = item.REGIONAL_SOURCE_CONFIGS["maanshan"]
    detail_url = (
        "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/20260915/notice-1.html"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/downloads/tender.pdf":
            return httpx.Response(200, content=b"%PDF-1.4\nvalid tender")
        if request.url.path.endswith("notice-1.html"):
            return httpx.Response(
                200,
                text=(
                    "<main><h1>道路绿化工程招标公告</h1>"
                    "<p>项目编号：MAS-001</p><p>合同估算价：2200万元</p>"
                    "<p>投标人资格要求：类似项目业绩。</p>"
                    '<a href="/downloads/tender.pdf">招标文件.pdf</a></main>'
                ),
            )
        return httpx.Response(
            200,
            text=(
                f'<a href="{detail_url}">道路绿化工程招标公告</a>'
                "<span>2026-09-15</span>"
            ),
        )

    adapter = item.RegionalPortalAdapter(
        config,
        transport=httpx.MockTransport(handler),
        request_delay=0,
    )
    database = database_module.Database(f"sqlite:///{tmp_path / 'regional.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")

    with database.session() as db:
        summary = await item.collect_regional_notices(
            db,
            config=config,
            adapter=adapter,
            storage=storage,
            target_date=TARGET_DATE,
        )

        opportunity = db.scalar(
            select(models.Opportunity).where(
                models.Opportunity.source_code == "maanshan"
            )
        )
        assert summary.new == 1
        assert opportunity.collection_status == "complete"
        assert db.scalar(select(func.count(models.OpportunityAttachment.id))) == 1
        assert db.get(models.Source, "maanshan").crawl_interval_minutes == 1440


@pytest.mark.asyncio
async def test_connection_failure_retries_three_times():
    item = module()
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ConnectError("blocked", request=request)

    adapter = item.RegionalPortalAdapter(
        item.REGIONAL_SOURCE_CONFIGS["chuzhou"],
        transport=httpx.MockTransport(handler),
        request_delay=0,
    )

    with pytest.raises(item.RegionalSourceError, match="本地服务器无法连接滁州市"):
        await adapter.list_notices(TARGET_DATE)
    assert attempts == 3


@pytest.mark.asyncio
async def test_daily_collection_isolates_one_regional_source_failure(tmp_path):
    scanning = import_module("app.scanning")
    models = import_module("app.models")
    database_module = import_module("app.database")
    storage_module = import_module("app.storage")

    class EmptyAdapter:
        async def list_notices(self, _target_date):
            return []

    class FailedAdapter:
        async def list_notices(self, _target_date):
            raise RuntimeError("站点暂时不可用")

    database = database_module.Database(f"sqlite:///{tmp_path / 'isolated.db'}")
    database.create_all()
    storage = storage_module.LocalObjectStorage(tmp_path / "objects")
    with database.session() as db:
        task = models.AgentTask(
            agent_type="source_scan",
            status="queued",
            completed_steps=[],
            next_step="collect:hefei",
            payload={"mode": "daily_collect", "target_date": TARGET_DATE.isoformat()},
            result={},
        )
        db.add(task)
        db.commit()

        await scanning.execute_daily_collection(
            db,
            task,
            hefei_adapter=EmptyAdapter(),
            anhui_group_adapter=EmptyAdapter(),
            regional_adapters={
                "maanshan": EmptyAdapter(),
                "luan": FailedAdapter(),
                "chuzhou": EmptyAdapter(),
            },
            storage=storage,
        )

        assert task.status == "waiting_human"
        assert task.result["failed_sources"] == ["luan"]
        assert set(task.result["sources"]) == {
            "hefei",
            "ahggzyjt",
            "maanshan",
            "luan",
            "chuzhou",
        }
        assert "collect:chuzhou" in task.completed_steps
