from __future__ import annotations

import asyncio
import re
from datetime import date, datetime
from hashlib import sha256
from pathlib import Path
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Tag
from sqlalchemy.orm import Session

from app.hefei import (
    CollectionSummary,
    HefeiAttachment,
    HefeiDetail,
    HefeiNotice,
    SHANGHAI,
    _evaluation_criteria_section,
    _extract_amount,
    _extract_deadline,
    _extract_value,
    _qualification_section,
    collect_hefei_notices,
)
from app.models import Source
from app.native_http import request_public_url
from app.storage import ObjectStorage


ANHUI_GROUP_BASE_URL = "https://www.ahggzyjt.com"
ANHUI_GROUP_CATEGORY_PATH = "/jiaoyxx/020001/020001003/"
ANHUI_GROUP_SOURCE_CODE = "ahggzyjt"
DETAIL_PATH = re.compile(
    r"^/jiaoyxx/020001/020001003/(?P<day>\d{8})/"
    r"(?P<identifier>[0-9a-z-]+)\.html$",
    re.I,
)
DETAIL_PATH_WITHOUT_SUFFIX = re.compile(
    r"^/jiaoyxx/020001/020001003/(?P<day>\d{8})/"
    r"(?P<identifier>[0-9a-z-]+)$",
    re.I,
)
PAGING_FILE = re.compile(r"^(?:index)?(?:[_-]?\d+)?\.html$", re.I)
NON_TENDER_MARKERS = (
    "操作手册",
    "办事指南",
    "使用指南",
    "投标工具",
    "制作工具",
    "浏览器",
    "驱动",
)


class AnhuiGroupCollectionError(RuntimeError):
    pass


class AnhuiGroupManualAttention(AnhuiGroupCollectionError):
    pass


class AnhuiGroupAdapter:
    def __init__(
        self,
        *,
        seed_url: str = ANHUI_GROUP_BASE_URL + ANHUI_GROUP_CATEGORY_PATH,
        transport: httpx.AsyncBaseTransport | None = None,
        request_delay: float = 0.35,
        timeout: float = 20.0,
        max_pdf_bytes: int = 200 * 1024 * 1024,
        max_listing_pages: int = 100,
    ) -> None:
        self.seed_url = normalize_anhui_group_url(seed_url)
        self.transport = transport
        self.request_delay = request_delay
        self.timeout = timeout
        self.max_pdf_bytes = max_pdf_bytes
        self.max_listing_pages = max_listing_pages
        self._request_count = 0
        self._detail_cache: dict[str, HefeiDetail] = {}

    async def list_notices(self, target_date: date) -> list[HefeiNotice]:
        return await self.notices_from_url(self.seed_url, target_date=target_date)

    async def notices_from_url(
        self, source_url: str, *, target_date: date
    ) -> list[HefeiNotice]:
        normalized = normalize_anhui_group_url(source_url)
        detail_match = DETAIL_PATH.match(urlparse(normalized).path)
        if detail_match:
            detail = await self._fetch_detail_url(normalized)
            published_at = datetime.strptime(
                detail_match.group("day"), "%Y%m%d"
            ).replace(tzinfo=SHANGHAI)
            if published_at.date() != target_date:
                raise AnhuiGroupCollectionError(
                    f"该公告发布日期为 {published_at.date().isoformat()}，与目标日期不一致"
                )
            title = _detail_title(detail.html_snapshot) or "未命名招标公告"
            return [
                HefeiNotice(
                    external_id=detail_match.group("identifier"),
                    title=title,
                    region=detail.location or "安徽省",
                    project_number=detail.project_number or "",
                    published_at=published_at,
                    source_url=normalized,
                )
            ]

        start_url = ANHUI_GROUP_BASE_URL + ANHUI_GROUP_CATEGORY_PATH
        queue = [start_url]
        visited: set[str] = set()
        notices: dict[str, HefeiNotice] = {}
        while queue and len(visited) < self.max_listing_pages:
            page_url = queue.pop(0)
            if page_url in visited:
                continue
            visited.add(page_url)
            response = await self._request(page_url)
            page_notices, paging_urls = parse_anhui_group_listing(
                response.text,
                page_url=page_url,
                target_date=target_date,
            )
            for notice in page_notices:
                notices[notice.external_id] = notice
            for paging_url in paging_urls:
                if paging_url not in visited and paging_url not in queue:
                    queue.append(paging_url)
        return sorted(notices.values(), key=lambda item: item.published_at)

    async def fetch_detail(self, notice: HefeiNotice) -> HefeiDetail:
        cached = self._detail_cache.pop(notice.source_url, None)
        return cached or await self._fetch_detail_url(notice.source_url)

    async def _fetch_detail_url(self, url: str) -> HefeiDetail:
        response = await self._request(url)
        detail = parse_anhui_group_detail(response.text, detail_url=url)
        self._detail_cache[url] = detail
        return detail

    async def download_pdf(self, attachment: HefeiAttachment) -> bytes:
        response = await self._request(attachment.url)
        content_length = response.headers.get("Content-Length")
        if content_length:
            try:
                if int(content_length) > self.max_pdf_bytes:
                    raise AnhuiGroupCollectionError("招标文件超过允许的文件大小")
            except ValueError:
                pass
        content = response.content
        if len(content) > self.max_pdf_bytes:
            raise AnhuiGroupCollectionError("招标文件超过允许的文件大小")
        if not content.startswith(b"%PDF-"):
            raise AnhuiGroupCollectionError("下载内容不是有效 PDF 文件")
        return content

    async def _request(self, url: str):
        current_url = _normalize_same_domain_url(url)
        for redirect in range(4):
            for attempt in range(3):
                if self._request_count and self.request_delay:
                    await asyncio.sleep(self.request_delay)
                self._request_count += 1
                try:
                    response = await request_public_url(
                        current_url,
                        timeout=self.timeout,
                        follow_redirects=False,
                        headers={"User-Agent": "ZhonghuiBidCollector/1.0"},
                        transport=self.transport,
                        allowed_hosts={"ahggzyjt.com", "www.ahggzyjt.com"},
                        max_bytes=self.max_pdf_bytes,
                    )
                except httpx.TimeoutException as exc:
                    if attempt < 2:
                        continue
                    raise AnhuiGroupCollectionError(
                        "请求超时，重试两次后仍失败"
                    ) from exc
                except httpx.ConnectError as exc:
                    if attempt < 2:
                        continue
                    raise AnhuiGroupCollectionError(
                        "本地服务器无法连接安徽交易集团，请检查服务器外网访问或防火墙设置"
                    ) from exc
                except httpx.TransportError as exc:
                    if attempt < 2:
                        continue
                    raise AnhuiGroupCollectionError(
                        "访问安徽交易集团时网络传输失败，重试两次后仍失败"
                    ) from exc
                break
            if response.status_code in {403, 429}:
                raise AnhuiGroupManualAttention(
                    f"站点返回 {response.status_code}，已停止该项并转人工处理"
                )
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("Location")
                if not location or redirect == 3:
                    raise AnhuiGroupCollectionError("站点重定向响应无效")
                current_url = _normalize_same_domain_url(
                    urljoin(current_url, location)
                )
                continue
            if response.status_code >= 400:
                raise AnhuiGroupCollectionError(
                    f"站点返回 HTTP {response.status_code}"
                )
            prefix = response.content[:4096].decode("utf-8", errors="ignore").lower()
            if any(marker in prefix for marker in ("验证码", "captcha", "访问受限", "waf")):
                raise AnhuiGroupManualAttention(
                    "站点要求验证码或触发访问控制，已转人工处理"
                )
            return response
        raise AnhuiGroupCollectionError("站点重定向次数过多")


def parse_anhui_group_listing(
    html: str, *, page_url: str, target_date: date
) -> tuple[list[HefeiNotice], list[str]]:
    normalize_anhui_group_url(page_url)
    soup = BeautifulSoup(html, "html.parser")
    notices: dict[str, HefeiNotice] = {}
    paging_urls: set[str] = set()
    expected_day = target_date.strftime("%Y%m%d")
    for link in soup.find_all("a", href=True):
        candidate = urljoin(page_url, str(link["href"]).strip())
        try:
            candidate = normalize_anhui_group_url(candidate)
        except AnhuiGroupCollectionError:
            continue
        parsed = urlparse(candidate)
        detail_match = DETAIL_PATH.match(parsed.path)
        if detail_match:
            if detail_match.group("day") != expected_day:
                continue
            title = str(link.get("title") or link.get_text(" ", strip=True)).strip()
            if not title:
                continue
            context = link.parent.get_text(" ", strip=True) if isinstance(link.parent, Tag) else title
            published_at = _published_at(context, target_date)
            notices[detail_match.group("identifier")] = HefeiNotice(
                external_id=detail_match.group("identifier"),
                title=title,
                region="安徽省",
                project_number=_project_number(context) or "",
                published_at=published_at,
                source_url=candidate,
            )
        elif _is_listing_page(parsed):
            paging_urls.add(candidate)
    return list(notices.values()), sorted(paging_urls)


def parse_anhui_group_detail(html: str, *, detail_url: str) -> HefeiDetail:
    normalized = normalize_anhui_group_url(detail_url)
    soup = BeautifulSoup(html, "html.parser")
    container = next(
        (
            value
            for selector in (
                ".ewb-article-info",
                ".ewb-article",
                ".article-content",
                ".detail-content",
                "#zoom",
                "#content",
                "main",
            )
            if isinstance((value := soup.select_one(selector)), Tag)
        ),
        soup.body,
    )
    if not isinstance(container, Tag):
        raise AnhuiGroupCollectionError("详情页缺少公告内容区")
    snapshot = str(container)
    text = "\n".join(container.stripped_strings)
    attachments: list[HefeiAttachment] = []
    seen: set[str] = set()
    for link in reversed(container.find_all("a")):
        url = _attachment_url(link, normalized)
        if not url:
            continue
        labels = _attachment_labels(link, url)
        context = (
            link.parent.get_text(" ", strip=True)
            if isinstance(link.parent, Tag) and len(link.parent.find_all("a")) == 1
            else ""
        )
        searchable = " ".join([*labels, context, unquote(url)])
        if any(marker in searchable for marker in NON_TENDER_MARKERS):
            continue
        suffixes = {Path(value).suffix.lower() for value in labels if Path(value).suffix}
        tender_named = "招标文件" in searchable
        attachment_pdf = ".pdf" in searchable.lower() and any(
            marker in searchable for marker in ("附件", "文件", "下载")
        )
        if not (tender_named or attachment_pdf):
            continue
        if suffixes and ".pdf" not in suffixes:
            continue
        identifier = _attachment_identifier(url)
        if identifier in seen:
            continue
        seen.add(identifier)
        attachments.append(
            HefeiAttachment(_attachment_filename(labels), url, identifier)
        )
    attachments.reverse()
    return HefeiDetail(
        html_snapshot=snapshot,
        text=text,
        project_number=_extract_value(
            text, r"(?:项目编号|招标项目编号|项目代码)[：:]\s*([^\s，。；;]+)"
        ),
        tenderer=_extract_value(
            text, r"(?:招\s*标\s*人|招标人|招标单位)[：:]\s*([^\n，。；;]+)"
        ),
        location=_extract_value(
            text, r"(?:建设地点|项目地点|实施地点)[：:]\s*([^\n。；;]+)"
        ),
        amount=_extract_amount(text),
        deadline=_extract_deadline(text),
        scope=_extract_value(text, r"(?:招标范围|项目范围)[：:]\s*([^\n]+)"),
        qualification_text=_qualification_section(text),
        evaluation_criteria_text=_evaluation_criteria_section(text),
        attachments=attachments,
    )


async def collect_anhui_group_notices(
    db: Session,
    *,
    adapter: AnhuiGroupAdapter,
    storage: ObjectStorage,
    target_date: date,
    source_url: str | None = None,
    min_amount: float | None = None,
    max_amount: float | None = None,
) -> CollectionSummary:
    _ensure_source(db)
    if source_url is None:
        return await collect_hefei_notices(
            db,
            adapter=adapter,
            storage=storage,
            target_date=target_date,
            source_code=ANHUI_GROUP_SOURCE_CODE,
            min_amount=min_amount,
            max_amount=max_amount,
        )

    class ManualUrlAdapter:
        async def list_notices(self, requested_date):
            return await adapter.notices_from_url(source_url, target_date=requested_date)

        async def fetch_detail(self, notice):
            return await adapter.fetch_detail(notice)

        async def download_pdf(self, attachment):
            return await adapter.download_pdf(attachment)

    return await collect_hefei_notices(
        db,
        adapter=ManualUrlAdapter(),
        storage=storage,
        target_date=target_date,
        source_code=ANHUI_GROUP_SOURCE_CODE,
        min_amount=min_amount,
        max_amount=max_amount,
    )


def normalize_anhui_group_url(url: str) -> str:
    value = url.strip()
    parsed = urlparse(value)
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or hostname not in {"ahggzyjt.com", "www.ahggzyjt.com"}:
        raise AnhuiGroupCollectionError(
            "安徽交易集团采集仅允许访问 ahggzyjt.com 同域 HTTPS 地址"
        )
    path = parsed.path or "/"
    if path.rstrip("/") in {"", "/"}:
        path = ANHUI_GROUP_CATEGORY_PATH
    no_suffix_match = DETAIL_PATH_WITHOUT_SUFFIX.match(path.rstrip("/"))
    if no_suffix_match:
        path = f"{path.rstrip('/')}.html"
    parsed = parsed._replace(path=path)
    if not (
        parsed.path.rstrip("/") == ANHUI_GROUP_CATEGORY_PATH.rstrip("/")
        or DETAIL_PATH.match(parsed.path)
        or _is_listing_page(parsed)
    ):
        raise AnhuiGroupCollectionError("该地址不属于已配置的招标公告栏目")
    path = parsed.path or "/"
    if path.rstrip("/") == ANHUI_GROUP_CATEGORY_PATH.rstrip("/"):
        path = ANHUI_GROUP_CATEGORY_PATH
    return parsed._replace(netloc="www.ahggzyjt.com", path=path, fragment="").geturl()


def _is_listing_page(parsed) -> bool:
    if not parsed.path.startswith(ANHUI_GROUP_CATEGORY_PATH):
        return False
    name = Path(parsed.path).name
    query = {key.lower() for key in parse_qs(parsed.query)}
    return (
        parsed.path.endswith("/")
        or bool(PAGING_FILE.match(name))
        or bool(query & {"page", "pageindex", "pageno", "current"})
    )


def _published_at(context: str, target_date: date) -> datetime:
    match = re.search(
        r"(\d{4})[-年/.](\d{1,2})[-月/.](\d{1,2})日?"
        r"(?:\s+(\d{1,2})[:时](\d{1,2}))?",
        context,
    )
    if match:
        values = [int(value) if value else 0 for value in match.groups()]
        return datetime(*values, tzinfo=SHANGHAI)
    return datetime(target_date.year, target_date.month, target_date.day, tzinfo=SHANGHAI)


def _project_number(context: str) -> str | None:
    match = re.search(r"(?:项目编号|项目代码)[：:]?\s*([A-Za-z0-9_-]+)", context)
    return match.group(1) if match else None


def _detail_title(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    heading = soup.find(["h1", "h2"])
    if isinstance(heading, Tag):
        return heading.get_text(" ", strip=True)
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    return re.sub(r"[-_].*$", "", title).strip()


def _attachment_url(link: Tag, detail_url: str) -> str | None:
    candidates = [
        str(link.get(attribute) or "").strip()
        for attribute in ("href", "data-url", "data-href", "onclick")
    ]
    for raw in candidates:
        if not raw:
            continue
        match = re.search(r"(https://[^'\"\s)]+|/[^'\"\s)]+)", raw)
        value = match.group(1) if match else raw
        if value.lower().startswith("javascript:"):
            continue
        try:
            return _normalize_same_domain_url(urljoin(detail_url, value))
        except AnhuiGroupCollectionError:
            continue
    return None


def _attachment_labels(link: Tag, url: str) -> list[str]:
    values = [
        unquote(str(link.get(attribute) or "").strip())
        for attribute in ("title", "download", "data-filename", "data-name", "aria-label")
        if str(link.get(attribute) or "").strip()
    ]
    text = link.get_text(" ", strip=True)
    if text:
        values.append(unquote(text))
    for key, items in parse_qs(urlparse(url).query).items():
        if key.lower() in {"filename", "name", "attachname", "downloadname", "filetitle"}:
            values.extend(unquote(str(item)) for item in items)
    path_name = unquote(Path(urlparse(url).path).name)
    if Path(path_name).suffix.lower() == ".pdf":
        values.append(path_name)
    return list(dict.fromkeys(value for value in values if value))


def _attachment_filename(labels: list[str]) -> str:
    value = next(
        (item for item in labels if Path(item).suffix.lower() == ".pdf"),
        next((item for item in labels if "招标文件" in item), "招标文件"),
    )
    filename = Path(value.replace("\\", "/")).name.strip()
    return filename if Path(filename).suffix.lower() == ".pdf" else f"{filename}.pdf"


def _attachment_identifier(url: str) -> str:
    query = {key.lower(): value for key, value in parse_qs(urlparse(url).query).items()}
    for key in ("attachguid", "attachmentid", "fileid", "id"):
        value = str((query.get(key) or [""])[0]).strip()
        if value:
            return value
    stem = Path(unquote(urlparse(url).path)).stem
    return stem or sha256(url.encode("utf-8")).hexdigest()[:24]


def _ensure_source(db: Session) -> None:
    source = db.get(Source, ANHUI_GROUP_SOURCE_CODE)
    if source is None:
        db.add(
            Source(
                code=ANHUI_GROUP_SOURCE_CODE,
                name="安徽公共资源交易集团",
                base_url=ANHUI_GROUP_BASE_URL + ANHUI_GROUP_CATEGORY_PATH,
                enabled=True,
                notice_count=0,
                crawl_interval_minutes=24 * 60,
            )
        )
        db.flush()


def _normalize_same_domain_url(url: str) -> str:
    parsed = urlparse(url.strip())
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or hostname not in {"ahggzyjt.com", "www.ahggzyjt.com"}:
        raise AnhuiGroupCollectionError(
            "安徽交易集团采集仅允许访问 ahggzyjt.com 同域 HTTPS 地址"
        )
    return parsed._replace(netloc="www.ahggzyjt.com", fragment="").geturl()
