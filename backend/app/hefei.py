from __future__ import annotations

import asyncio
import json
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from hashlib import sha256
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse, urlunparse
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup, Tag
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import amount_matches
from app.models import ApprovalRecord, Opportunity, OpportunityAttachment, Source
from app.native_http import request_public_url
from app.services import audit
from app.storage import ObjectStorage


HEFEI_BASE_URL = "https://ggzy.hefei.gov.cn"
HEFEI_SITE_GUID = "7eb5f7f1-9041-43ad-8e13-8fcb82ea831a"
HEFEI_CATEGORY = "002001001"
HEFEI_API_PATH = "/EpointWebBuilderService/hfggzyGetGgInfo.action"
HEFEI_LIST_URL = f"{HEFEI_BASE_URL}/jyxx/002001/engineer2.html"
SHANGHAI = ZoneInfo("Asia/Shanghai")
ATTACHMENT_NAME_QUERY_KEYS = {
    "attachname",
    "downloadname",
    "filename",
    "filetitle",
    "name",
    "realname",
    "title",
}
ATTACHMENT_ID_QUERY_KEYS = (
    "attachguid",
    "attachmentid",
    "fileid",
    "id",
)
NON_TENDER_ATTACHMENT_MARKERS = (
    "操作手册",
    "办事指南",
    "使用指南",
    "下载说明",
    "浏览器",
    "驱动",
    "投标工具",
    "制作工具",
)
WEB_ENDPOINT_SUFFIXES = {".action", ".aspx", ".do", ".html", ".jsp", ".jspx"}


class HefeiCollectionError(RuntimeError):
    pass


class HefeiManualAttention(HefeiCollectionError):
    pass


@dataclass(frozen=True, slots=True)
class HefeiAttachment:
    filename: str
    url: str
    attachment_id: str


@dataclass(frozen=True, slots=True)
class HefeiNotice:
    external_id: str
    title: str
    region: str
    project_number: str
    published_at: datetime
    source_url: str

    @classmethod
    def from_mapping(cls, raw: dict[str, Any]) -> HefeiNotice:
        external_id = str(raw.get("infoid") or "").strip()
        if not external_id:
            raise HefeiCollectionError("列表公告缺少 UUID")
        published_raw = str(raw.get("infodate") or raw.get("infodate2") or "").strip()
        try:
            published_at = datetime.strptime(published_raw, "%Y-%m-%d %H:%M").replace(
                tzinfo=SHANGHAI
            )
        except ValueError:
            try:
                published_at = datetime.strptime(published_raw, "%Y-%m-%d").replace(
                    tzinfo=SHANGHAI
                )
            except ValueError as exc:
                raise HefeiCollectionError("列表公告发布时间无效") from exc
        day_path = published_at.strftime("%Y%m%d")
        return cls(
            external_id=external_id,
            title=str(raw.get("title") or "未命名招标公告").strip(),
            region=str(raw.get("infod") or "合肥市").strip(),
            project_number=str(raw.get("projectno") or "").strip(),
            published_at=published_at,
            source_url=(
                f"{HEFEI_BASE_URL}/jyxx/002001/{HEFEI_CATEGORY}/"
                f"{day_path}/{external_id}.html"
            ),
        )


@dataclass(frozen=True, slots=True)
class HefeiDetail:
    html_snapshot: str
    text: str
    project_number: str | None
    tenderer: str | None
    location: str | None
    amount: float | None
    deadline: datetime | None
    scope: str | None
    qualification_text: str
    evaluation_criteria_text: str
    attachments: list[HefeiAttachment]


@dataclass(slots=True)
class CollectionSummary:
    target_date: date
    total: int = 0
    new: int = 0
    updated: int = 0
    complete: int = 0
    missing_attachments: int = 0
    failed: int = 0
    amount_filtered: int = 0
    analysis_opportunity_ids: list[int] = field(default_factory=list)
    items: list[dict[str, Any]] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "target_date": self.target_date.isoformat(),
            "total": self.total,
            "new": self.new,
            "updated": self.updated,
            "complete": self.complete,
            "missing_attachments": self.missing_attachments,
            "failed": self.failed,
            "amount_filtered": self.amount_filtered,
            "analysis_opportunity_ids": self.analysis_opportunity_ids,
            "items": self.items,
        }


class HefeiAdapter:
    def __init__(
        self,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        request_delay: float = 0.35,
        timeout: float = 20.0,
        max_pdf_bytes: int = 200 * 1024 * 1024,
    ) -> None:
        self.transport = transport
        self.request_delay = request_delay
        self.timeout = timeout
        self.max_pdf_bytes = max_pdf_bytes
        self._request_count = 0

    async def list_notices(self, target_date: date) -> list[HefeiNotice]:
        common = {
            "siteguid": HEFEI_SITE_GUID,
            "Categorynum": HEFEI_CATEGORY,
            "infoC": "",
            "title": "",
            "ggstartdate": target_date.isoformat(),
            "ggenddate": target_date.isoformat(),
            "zhaobiaofangshi": "",
            "projectno": "",
            "hangye": "",
            "quyu": "",
        }
        count_payload = await self._get_json(
            f"{HEFEI_BASE_URL}{HEFEI_API_PATH}",
            params={"cmd": "getinfojyxxcountZfcg", **common},
        )
        try:
            total = int(count_payload.get("custom") or 0)
        except (TypeError, ValueError) as exc:
            raise HefeiCollectionError("合肥公告总数响应无效") from exc

        notices: list[HefeiNotice] = []
        for page_index in range(1, (total + 19) // 20 + 1):
            payload = await self._get_json(
                f"{HEFEI_BASE_URL}{HEFEI_API_PATH}",
                params={
                    "cmd": "getinfojyxxlistZfcg",
                    **common,
                    "pageIndex": str(page_index),
                    "pageSize": "20",
                },
            )
            custom = payload.get("custom") or "{}"
            try:
                data = json.loads(custom) if isinstance(custom, str) else custom
                rows = data.get("infoList", [])
            except (json.JSONDecodeError, AttributeError) as exc:
                raise HefeiCollectionError("合肥公告列表响应无效") from exc
            for raw in rows:
                notices.append(HefeiNotice.from_mapping(raw))
        return notices

    async def fetch_detail(self, notice: HefeiNotice) -> HefeiDetail:
        response = await self._request(notice.source_url)
        return parse_hefei_detail(response.text, detail_url=notice.source_url)

    async def download_pdf(self, attachment: HefeiAttachment) -> bytes:
        response = await self._request(attachment.url)
        content_length = response.headers.get("Content-Length")
        if content_length:
            try:
                if int(content_length) > self.max_pdf_bytes:
                    raise HefeiCollectionError("招标文件超过允许的文件大小")
            except ValueError:
                pass
        content = response.content
        if len(content) > self.max_pdf_bytes:
            raise HefeiCollectionError("招标文件超过允许的文件大小")
        if not content.startswith(b"%PDF-"):
            raise HefeiCollectionError("下载内容不是有效 PDF 文件")
        return content

    async def _get_json(self, url: str, *, params: dict[str, str]) -> dict[str, Any]:
        response = await self._request(url, params=params)
        try:
            value = response.json()
        except ValueError as exc:
            raise HefeiCollectionError("合肥接口未返回 JSON") from exc
        if not isinstance(value, dict):
            raise HefeiCollectionError("合肥接口响应格式无效")
        return value

    async def _request(
        self, url: str, *, params: dict[str, str] | None = None
    ):
        _require_hefei_url(url)
        for attempt in range(3):
            if self._request_count and self.request_delay:
                await asyncio.sleep(self.request_delay)
            self._request_count += 1
            try:
                response = await request_public_url(
                    url,
                    params=params,
                    timeout=self.timeout,
                    follow_redirects=False,
                    headers={"User-Agent": "ZhonghuiBidCollector/1.0"},
                    transport=self.transport,
                    allowed_hosts={"ggzy.hefei.gov.cn"},
                    max_bytes=self.max_pdf_bytes,
                )
            except httpx.TimeoutException as exc:
                if attempt < 2:
                    continue
                raise HefeiCollectionError("请求超时，重试两次后仍失败") from exc
            except httpx.ConnectError as exc:
                if attempt < 2:
                    continue
                raise HefeiCollectionError(
                    "本地服务器无法连接合肥交易中心，请检查服务器外网访问或防火墙设置"
                ) from exc
            except httpx.TransportError as exc:
                if attempt < 2:
                    continue
                raise HefeiCollectionError(
                    "访问合肥交易中心时网络传输失败，重试两次后仍失败"
                ) from exc
            if response.status_code in {403, 429}:
                raise HefeiManualAttention(
                    f"站点返回 {response.status_code}，已停止该项并转人工处理"
                )
            if response.status_code >= 400:
                if response.status_code >= 500 and attempt < 2:
                    continue
                raise HefeiCollectionError(f"站点返回 HTTP {response.status_code}")
            body_prefix = response.content[:4096].decode("utf-8", errors="ignore").lower()
            if any(marker in body_prefix for marker in ("验证码", "captcha", "访问受限", "waf")):
                raise HefeiManualAttention("站点要求验证码或触发访问控制，已转人工处理")
            return response
        raise HefeiCollectionError("请求重试后失败")


def parse_hefei_detail(html: str, *, detail_url: str) -> HefeiDetail:
    _require_hefei_url(detail_url)
    soup = BeautifulSoup(html, "html.parser")
    container = soup.select_one('div[data-id="tab-002001001"]')
    if not isinstance(container, Tag):
        raise HefeiCollectionError("详情页缺少招标公告内容区")
    snapshot = str(container)
    text = "\n".join(container.stripped_strings)
    attachments: list[HefeiAttachment] = []
    seen_identifiers: set[str] = set()
    seen_urls: set[str] = set()
    # The site normally renders tender downloads at the bottom of the detail
    # pane. Traverse backwards so a repeated link keeps the bottom attachment.
    for link in reversed(container.find_all("a", href=True)):
        url = urljoin(detail_url, str(link["href"]).strip())
        try:
            _require_hefei_url(url)
        except HefeiCollectionError:
            continue
        labels = _attachment_labels(link, url)
        if not _is_tender_pdf_candidate(link, container, labels, url):
            continue
        filename = _attachment_filename(labels)
        identifier = _attachment_identifier(url)
        if identifier in seen_identifiers or url in seen_urls:
            continue
        seen_identifiers.add(identifier)
        seen_urls.add(url)
        attachments.append(HefeiAttachment(filename, url, identifier))
    attachments.reverse()

    return HefeiDetail(
        html_snapshot=snapshot,
        text=text,
        project_number=_extract_value(text, r"招标项目编号[：:]\s*([^\s，。；;]+)"),
        tenderer=_extract_value(text, r"(?:招\s*标\s*人|招标人)[：:]\s*([^\n，。；;]+)"),
        location=_extract_value(text, r"(?:建设地点|项目地点)[：:]\s*([^\n。；;]+)"),
        amount=_extract_amount(text),
        deadline=_extract_deadline(text),
        scope=_extract_value(text, r"招标范围[：:]\s*([^\n]+)"),
        qualification_text=_qualification_section(text),
        evaluation_criteria_text=_evaluation_criteria_section(text),
        attachments=attachments,
    )


async def collect_hefei_notices(
    db: Session,
    *,
    adapter: HefeiAdapter,
    storage: ObjectStorage,
    target_date: date,
    source_code: str = "hefei",
    min_amount: float | None = None,
    max_amount: float | None = None,
) -> CollectionSummary:
    notices = await adapter.list_notices(target_date)
    summary = CollectionSummary(target_date=target_date, total=len(notices))
    source = db.get(Source, source_code)

    for notice in notices:
        prefetched_detail = None
        if min_amount is not None or max_amount is not None:
            try:
                prefetched_detail = await adapter.fetch_detail(notice)
            except Exception:
                # The normal path below records detail failures for human recovery.
                pass
            if prefetched_detail is not None and not amount_matches(
                prefetched_detail.amount, min_amount, max_amount
            ):
                summary.amount_filtered += 1
                continue
        item = db.scalar(
            select(Opportunity).where(
                Opportunity.source_code == source_code,
                Opportunity.external_id == notice.external_id,
            )
        )
        is_new = item is None
        if item is None:
            item = Opportunity(
                source_code=source_code,
                external_id=notice.external_id,
                title=notice.title,
                region=notice.region,
                category="工程建设",
                amount=None,
                deadline=None,
                source_url=notice.source_url,
                published_at=notice.published_at,
                crawl_date=target_date,
                collection_status="collecting",
                collection_detail={"project_number": notice.project_number},
                due_diligence_status="pending",
                relevance_verdict="uncertain",
                screening_review_status="pending",
            )
            db.add(item)
            db.flush()
            summary.new += 1
        else:
            item.title = notice.title
            item.region = notice.region
            item.source_url = notice.source_url
            item.published_at = notice.published_at
            item.crawl_date = target_date
        db.commit()

        failures: list[dict[str, str]] = []
        try:
            detail = prefetched_detail or await adapter.fetch_detail(notice)
        except Exception as exc:
            item.collection_status = "detail_failed"
            failures.append({"stage": "detail", "reason": _error_text(exc)})
            item.collection_detail = {
                **dict(item.collection_detail or {}),
                "failures": failures,
            }
            if is_new:
                summary.analysis_opportunity_ids.append(item.id)
            summary.failed += 1
            summary.items.append(_summary_item(item, "new" if is_new else "unchanged"))
            db.commit()
            continue

        downloaded: list[tuple[HefeiAttachment, bytes, str]] = []
        for attachment in detail.attachments:
            try:
                content = await adapter.download_pdf(attachment)
                downloaded.append((attachment, content, sha256(content).hexdigest()))
            except Exception as exc:
                failures.append(
                    {
                        "stage": "download",
                        "attachment": attachment.filename,
                        "attachment_id": attachment.attachment_id,
                        "reason": _error_text(exc),
                    }
                )

        content_hash = sha256(detail.html_snapshot.encode("utf-8")).hexdigest()
        declared_manifest = [
            _attachment_manifest_entry(attachment) for attachment in detail.attachments
        ]
        manifest_hash = sha256(
            json.dumps(declared_manifest, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()
        current_attachments = db.scalars(
            select(OpportunityAttachment).where(
                OpportunityAttachment.opportunity_id == item.id,
                OpportunityAttachment.notice_version == item.notice_version,
                OpportunityAttachment.file_category == "tender_document",
            )
        ).all()
        current_by_identifier = {
            attachment.attachment_identifier: attachment
            for attachment in current_attachments
            if attachment.attachment_identifier
        }
        downloaded_by_identifier = {
            attachment.attachment_id: digest
            for attachment, _, digest in downloaded
        }
        content_changed = any(
            current_by_identifier.get(attachment.attachment_id) is not None
            and current_by_identifier[attachment.attachment_id].sha256 != digest
            for attachment, _, digest in downloaded
        )
        changed = is_new or (
            item.content_hash != content_hash
            or item.attachment_manifest_hash != manifest_hash
            or content_changed
        )
        if changed and not is_new:
            item.notice_version += 1
            summary.updated += 1
            _invalidate_approvals(db, item)
        if changed:
            item.content_hash = content_hash
            item.attachment_manifest_hash = manifest_hash
            item.detail_html = detail.html_snapshot
            item.amount = detail.amount
            item.deadline = detail.deadline
            item.due_diligence_status = "pending"
            item.due_diligence_result = {}
            item.relevance_verdict = "uncertain"
            item.screening_review_status = "pending"
            item.screening_review_reason = ""

        # A failed download does not change the declared manifest. Persist any
        # newly recovered files into the current version without duplicating
        # files that were already archived successfully.
        current_by_identifier = {
            attachment.attachment_identifier: attachment
            for attachment in db.scalars(
                select(OpportunityAttachment).where(
                    OpportunityAttachment.opportunity_id == item.id,
                    OpportunityAttachment.notice_version == item.notice_version,
                    OpportunityAttachment.file_category == "tender_document",
                )
            ).all()
            if attachment.attachment_identifier
        }
        recovered_download = False
        for attachment, content, digest in downloaded:
            existing = current_by_identifier.get(attachment.attachment_id)
            if existing is not None and existing.sha256 == digest:
                continue
            recovered_download = True
            attachment_id = str(uuid4())
            storage_key = (
                f"opportunities/{item.id}/notices/v{item.notice_version}/"
                f"{attachment_id}.pdf"
            )
            stored = storage.put(storage_key, content, "application/pdf")
            db.add(
                OpportunityAttachment(
                    id=attachment_id,
                    opportunity_id=item.id,
                    original_filename=attachment.filename,
                    content_type="application/pdf",
                    size=stored.size,
                    sha256=stored.sha256,
                    storage_key=stored.key,
                    source_url=attachment.url,
                    attachment_identifier=attachment.attachment_id,
                    notice_version=item.notice_version,
                    file_category="tender_document",
                    parse_status="pending",
                    parsed_pages=[],
                )
            )

        if not detail.attachments:
            item.collection_status = "missing_tender_pdf"
            failures.append({"stage": "attachment", "reason": "详情页未发现招标文件 PDF"})
            summary.missing_attachments += 1
        elif failures:
            item.collection_status = "download_failed"
            summary.failed += 1
        else:
            item.collection_status = "complete"
            summary.complete += 1
        item.collection_detail = {
            "project_number": detail.project_number or notice.project_number,
            "tenderer": detail.tenderer,
            "location": detail.location,
            "scope": detail.scope,
            "qualification_text": detail.qualification_text,
            "evaluation_criteria_text": detail.evaluation_criteria_text,
            "attachment_manifest": _collection_manifest(
                detail.attachments,
                downloaded_by_identifier=downloaded_by_identifier,
                failures=failures,
            ),
            "failures": failures,
        }
        if changed or (
            recovered_download
            and not failures
            and item.due_diligence_status in {"pending", "failed"}
        ):
            if item.id not in summary.analysis_opportunity_ids:
                summary.analysis_opportunity_ids.append(item.id)
        summary.items.append(
            _summary_item(item, "new" if is_new else "updated" if changed else "unchanged")
        )
        db.commit()

    if source is not None:
        source.notice_count += summary.new
        source.last_run_at = datetime.now(tz=SHANGHAI)
        source.health = "attention" if summary.failed or summary.missing_attachments else "healthy"
        db.commit()
    return summary


def _require_hefei_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != "ggzy.hefei.gov.cn":
        raise HefeiCollectionError("合肥采集仅允许访问公开同源 HTTPS 地址")


def normalize_hefei_source_url(url: str) -> str:
    value = url.strip()
    parsed = urlparse(value)
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or hostname != "ggzy.hefei.gov.cn":
        raise HefeiCollectionError("合肥采集仅允许访问公开同源 HTTPS 地址")
    if parsed.path in {"", "/"}:
        return HEFEI_LIST_URL
    if not parsed.path.startswith("/jyxx/002001/"):
        raise HefeiCollectionError("该地址不在合肥工程建设招标信息栏目内")
    return urlunparse(
        (parsed.scheme, hostname, parsed.path, "", parsed.query, "")
    )


def _attachment_labels(link: Tag, url: str) -> list[str]:
    values: list[str] = []
    for attribute in ("title", "download", "data-filename", "data-name", "aria-label"):
        value = str(link.get(attribute) or "").strip()
        if value:
            values.append(unquote(value))
    link_text = link.get_text(" ", strip=True)
    if link_text:
        values.append(unquote(link_text))

    parsed = urlparse(url)
    for key, items in parse_qs(parsed.query).items():
        if key.lower() not in ATTACHMENT_NAME_QUERY_KEYS:
            continue
        values.extend(unquote(str(item)).strip() for item in items if str(item).strip())
    path_name = unquote(Path(parsed.path).name)
    if Path(path_name).suffix.lower() == ".pdf":
        values.append(path_name)
    return list(dict.fromkeys(values))


def _is_tender_pdf_candidate(
    link: Tag,
    container: Tag,
    labels: list[str],
    url: str,
) -> bool:
    local_context = ""
    if isinstance(link.parent, Tag) and link.parent is not container:
        parent_text = link.parent.get_text(" ", strip=True)
        if len(parent_text) <= 240:
            local_context = parent_text
    attachment_identity = " ".join([*labels, unquote(url)])
    searchable = " ".join([attachment_identity, local_context])
    if "招标文件" not in searchable:
        return False
    if any(marker in attachment_identity for marker in NON_TENDER_ATTACHMENT_MARKERS):
        return False

    explicit_suffixes = {
        Path(value.strip().strip('"\'')).suffix.lower()
        for value in labels
        if Path(value.strip().strip('"\'')).suffix
    }
    file_suffixes = explicit_suffixes - WEB_ENDPOINT_SUFFIXES
    return not file_suffixes or ".pdf" in file_suffixes


def _attachment_filename(labels: list[str]) -> str:
    selected = next(
        (value for value in labels if Path(value.strip().strip('"\'')).suffix.lower() == ".pdf"),
        next((value for value in labels if "招标文件" in value), "招标文件"),
    )
    filename = Path(selected.strip().strip('"\'').replace("\\", "/")).name.strip()
    if Path(filename).suffix.lower() != ".pdf":
        filename = f"{filename.rstrip('.')}.pdf"
    return filename


def _attachment_identifier(url: str) -> str:
    parsed = urlparse(url)
    query = {key.lower(): values for key, values in parse_qs(parsed.query).items()}
    for key in ATTACHMENT_ID_QUERY_KEYS:
        value = str((query.get(key) or [""])[0]).strip()
        if value:
            return value
    path_stem = Path(unquote(parsed.path)).stem.strip()
    if path_stem and Path(unquote(parsed.path)).suffix.lower() not in WEB_ENDPOINT_SUFFIXES:
        return path_stem
    return sha256(url.encode("utf-8")).hexdigest()[:24]


def _extract_value(text: str, pattern: str) -> str | None:
    match = re.search(pattern, text)
    return match.group(1).strip() if match else None


def _extract_amount(text: str) -> float | None:
    match = re.search(
        r"(?:合同估算价|最高投标限价|预算金额|项目投资金额)[：:]\s*"
        r"([\d,.]+)\s*(亿元|万元|元)",
        text,
    )
    if not match:
        return None
    value = float(match.group(1).replace(",", ""))
    return value * {"亿元": 100_000_000, "万元": 10_000, "元": 1}[match.group(2)]


def _extract_deadline(text: str) -> datetime | None:
    match = re.search(
        r"(?:截止时间为|投标截止时间[：:]?|开标时间[：:]?)\s*"
        r"(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2})时(\d{1,2})分",
        text,
    )
    if not match:
        return None
    return datetime(*(int(value) for value in match.groups()), tzinfo=SHANGHAI)


def _qualification_section(text: str) -> str:
    match = re.search(r"(?:3[.、]\s*)?投标人资格要求\s*(.*?)(?=\n?4[.、]\s*招标文件|$)", text, re.S)
    return match.group(1).strip() if match else ""


def _evaluation_criteria_section(text: str) -> str:
    match = re.search(
        r"(?:详细评审标准|商务文件详细评审(?:标准)?|商务标详细评审(?:标准)?|评标办法|评分标准|评审因素)[：:]?\s*(.*?)(?=\n(?:合同条款|联系方式|发布媒介|其他事项)[：:]?|$)",
        text,
        re.S,
    )
    return match.group(1).strip() if match else ""


def _invalidate_approvals(db: Session, opportunity: Opportunity) -> None:
    approvals = db.scalars(
        select(ApprovalRecord).where(
            ApprovalRecord.opportunity_id == opportunity.id,
            ApprovalRecord.active.is_(True),
        )
    ).all()
    for approval in approvals:
        approval.active = False
    if approvals:
        audit(
            db,
            "workflow.approval_invalidated",
            entity_type="opportunity",
            entity_id=str(opportunity.id),
            detail={"reason": "采集到公告新版本", "count": len(approvals)},
        )


def _error_text(exc: Exception) -> str:
    return str(exc) or exc.__class__.__name__


def _attachment_manifest_entry(attachment: HefeiAttachment) -> dict[str, str]:
    return {
        "id": attachment.attachment_id,
        "filename": attachment.filename,
        "url": attachment.url,
    }


def _collection_manifest(
    attachments: list[HefeiAttachment],
    *,
    downloaded_by_identifier: dict[str, str],
    failures: list[dict[str, str]],
) -> list[dict[str, Any]]:
    failure_by_identifier = {
        str(failure.get("attachment_id")): failure.get("reason", "")
        for failure in failures
        if failure.get("attachment_id")
    }
    manifest: list[dict[str, Any]] = []
    for attachment in attachments:
        entry: dict[str, Any] = _attachment_manifest_entry(attachment)
        digest = downloaded_by_identifier.get(attachment.attachment_id)
        if digest:
            entry.update({"sha256": digest, "download_status": "downloaded"})
        else:
            entry.update(
                {
                    "sha256": None,
                    "download_status": "failed",
                    "failure": failure_by_identifier.get(
                        attachment.attachment_id, "下载失败"
                    ),
                }
            )
        manifest.append(entry)
    return manifest


def _summary_item(item: Opportunity, state: str) -> dict[str, Any]:
    return {
        "opportunity_id": item.id,
        "external_id": item.external_id,
        "title": item.title,
        "state": state,
        "collection_status": item.collection_status,
        "url": item.source_url,
    }
