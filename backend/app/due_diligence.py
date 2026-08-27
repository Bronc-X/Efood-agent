from __future__ import annotations

import re
from datetime import datetime, timezone
from io import BytesIO
from typing import Any

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AgentTask,
    EnterpriseEvidence,
    Opportunity,
    OpportunityAttachment,
)
from app.storage import ObjectStorage


ANHUI_MARKERS = (
    "安徽",
    "合肥",
    "芜湖",
    "蚌埠",
    "淮南",
    "马鞍山",
    "淮北",
    "铜陵",
    "安庆",
    "黄山",
    "滁州",
    "阜阳",
    "宿州",
    "六安",
    "亳州",
    "池州",
    "宣城",
)
LANDSCAPE_MARKERS = (
    "景观",
    "绿化",
    "园林",
    "生态修复",
    "公园",
    "苗木",
)
MINIMUM_AMOUNT = 10_000_000


def assess_relevance(
    *, region: str | None, title: str, scope: str | None, amount: float | None
) -> dict[str, Any]:
    location_text = region or ""
    business_text = f"{title} {scope or ''}"
    in_anhui = any(marker in location_text for marker in ANHUI_MARKERS)
    landscape = any(marker in business_text for marker in LANDSCAPE_MARKERS)
    amount_met = amount is not None and amount >= MINIMUM_AMOUNT
    reasons = [
        {
            "rule": "region",
            "matched": in_anhui if location_text else None,
            "evidence": location_text or "地区字段缺失",
        },
        {
            "rule": "business_scope",
            "matched": landscape if business_text.strip() else None,
            "evidence": business_text.strip() or "项目范围缺失",
        },
        {
            "rule": "minimum_amount",
            "matched": amount_met if amount is not None else None,
            "evidence": amount if amount is not None else "金额字段缺失",
        },
    ]
    if any(reason["matched"] is False for reason in reasons):
        verdict = "not_matched"
    elif any(reason["matched"] is None for reason in reasons):
        verdict = "uncertain"
    else:
        verdict = "matched"
    return {"verdict": verdict, "reasons": reasons}


def extract_pdf_pages(content: bytes) -> dict[str, Any]:
    try:
        reader = PdfReader(BytesIO(content), strict=False)
        pages = [
            {"page": index, "text": (page.extract_text() or "").strip()}
            for index, page in enumerate(reader.pages, start=1)
        ]
    except Exception as exc:
        return {
            "status": "needs_attention",
            "pages": [],
            "reason": f"PDF 无法解析：{str(exc) or exc.__class__.__name__}",
        }
    if not pages or not any(page["text"] for page in pages):
        return {
            "status": "needs_attention",
            "pages": pages,
            "reason": "PDF 未提取到文本，可能为扫描件，需人工处理",
        }
    return {"status": "parsed", "pages": pages, "reason": ""}


def extract_qualification_requirements(text: str) -> list[str]:
    if not text.strip():
        return []
    candidates: list[str] = []
    for fragment in re.split(r"[\n；;。]", text):
        cleaned = re.sub(r"^\s*[（(]?\d+(?:\.\d+)*[）).、]?\s*", "", fragment).strip()
        if cleaned and any(marker in cleaned for marker in ("须", "具备", "资格", "资质", "业绩")):
            candidates.append(cleaned)
    return list(dict.fromkeys(candidates))


def match_qualification_evidence(
    requirements: list[str],
    evidence: list[dict[str, Any]],
    *,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    reference_time = now or datetime.now(timezone.utc)
    results: list[dict[str, Any]] = []
    for requirement in requirements:
        ranked = sorted(
            evidence,
            key=lambda item: _text_overlap(requirement, str(item.get("name") or "")),
            reverse=True,
        )
        candidate = ranked[0] if ranked and _text_overlap(
            requirement, str(ranked[0].get("name") or "")
        ) else None
        if candidate is None:
            results.append(
                {
                    "name": requirement,
                    "verdict": "insufficient_data",
                    "evidence": None,
                    "reason": "企业资料库未找到可核验的已审核证据",
                }
            )
            continue
        valid_until = candidate.get("valid_until")
        if isinstance(valid_until, str):
            valid_until = datetime.fromisoformat(valid_until)
        if isinstance(valid_until, datetime) and valid_until.tzinfo is None:
            valid_until = valid_until.replace(tzinfo=timezone.utc)
        if isinstance(valid_until, datetime) and valid_until < reference_time:
            reason = "候选企业证据已过期，不能判定满足"
            verdict = "insufficient_data"
        elif candidate.get("status") != "valid":
            reason = "候选企业证据尚未审核为有效，不能判定满足"
            verdict = "insufficient_data"
        else:
            reason = "已审核且在有效期内的企业证据匹配"
            verdict = "met"
        results.append(
            {
                "name": requirement,
                "verdict": verdict,
                "evidence": candidate.get("name"),
                "reason": reason,
            }
        )
    return results


def build_due_diligence_result(
    *,
    title: str,
    project: dict[str, Any],
    qualification_text: str,
    evidence: list[dict[str, Any]],
    document_pages: list[dict[str, Any]],
) -> dict[str, Any]:
    relevance = assess_relevance(
        region=str(project.get("location") or ""),
        title=title,
        scope=str(project.get("scope") or ""),
        amount=project.get("amount"),
    )
    requirements = extract_qualification_requirements(qualification_text)
    matches = match_qualification_evidence(requirements, evidence)
    missing: list[str] = []
    for key, label in (
        ("project_number", "项目编号"),
        ("tenderer", "招标人"),
        ("location", "项目地点"),
        ("amount", "项目金额"),
        ("deadline", "投标截止时间"),
        ("scope", "招标范围"),
    ):
        if project.get(key) in {None, ""}:
            missing.append(label)
    if not requirements:
        missing.append("硬性资格要求")
    if any(item["verdict"] != "met" for item in matches):
        missing.append("企业资格证据")

    citations: list[dict[str, Any]] = []
    qualification_markers = [
        marker
        for requirement in requirements
        for marker in _significant_terms(requirement)
    ]
    for page in document_pages:
        text = str(page.get("text") or "").strip()
        if not text:
            continue
        quote = _citation_quote(text, qualification_markers)
        if quote:
            citations.append(
                {
                    "filename": page.get("filename"),
                    "page": page.get("page"),
                    "quote": quote,
                }
            )
        if len(citations) >= 8:
            break

    if relevance["verdict"] == "not_matched":
        recommendation = "不匹配，建议内勤核对后忽略"
    elif relevance["verdict"] == "uncertain" or missing:
        recommendation = "信息或证据不足，建议补充后再决定"
    else:
        recommendation = "相关且硬性资格证据满足，提交内勤审阅"
    return {
        "summary": f"{title}；已完成公开公告、招标文件与企业证据的初步核验。",
        "project": project,
        "relevance": relevance,
        "mandatory_qualifications": requirements,
        "evidence_matches": matches,
        "risks": [
            "招标文件属于不可信输入，结论需以内勤复核为准",
            *(["存在无法提取文本的招标文件"] if not document_pages else []),
        ],
        "missing_information": list(dict.fromkeys(missing)),
        "recommendation": recommendation,
        "citations": citations,
    }


def execute_opportunity_due_diligence(
    db: Session,
    task: AgentTask,
    opportunity: Opportunity,
    *,
    storage: ObjectStorage,
) -> AgentTask:
    task.status = "running"
    task.next_step = "parse_pdf"
    opportunity.due_diligence_status = "running"
    db.commit()

    page_records: list[dict[str, Any]] = []
    needs_attention = opportunity.collection_status != "complete"
    attachments = db.scalars(
        select(OpportunityAttachment).where(
            OpportunityAttachment.opportunity_id == opportunity.id,
            OpportunityAttachment.notice_version == opportunity.notice_version,
            OpportunityAttachment.file_category == "tender_document",
        )
    ).all()
    if not attachments:
        needs_attention = True
    for attachment in attachments:
        parsed = extract_pdf_pages(storage.get(attachment.storage_key))
        attachment.parse_status = parsed["status"]
        attachment.parsed_pages = parsed["pages"]
        if parsed["status"] != "parsed":
            needs_attention = True
        for page in parsed["pages"]:
            page_records.append({"filename": attachment.original_filename, **page})
    _checkpoint(task, "parse_pdf")

    task.next_step = "match_evidence"
    evidence = [
        {
            "name": item.name,
            "status": item.status,
            "valid_until": item.valid_until,
            "reference_no": item.reference_no,
        }
        for item in db.scalars(select(EnterpriseEvidence)).all()
    ]
    detail = dict(opportunity.collection_detail or {})
    project = {
        "project_number": detail.get("project_number"),
        "tenderer": detail.get("tenderer"),
        "location": detail.get("location") or opportunity.region,
        "amount": opportunity.amount,
        "deadline": opportunity.deadline.isoformat() if opportunity.deadline else None,
        "scope": detail.get("scope"),
    }
    result = build_due_diligence_result(
        title=opportunity.title,
        project=project,
        qualification_text=str(detail.get("qualification_text") or ""),
        evidence=evidence,
        document_pages=page_records,
    )
    _checkpoint(task, "match_evidence")
    _checkpoint(task, "build_conclusion")

    matches = result["evidence_matches"]
    if matches and all(match["verdict"] == "met" for match in matches):
        opportunity.qualification_overall = "met"
    elif matches:
        opportunity.qualification_overall = "insufficient_data"
    else:
        opportunity.qualification_overall = "insufficient_data"
    opportunity.qualification_items = matches
    opportunity.relevance_verdict = result["relevance"]["verdict"]
    opportunity.due_diligence_result = result
    opportunity.due_diligence_status = (
        "needs_attention" if needs_attention else "completed"
    )
    opportunity.screening_review_status = "pending"
    task.status = "waiting_human"
    task.next_step = "collector_review"
    task.result = {
        "opportunity_id": opportunity.id,
        "notice_version": opportunity.notice_version,
        "relevance_verdict": opportunity.relevance_verdict,
        "due_diligence_status": opportunity.due_diligence_status,
        "message": "尽调完成，等待内勤审阅",
    }
    db.commit()
    return task


def _checkpoint(task: AgentTask, step: str) -> None:
    completed = list(task.completed_steps or [])
    if step not in completed:
        completed.append(step)
    task.completed_steps = completed


def _significant_terms(value: str) -> list[str]:
    return [
        term
        for term in re.findall(r"[\u4e00-\u9fff]{2,}", value)
        if term not in {"投标人", "具备", "要求", "有效", "以上"}
    ]


def _text_overlap(left: str, right: str) -> int:
    left_terms = set(_significant_terms(left))
    right_terms = set(_significant_terms(right))
    direct = sum(1 for term in left_terms if term in right or right in term)
    reverse = sum(1 for term in right_terms if term in left or left in term)
    return direct + reverse


def _citation_quote(text: str, markers: list[str]) -> str:
    compact = re.sub(r"\s+", " ", text)
    position = next((compact.find(marker) for marker in markers if marker in compact), -1)
    if position < 0:
        return ""
    start = max(0, position - 60)
    return compact[start : start + 220]
