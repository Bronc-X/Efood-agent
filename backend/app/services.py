from __future__ import annotations

import hashlib
import json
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
        detail=detail or {},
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
        error=error,
    )
    db.add(call)
    return call


def build_local_review_issues(content: str) -> list[dict]:
    issues = []
    if "[待确认]" in content:
        issues.append(
            {
                "severity": "warning",
                "title": "存在待确认材料",
                "location": "证据与附件",
                "status": "open",
            }
        )
    return issues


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


def build_standard_draft(opportunity: Opportunity, notes: str) -> str:
    amount = f"{opportunity.amount / 10_000:.2f} 万元"
    sections = [
        "一、投标函及投标函附录",
        "二、法定代表人身份证明及授权委托书",
        "三、资格审查资料与要求响应矩阵",
        "四、商务报价与项目成本说明",
        "五、施工组织设计",
        "六、工期、质量与安全文明施工保障",
        "七、项目管理机构、人员与设备配置",
        "八、绿化养护方案与环境保护措施",
        "九、类似项目业绩",
        "十、偏离表及附件索引",
    ]
    return "\n".join(
        [
            "中徽生态环境有限公司投标文件",
            f"项目名称：{opportunity.title}",
            f"项目金额：{amount}",
            f"编制说明：{notes or '依据招标文件与企业资料库生成'}",
            "",
            *sections,
            "",
            "[待确认] 具体资质、人员、报价和业绩须由编制人员引用已审核材料。",
        ]
    )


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
