from __future__ import annotations

import hashlib
import json
import re
from io import BytesIO

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    ApprovalRecord,
    AuditEvent,
    BidDocumentVersion,
    ModelCallAudit,
    Opportunity,
    User,
)


def audit(
    db: Session,
    action: str,
    *,
    actor: User | None = None,
    entity_type: str = "system",
    entity_id: str = "",
    detail: dict | None = None,
) -> AuditEvent:
    event = AuditEvent(
        actor_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else "system",
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        detail=redact_audit_payload(detail or {}),
    )
    db.add(event)
    return event


def record_model_call(
    db: Session,
    *,
    purpose: str,
    opportunity_id: int | None,
    document_version_id: str | None,
    input_data: object,
    output_data: object,
    sent_fields: list[str],
    task_id: str | None = None,
    provider: str = "on-premise",
    model: str = "local-rules-and-retrieval",
    route: str = "local",
    data_classification: str = "restricted",
    latency_ms: int = 0,
    success: bool = True,
    error: str | None = None,
) -> ModelCallAudit:
    def digest(value: object) -> str:
        serialized = json.dumps(
            value,
            ensure_ascii=False,
            sort_keys=True,
            default=str,
        )
        return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

    call = ModelCallAudit(
        task_id=task_id or document_version_id,
        purpose=purpose,
        opportunity_id=opportunity_id,
        document_version_id=document_version_id,
        provider=provider,
        model=model,
        route=route,
        data_classification=data_classification,
        sent_fields=sent_fields,
        input_hash=digest(input_data),
        output_hash=digest(output_data),
        success=success,
        latency_ms=latency_ms,
        error=redact_sensitive_text(error),
    )
    db.add(call)
    return call


SENSITIVE_FIELD_MARKERS = (
    "api_key",
    "apikey",
    "authorization",
    "password",
    "secret",
    "token",
)
PROMPT_FIELD_MARKERS = (
    "prompt",
    "task_instruction",
    "tender_text",
    "document_content",
    "full_input",
    "messages",
)
SECRET_PATTERNS = (
    re.compile(r"sk-[A-Za-z0-9_\-]{8,}"),
    re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{8,}"),
    re.compile(r"(?i)((?:api[_-]?key|authorization|password|secret|token)\s*[:=]\s*)[^\s,;]+"),
)


def redact_audit_payload(value: object) -> object:
    if isinstance(value, dict):
        sanitized: dict = {}
        for raw_key, raw_value in value.items():
            key = str(raw_key)
            normalized = key.lower()
            if any(marker in normalized for marker in SENSITIVE_FIELD_MARKERS):
                sanitized[key] = "[已脱敏]"
            elif any(marker in normalized for marker in PROMPT_FIELD_MARKERS):
                sanitized[key] = "[完整提示词不入审计]"
            else:
                sanitized[key] = redact_audit_payload(raw_value)
        return sanitized
    if isinstance(value, list):
        return [redact_audit_payload(item) for item in value]
    if isinstance(value, str):
        return redact_sensitive_text(value)
    return value


def redact_sensitive_text(value: str | None) -> str | None:
    if value is None:
        return None
    redacted = value
    for pattern in SECRET_PATTERNS:
        redacted = pattern.sub(lambda match: f"{match.group(1)}[已脱敏]" if match.groups() else "[已脱敏]", redacted)
    return redacted


def parse_review_issues(content: str) -> list[dict]:
    cleaned = content.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        cleaned = "\n".join(lines[1:-1]).strip()
    if not cleaned.startswith("["):
        start = cleaned.find("[")
        end = cleaned.rfind("]")
        if start < 0 or end < start:
            raise ValueError("审查模型未返回 JSON 问题清单")
        cleaned = cleaned[start : end + 1]
    parsed = json.loads(cleaned)
    if not isinstance(parsed, list):
        raise ValueError("审查模型返回的问题清单格式无效")

    issues: list[dict] = []
    for raw in parsed:
        if not isinstance(raw, dict):
            raise ValueError("审查问题必须是结构化对象")
        severity = str(raw.get("severity", "warning"))
        if severity not in {"blocking", "warning"}:
            raise ValueError("审查问题级别无效")
        title = str(raw.get("title", "")).strip()
        if not title:
            raise ValueError("审查问题缺少标题")
        issues.append(
            {
                "severity": severity,
                "title": title,
                "location": str(raw.get("location", "全文")),
                "status": "open",
            }
        )
    return issues


def current_version(db: Session, opportunity_id: int) -> BidDocumentVersion | None:
    return db.scalar(
        select(BidDocumentVersion)
        .where(BidDocumentVersion.opportunity_id == opportunity_id)
        .order_by(BidDocumentVersion.number.desc())
        .limit(1)
    )


def current_final_approval(
    db: Session, opportunity_id: int
) -> ApprovalRecord | None:
    return db.scalar(
        select(ApprovalRecord)
        .where(
            ApprovalRecord.opportunity_id == opportunity_id,
            ApprovalRecord.gate == "final",
            ApprovalRecord.active.is_(True),
        )
        .order_by(ApprovalRecord.created_at.desc())
        .limit(1)
    )


def serialize_opportunity(db: Session, item: Opportunity) -> dict:
    version = current_version(db, item.id)
    approval = current_final_approval(db, item.id)
    return {
        "id": item.id,
        "source_code": item.source_code,
        "external_id": item.external_id,
        "title": item.title,
        "region": item.region,
        "category": item.category,
        "amount": item.amount,
        "deadline": item.deadline.isoformat() if item.deadline else None,
        "source_url": item.source_url,
        "published_at": item.published_at.isoformat() if item.published_at else None,
        "crawl_date": item.crawl_date.isoformat() if item.crawl_date else None,
        "collection_status": item.collection_status,
        "collection_detail": item.collection_detail,
        "due_diligence_status": item.due_diligence_status,
        "due_diligence_result": item.due_diligence_result,
        "relevance_verdict": item.relevance_verdict,
        "screening_review_status": item.screening_review_status,
        "screening_review_reason": item.screening_review_reason,
        "status": item.status,
        "intake_mode": (
            "manual_due_diligence"
            if item.source_code == "manual" and item.notice_files
            else "agent_discovery"
        ),
        "notice_version": item.notice_version,
        "notice_files": [
            {
                "id": attachment.id,
                "original_filename": attachment.original_filename,
                "content_type": attachment.content_type,
                "size": attachment.size,
                "sha256": attachment.sha256,
                "source_url": attachment.source_url,
                "attachment_identifier": attachment.attachment_identifier,
                "notice_version": attachment.notice_version,
                "file_category": attachment.file_category,
                "parse_status": attachment.parse_status,
                "parsed_pages": attachment.parsed_pages,
                "created_at": attachment.created_at.isoformat(),
            }
            for attachment in sorted(
                item.notice_files,
                key=lambda value: (value.created_at.isoformat(), value.id),
            )
        ],
        "qualification": {
            "overall": item.qualification_overall,
            "items": item.qualification_items,
        },
        "financial": item.financial_assessment,
        "ai_analysis": item.ai_analysis,
        "review_issues": item.review_issues,
        "result_data": item.result_data,
        "current_version": (
            {
                "id": version.id,
                "number": version.number,
                "content_hash": version.content_hash,
                "content": version.content,
                "notes": version.notes,
                "created_by": version.created_by,
                "created_at": version.created_at.isoformat(),
            }
            if version
            else None
        ),
        "final_approval": (
            {
                "version_id": approval.version_id,
                "reason": approval.reason,
                "created_at": approval.created_at.isoformat(),
            }
            if approval
            else None
        ),
        "created_at": item.created_at.isoformat(),
        "updated_at": item.updated_at.isoformat(),
    }


def create_document_version(
    db: Session,
    opportunity: Opportunity,
    *,
    content: str,
    notes: str,
    actor: User,
) -> BidDocumentVersion:
    previous = current_version(db, opportunity.id)
    version = BidDocumentVersion(
        opportunity_id=opportunity.id,
        number=(previous.number + 1) if previous else 1,
        content_hash=hashlib.sha256(content.encode("utf-8")).hexdigest(),
        content=content,
        notes=notes,
        created_by=actor.full_name,
    )
    db.add(version)
    db.flush()
    return version


def build_docx(opportunity: Opportunity, version: BidDocumentVersion) -> BytesIO:
    document = Document()
    styles = document.styles
    styles["Normal"].font.name = "Noto Sans CJK SC"
    styles["Normal"].font.size = Pt(10.5)

    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = title.add_run("投 标 文 件")
    run.bold = True
    run.font.size = Pt(22)
    subtitle = document.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.add_run(opportunity.title).bold = True
    document.add_paragraph("投标人：中徽生态环境有限公司")
    document.add_paragraph(f"文件版本：V{version.number}")
    document.add_page_break()

    for line in version.content.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped[:2] in {"一、", "二、", "三、", "四、", "五、", "六、", "七、", "八、", "九、", "十、"}:
            document.add_heading(stripped, level=1)
        else:
            document.add_paragraph(stripped)

    evidence = document.add_heading("证据与待确认事项", level=1)
    evidence.add_run()
    table = document.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    headers = table.rows[0].cells
    headers[0].text = "事项"
    headers[1].text = "状态"
    headers[2].text = "来源"
    for item in opportunity.qualification_items:
        cells = table.add_row().cells
        cells[0].text = str(item.get("name", "资格条件"))
        cells[1].text = str(item.get("verdict", "资料不足"))
        cells[2].text = str(item.get("evidence", "待补充"))

    output = BytesIO()
    document.save(output)
    output.seek(0)
    return output
