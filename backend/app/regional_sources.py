from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from datetime import date, datetime
from hashlib import sha256
from pathlib import Path
from urllib.parse import parse_qs, unquote, urljoin, urlparse, urlunparse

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


class RegionalSourceError(RuntimeError):
    pass


class RegionalSourceManualAttention(RegionalSourceError):
    pass


@dataclass(frozen=True, slots=True)
class RegionalSourceConfig:
    code: str
    name: str
    list_url: str
    region: str
    allowed_hosts: tuple[str, ...]
    allowed_path_prefixes: tuple[str, ...]
    allowed_schemes: tuple[str, ...] = ("https",)


REGIONAL_SOURCE_CONFIGS: dict[str, RegionalSourceConfig] = {
    "maanshan": RegionalSourceConfig(
        code="maanshan",
        name="马鞍山市公共资源交易中心",
        list_url="https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html",
        region="马鞍山市",
        allowed_hosts=("zbcg.mas.gov.cn",),
        allowed_path_prefixes=("/masggzynew/jyxx/002001/",),
    ),
    "luan": RegionalSourceConfig(
        code="luan",
        name="六安市公共资源交易中心",
        list_url="http://ggzy.luan.gov.cn/jyxx/001001/jysearch.html",
        region="六安市",
        allowed_hosts=("ggzy.luan.gov.cn",),
        allowed_path_prefixes=("/jyxx/001001/",),
        allowed_schemes=("http", "https"),
    ),
    "chuzhou": RegionalSourceConfig(
        code="chuzhou",
        name="滁州市公共资源交易中心",
        list_url=(
            "https://ggzy.chuzhou.gov.cn/jiaoyixinxi/005001/005001003/"
            "bussinessiBulid.html?cnum=005001003"
        ),
        region="滁州市",
        allowed_hosts=("ggzy.chuzhou.gov.cn",),
        allowed_path_prefixes=("/jiaoyixinxi/005001/005001003/",),
    ),
}


_DATE_PATTERNS = (
    re.compile(r"(?P<year>20\d{2})[-/.年](?P<month>\d{1,2})[-/.月](?P<day>\d{1,2})日?"),
    re.compile(r"(?<!\d)(?P<year>20\d{2})(?P<month>\d{2})(?P<day>\d{2})(?!\d)"),
)
_IGNORED_LINK_TEXT = {
    "首页",
    "上一页",
    "下一页",
    "尾页",
    "更多",
    "返回",
    "登录",
    "注册",
}
_NON_TENDER_MARKERS = (
    "操作手册",
    "办事指南",
    "使用指南",
    "浏览器",
    "驱动",
    "投标工具",
    "制作工具",
)
_DETAIL_CONTAINER_SELECTORS = (
    "#zoom",
    "#content",
    ".ewb-article",
    ".article-content",
    ".article-info",
    ".detail-content",
    ".news-content",
    ".TRS_Editor",
    "main",
)


class RegionalPortalAdapter:
    def __init__(
        self,
        config: RegionalSourceConfig,
        *,
        seed_url: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        request_delay: float = 0.35,
        timeout: float = 20.0,
        max_pdf_bytes: int = 200 * 1024 * 1024,
        max_listing_pages: int = 20,
    ) -> None:
        self.config = config
        self.seed_url = normalize_regional_source_url(seed_url or config.list_url, config)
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
        normalized = normalize_regional_source_url(source_url, self.config)
        queue = [normalized]
        visited: set[str] = set()
        notices: dict[str, HefeiNotice] = {}
        while queue and len(visited) < self.max_listing_pages:
            page_url = queue.pop(0)
            if page_url in visited:
                continue
            visited.add(page_url)
            response = await self._request(page_url)
            page_notices, paging_urls = parse_regional_listing(
                _response_text(response),
                page_url=page_url,
                target_date=target_date,
                config=self.config,
            )
            for notice in page_notices:
                notices[notice.external_id] = notice
            for paging_url in paging_urls:
                if paging_url not in visited and paging_url not in queue:
                    queue.append(paging_url)
        if notices:
            return sorted(notices.values(), key=lambda item: item.published_at)

        # A manually supplied detail URL may not resemble a listing page. Keep
        # this fallback constrained to the configured host and path prefix.
        if normalized != normalize_regional_source_url(self.config.list_url, self.config):
            detail = parse_regional_detail(
                _response_text(response), detail_url=normalized, config=self.config
            )
            published = _extract_date(
                f"{normalized} {detail.text}", default=target_date
            )
            if published == target_date:
                self._detail_cache[normalized] = detail
                return [
                    HefeiNotice(
                        external_id=_external_id(normalized),
                        title=_detail_title(detail.html_snapshot) or "未命名招标公告",
                        region=self.config.region,
                        project_number=detail.project_number or "",
                        published_at=datetime(
                            published.year,
                            published.month,
                            published.day,
                            tzinfo=SHANGHAI,
                        ),
                        source_url=normalized,
                    )
                ]
        return []

    async def fetch_detail(self, notice: HefeiNotice) -> HefeiDetail:
        cached = self._detail_cache.pop(notice.source_url, None)
        if cached is not None:
            return cached
        response = await self._request(notice.source_url)
        return parse_regional_detail(
            _response_text(response),
            detail_url=notice.source_url,
            config=self.config,
        )

    async def download_pdf(self, attachment: HefeiAttachment) -> bytes:
        response = await self._request(attachment.url)
        content_length = response.headers.get("Content-Length")
        if content_length:
            try:
                if int(content_length) > self.max_pdf_bytes:
                    raise RegionalSourceError("招标文件超过允许的文件大小")
            except ValueError:
                pass
        content = response.content
        if len(content) > self.max_pdf_bytes:
            raise RegionalSourceError("招标文件超过允许的文件大小")
        if not content.startswith(b"%PDF-"):
            raise RegionalSourceError("下载内容不是有效 PDF 文件")
        return content

    async def _request(self, url: str):
        current_url = _normalize_same_source_url(url, self.config)
        for redirect in range(5):
            response: httpx.Response | None = None
            for attempt in range(3):
                if self._request_count and self.request_delay:
                    await asyncio.sleep(self.request_delay)
                self._request_count += 1
                try:
                    response = await request_public_url(
                        current_url,
                        timeout=self.timeout,
                        follow_redirects=False,
                        headers={
                            "User-Agent": (
                                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                                "AppleWebKit/537.36 Chrome/126 Safari/537.36"
                            ),
                            "Accept": "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
                        },
                        transport=self.transport,
                        allowed_hosts=set(self.config.allowed_hosts),
                        max_bytes=self.max_pdf_bytes,
                    )
                except httpx.TimeoutException as exc:
                    if attempt < 2:
                        continue
                    raise RegionalSourceError(
                        f"{self.config.name}请求超时，重试两次后仍失败"
                    ) from exc
                except httpx.ConnectError as exc:
                    if attempt < 2:
                        continue
                    raise RegionalSourceError(
                        f"本地服务器无法连接{self.config.name}，请检查外网访问或防火墙设置"
                    ) from exc
                except httpx.TransportError as exc:
                    if attempt < 2:
                        continue
                    raise RegionalSourceError(
                        f"访问{self.config.name}时网络传输失败，重试两次后仍失败"
                    ) from exc
                break
            if response is None:
                raise RegionalSourceError(f"{self.config.name}请求未返回响应")
            if response.status_code in {403, 429}:
                raise RegionalSourceManualAttention(
                    f"{self.config.name}返回 {response.status_code}，已转人工处理"
                )
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("Location")
                if not location or redirect == 4:
                    raise RegionalSourceError(f"{self.config.name}重定向响应无效")
                current_url = _normalize_same_source_url(
                    urljoin(current_url, location), self.config
                )
                continue
            if response.status_code >= 400:
                raise RegionalSourceError(
                    f"{self.config.name}返回 HTTP {response.status_code}"
                )
            prefix = _response_text(response)[:4096].lower()
            if any(marker in prefix for marker in ("验证码", "captcha", "访问受限", "waf")):
                raise RegionalSourceManualAttention(
                    f"{self.config.name}要求验证码或触发访问控制，已转人工处理"
                )
            return response
        raise RegionalSourceError(f"{self.config.name}重定向次数过多")


def parse_regional_listing(
    html: str,
    *,
    page_url: str,
    target_date: date,
    config: RegionalSourceConfig,
) -> tuple[list[HefeiNotice], list[str]]:
    normalize_regional_source_url(page_url, config)
    soup = BeautifulSoup(html, "html.parser")
    notices: dict[str, HefeiNotice] = {}
    paging_urls: list[str] = []
    for link in soup.find_all("a", href=True):
        raw_href = str(link.get("href") or "").strip()
        if not raw_href or raw_href.lower().startswith(("javascript:", "mailto:", "#")):
            continue
        try:
            candidate_url = normalize_regional_source_url(
                urljoin(page_url, raw_href), config
            )
        except RegionalSourceError:
            continue
        label = _clean_text(
            str(link.get("title") or link.get_text(" ", strip=True))
        )
        if _is_paging_link(label, candidate_url, page_url):
            if candidate_url not in paging_urls:
                paging_urls.append(candidate_url)
            continue
        if not label or label in _IGNORED_LINK_TEXT or len(label) < 4:
            continue
        context = _link_context(link)
        published = _extract_date(f"{context} {candidate_url}")
        if published != target_date:
            continue
        if not _looks_like_notice_link(label, candidate_url, page_url):
            continue
        external_id = _external_id(candidate_url)
        notices[external_id] = HefeiNotice(
            external_id=external_id,
            title=label,
            region=config.region,
            project_number=_project_number(context),
            published_at=datetime(
                target_date.year,
                target_date.month,
                target_date.day,
                tzinfo=SHANGHAI,
            ),
            source_url=candidate_url,
        )
    return list(notices.values()), paging_urls


def parse_regional_detail(
    html: str, *, detail_url: str, config: RegionalSourceConfig
) -> HefeiDetail:
    _normalize_same_source_url(detail_url, config)
    soup = BeautifulSoup(html, "html.parser")
    containers = [
        value
        for selector in _DETAIL_CONTAINER_SELECTORS
        for value in [soup.select_one(selector)]
        if isinstance(value, Tag)
    ]
    container = max(
        containers,
        key=lambda value: len(value.get_text(" ", strip=True)),
        default=soup.body if isinstance(soup.body, Tag) else soup,
    )
    snapshot = str(container)
    text = "\n".join(container.stripped_strings)
    attachments: list[HefeiAttachment] = []
    seen: set[str] = set()
    for link in reversed(container.find_all("a", href=True)):
        raw_href = str(link.get("href") or "").strip()
        if not raw_href or raw_href.lower().startswith(("javascript:", "mailto:", "#")):
            continue
        try:
            attachment_url = _normalize_same_source_url(
                urljoin(detail_url, raw_href), config
            )
        except RegionalSourceError:
            continue
        labels = _attachment_labels(link, attachment_url)
        nearby = _link_context(link, limit=260)
        attachment_identity = " ".join([*labels, unquote(attachment_url)])
        searchable = " ".join([attachment_identity, nearby])
        if any(marker in attachment_identity for marker in _NON_TENDER_MARKERS):
            continue
        suffixes = {
            Path(value.strip().strip("\"'")).suffix.lower()
            for value in labels
            if Path(value.strip().strip("\"'")).suffix
        }
        if "招标文件" not in searchable and not (
            ".pdf" in searchable.lower()
            and any(marker in searchable for marker in ("附件", "文件", "下载"))
        ):
            continue
        if suffixes and ".pdf" not in suffixes:
            continue
        identifier = _external_id(attachment_url)
        if identifier in seen:
            continue
        seen.add(identifier)
        attachments.append(
            HefeiAttachment(
                _attachment_filename(labels), attachment_url, identifier
            )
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


async def collect_regional_notices(
    db: Session,
    *,
    config: RegionalSourceConfig,
    adapter: RegionalPortalAdapter,
    storage: ObjectStorage,
    target_date: date,
    source_url: str | None = None,
    min_amount: float | None = None,
    max_amount: float | None = None,
) -> CollectionSummary:
    _ensure_source(db, config)
    if source_url is None:
        return await collect_hefei_notices(
            db,
            adapter=adapter,
            storage=storage,
            target_date=target_date,
            source_code=config.code,
            min_amount=min_amount,
            max_amount=max_amount,
        )

    class ManualUrlAdapter:
        async def list_notices(self, requested_date):
            return await adapter.notices_from_url(
                source_url, target_date=requested_date
            )

        async def fetch_detail(self, notice):
            return await adapter.fetch_detail(notice)

        async def download_pdf(self, attachment):
            return await adapter.download_pdf(attachment)

    return await collect_hefei_notices(
        db,
        adapter=ManualUrlAdapter(),
        storage=storage,
        target_date=target_date,
        source_code=config.code,
        min_amount=min_amount,
        max_amount=max_amount,
    )


def config_for_source_url(url: str) -> RegionalSourceConfig:
    parsed = urlparse(url.strip())
    hostname = (parsed.hostname or "").lower().rstrip(".")
    for config in REGIONAL_SOURCE_CONFIGS.values():
        if hostname in config.allowed_hosts:
            normalize_regional_source_url(url, config)
            return config
    raise RegionalSourceError(
        "暂不支持该信源；已支持马鞍山、六安、滁州、合肥和安徽交易集团"
    )


def normalize_regional_source_url(
    url: str, config: RegionalSourceConfig
) -> str:
    value = url.strip()
    parsed = urlparse(value)
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme not in config.allowed_schemes or hostname not in config.allowed_hosts:
        raise RegionalSourceError(
            f"{config.name}采集仅允许访问已登记同域地址"
        )
    if not any(parsed.path.startswith(prefix) for prefix in config.allowed_path_prefixes):
        raise RegionalSourceError(
            f"该地址不在{config.name}已登记的招标信息栏目内"
        )
    return urlunparse(
        (parsed.scheme, hostname, parsed.path or "/", "", parsed.query, "")
    )


def _normalize_same_source_url(
    url: str, config: RegionalSourceConfig
) -> str:
    parsed = urlparse(url.strip())
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme not in config.allowed_schemes or hostname not in config.allowed_hosts:
        raise RegionalSourceError(
            f"{config.name}采集仅允许访问已登记同域地址"
        )
    return urlunparse(
        (parsed.scheme, hostname, parsed.path or "/", "", parsed.query, "")
    )


def _ensure_source(db: Session, config: RegionalSourceConfig) -> None:
    source = db.get(Source, config.code)
    if source is None:
        db.add(
            Source(
                code=config.code,
                name=config.name,
                base_url=config.list_url,
                enabled=True,
                notice_count=0,
                crawl_interval_minutes=24 * 60,
            )
        )
        db.flush()


def _response_text(response: httpx.Response) -> str:
    prefix = response.content[:2048].lower()
    encoding = getattr(response, "encoding", None)
    if b"charset=gb" in prefix and encoding not in {"gbk", "gb2312", "gb18030"}:
        try:
            return response.content.decode("gb18030")
        except UnicodeDecodeError:
            pass
    return response.text


def _clean_text(value: str) -> str:
    return " ".join(unquote(value).split()).strip()


def _link_context(link: Tag, *, limit: int = 500) -> str:
    values = [_clean_text(str(link.get("title") or "")), _clean_text(link.get_text(" ", strip=True))]
    current: Tag | None = link
    for _ in range(3):
        parent = current.parent if current is not None else None
        if not isinstance(parent, Tag):
            break
        text = _clean_text(parent.get_text(" ", strip=True))
        if text and len(text) <= limit:
            values.append(text)
        current = parent
    return " ".join(dict.fromkeys(value for value in values if value))


def _extract_date(value: str, default: date | None = None) -> date | None:
    for pattern in _DATE_PATTERNS:
        match = pattern.search(value)
        if not match:
            continue
        try:
            return date(
                int(match.group("year")),
                int(match.group("month")),
                int(match.group("day")),
            )
        except ValueError:
            continue
    return default


def _looks_like_notice_link(label: str, url: str, page_url: str) -> bool:
    if url == page_url:
        return False
    parsed = urlparse(url)
    list_path = urlparse(page_url).path
    if parsed.path == list_path and parsed.query == urlparse(page_url).query:
        return False
    if any(marker in label for marker in ("招标", "采购", "项目", "工程", "公告")):
        return True
    return Path(parsed.path).suffix.lower() in {".html", ".htm", ".aspx"}


def _is_paging_link(label: str, url: str, page_url: str) -> bool:
    if label in {"上一页", "下一页", "首页", "尾页"} or label.isdigit():
        return True
    parsed = urlparse(url)
    current = urlparse(page_url)
    if parsed.path == current.path and parsed.query != current.query:
        return any(key.lower() in {"page", "pageindex", "pageno", "pagenum"} for key in parse_qs(parsed.query))
    return bool(re.search(r"(?:index|list)[_-]?\d+\.html?$", parsed.path, re.I))


def _external_id(url: str) -> str:
    parsed = urlparse(url)
    query = {key.lower(): values for key, values in parse_qs(parsed.query).items()}
    for key in ("infoid", "guid", "id", "articleid", "rowguid", "fileid"):
        value = str((query.get(key) or [""])[0]).strip()
        if value:
            return value
    stem = Path(unquote(parsed.path)).stem.strip()
    if stem and stem.lower() not in {"index", "list", "trade_info", "jysearch", "bussinessibulid"}:
        return stem
    return sha256(url.encode("utf-8")).hexdigest()[:32]


def _project_number(value: str) -> str:
    match = re.search(
        r"(?:项目编号|招标项目编号|项目代码)[：:]?\s*([A-Za-z0-9_-]{4,})",
        value,
    )
    return match.group(1) if match else ""


def _attachment_labels(link: Tag, url: str) -> list[str]:
    values: list[str] = []
    for attribute in ("title", "download", "data-filename", "data-name", "aria-label"):
        value = _clean_text(str(link.get(attribute) or ""))
        if value:
            values.append(value)
    link_text = _clean_text(link.get_text(" ", strip=True))
    if link_text:
        values.append(link_text)
    parsed = urlparse(url)
    for key, items in parse_qs(parsed.query).items():
        if key.lower() in {"filename", "filetitle", "name", "attachname", "downloadname"}:
            values.extend(_clean_text(str(item)) for item in items if str(item).strip())
    path_name = _clean_text(Path(unquote(parsed.path)).name)
    if Path(path_name).suffix.lower() == ".pdf":
        values.append(path_name)
    return list(dict.fromkeys(value for value in values if value))


def _attachment_filename(labels: list[str]) -> str:
    selected = next(
        (value for value in labels if Path(value.strip("\"'")).suffix.lower() == ".pdf"),
        next((value for value in labels if "招标文件" in value), "招标文件"),
    )
    filename = Path(selected.strip("\"'").replace("\\", "/")).name.strip()
    if Path(filename).suffix.lower() != ".pdf":
        filename = f"{filename.rstrip('.')}.pdf"
    return filename


def _detail_title(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for selector in ("h1", ".article-title", ".title", "title"):
        value = soup.select_one(selector)
        if isinstance(value, Tag):
            text = _clean_text(value.get_text(" ", strip=True))
            if text:
                return text
    return ""
