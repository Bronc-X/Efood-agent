from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from io import BytesIO
from typing import Any

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import (
    ModelGateway,
    ModelGatewayError,
    ModelRoute,
    parse_notice_analysis,
    parse_qualification_analysis,
)
from app.models import (
    AgentTask,
    EnterpriseEvidence,
    Opportunity,
    OpportunityAttachment,
)
from app.storage import ObjectStorage
from app.services import record_model_call


QUALIFICATION_EVIDENCE_TYPES = {
    "qualification": ("qualification", "other"),
    "project_manager": ("personnel", "other"),
    "performance": ("performance", "other"),
}
DETAILED_REVIEW_EVIDENCE_TYPES = {
    "performance": ("performance",),
    "honor": ("honor",),
}
EVIDENCE_TYPE_ALIASES = {
    "企业资质": "qualification",
    "企业业绩": "performance",
    "企业荣誉": "honor",
    "人员信息": "personnel",
    "其它信息": "other",
    "其他信息": "other",
}
EVIDENCE_TYPE_LABELS = {
    "qualification": "企业资质",
    "performance": "企业业绩",
    "honor": "企业荣誉",
    "personnel": "人员信息",
    "other": "其它信息",
}
QUALIFICATION_SECTION_HEADINGS = (
    "投标人资格要求",
    "投标资格要求",
    "投标人资格条件",
    "资格审查条件",
)
QUALIFICATION_SECTION_END_HEADINGS = (
    "招标文件获取",
    "招标文件的获取",
    "投标文件递交",
    "投标文件的递交",
    "开标时间",
    "开标地点",
    "评标办法",
    "详细评审标准",
    "商务文件详细评审",
)
DETAILED_REVIEW_SECTION_HEADINGS = (
    "商务文件详细评审标准",
    "商务文件详细评审",
    "商务标详细评审标准",
    "商务标详细评审",
    "详细评审标准",
)
DETAILED_REVIEW_SECTION_END_HEADINGS = (
    "技术文件详细评审",
    "技术标详细评审",
    "报价文件详细评审",
    "价格评审",
    "合同条款",
    "投标文件格式",
    "否决投标条款",
)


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


def extract_tender_document_sections(
    document_pages: list[dict[str, Any]],
) -> dict[str, str]:
    document_text = "\n".join(
        str(page.get("text") or "")
        for page in document_pages
        if str(page.get("text") or "").strip()
    )
    return {
        "qualification_text": _extract_heading_sections(
            document_text,
            start_headings=QUALIFICATION_SECTION_HEADINGS,
            end_headings=QUALIFICATION_SECTION_END_HEADINGS,
            max_block_chars=6_000,
        ),
        "evaluation_criteria_text": _extract_heading_sections(
            document_text,
            start_headings=DETAILED_REVIEW_SECTION_HEADINGS,
            end_headings=DETAILED_REVIEW_SECTION_END_HEADINGS,
            max_block_chars=12_000,
        ),
    }


def extract_qualification_requirements(text: str) -> list[str]:
    return [
        fragment
        for fragment in _requirement_fragments(text)
        if _requirement_profile(fragment, section="qualification")[0]
        and _is_qualification_clause(fragment)
    ]


def extract_detailed_review_criteria(text: str) -> list[str]:
    return [
        fragment
        for fragment in _requirement_fragments(text)
        if _requirement_profile(fragment, section="detailed_review")[0]
        and _is_scored_review_clause(fragment)
    ]


def match_qualification_evidence(
    requirements: list[str],
    evidence: list[dict[str, Any]],
    *,
    now: datetime | None = None,
    section: str = "qualification",
) -> list[dict[str, Any]]:
    reference_time = now or datetime.now(timezone.utc)
    results: list[dict[str, Any]] = []
    for requirement in requirements:
        for requirement_type, allowed_types in _requirement_scopes(
            requirement,
            section=section,
        ):
            eligible_evidence = [
                item
                for item in evidence
                if _normalize_evidence_type(item.get("evidence_type")) in allowed_types
            ]
            ranked = sorted(
                eligible_evidence,
                key=lambda item: _text_overlap(
                    requirement,
                    _evidence_search_text(item),
                ),
                reverse=True,
            )
            candidate = ranked[0] if ranked and _text_overlap(
                requirement, _evidence_search_text(ranked[0])
            ) else None
            if candidate is None:
                results.append(
                    {
                        "name": requirement,
                        "verdict": "insufficient_data",
                        "evidence": None,
                        "requirement_type": requirement_type,
                        "review_section": section,
                        "source_categories": list(allowed_types),
                        "reason": f"企业资料库未在{_evidence_type_labels(allowed_types)}中找到可核验的有效证据",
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
                    "evidence_type": candidate.get("evidence_type"),
                    "requirement_type": requirement_type,
                    "review_section": section,
                    "source_categories": list(allowed_types),
                    "reason": reason,
                }
            )
    return results


def build_due_diligence_result(
    *,
    title: str,
    project: dict[str, Any],
    qualification_text: str,
    evaluation_criteria_text: str = "",
    evidence: list[dict[str, Any]],
    document_pages: list[dict[str, Any]],
) -> dict[str, Any]:
    requirements = extract_qualification_requirements(qualification_text)
    detailed_review_criteria = extract_detailed_review_criteria(evaluation_criteria_text)
    qualification_matches = match_qualification_evidence(
        requirements,
        evidence,
        section="qualification",
    )
    detailed_review_matches = match_qualification_evidence(
        detailed_review_criteria,
        evidence,
        section="detailed_review",
    )
    matches = [*qualification_matches, *detailed_review_matches]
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
    if not qualification_text.strip():
        missing.append("资格要求原文")
    if any(item["verdict"] != "met" for item in qualification_matches):
        missing.append("企业资格证据")
    if any(item["verdict"] != "met" for item in detailed_review_matches):
        missing.append("详细评审匹配资料")

    citations: list[dict[str, Any]] = []
    qualification_markers = [
        marker
        for requirement in [*requirements, *detailed_review_criteria]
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

    if missing:
        recommendation = "信息或证据不足，建议补充后再决定"
    elif not detailed_review_criteria:
        recommendation = "资格要求已完成初步匹配；详细评审未发现业绩、奖项或荣誉条款，无需执行该部分尽调，提交人员审阅"
    else:
        recommendation = "资格要求及详细评审标准已完成初步匹配，提交人员审阅"
    return {
        "summary": f"{title}；已完成公开公告、招标文件与企业证据的初步核验。",
        "project": project,
        "mandatory_qualifications": requirements,
        "detailed_review_criteria": detailed_review_criteria,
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
    gateway: ModelGateway | None = None,
    data_classification: str = "restricted",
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
    db.commit()

    task.next_step = "match_evidence"
    evidence = [
        {
            "name": item.name,
            "status": item.status,
            "valid_until": item.valid_until,
            "reference_no": item.reference_no,
            "evidence_type": item.evidence_type,
            "metadata": _citable_evidence_metadata(item.metadata_json),
        }
        for item in db.scalars(select(EnterpriseEvidence)).all()
        if is_citable_evidence(item)
    ]
    detail = dict(opportunity.collection_detail or {})
    tender_sections = extract_tender_document_sections(page_records)
    project = {
        "project_number": detail.get("project_number"),
        "tenderer": detail.get("tenderer"),
        "location": detail.get("location") or opportunity.region,
        "amount": opportunity.amount,
        "deadline": opportunity.deadline.isoformat() if opportunity.deadline else None,
        "scope": detail.get("scope"),
    }
    qualification_text = _merge_sections(
        str(detail.get("qualification_text") or ""),
        tender_sections["qualification_text"],
    )
    evaluation_criteria_text = _merge_sections(
        str(detail.get("evaluation_criteria_text") or ""),
        tender_sections["evaluation_criteria_text"],
    )
    result = build_due_diligence_result(
        title=opportunity.title,
        project=project,
        qualification_text=qualification_text,
        evaluation_criteria_text=evaluation_criteria_text,
        evidence=evidence,
        document_pages=page_records,
    )
    # Never hold a SQLite transaction while waiting on the external model.
    db.commit()
    model_failures: list[str] = []
    if gateway is not None:
        notice_input = {
            "title": opportunity.title,
            "project": project,
            "qualification_text": qualification_text,
            "evaluation_criteria_text": evaluation_criteria_text,
            "document_context": _model_document_context(page_records),
        }
        notice_analysis = _run_model_analysis(
            db,
            gateway=gateway,
            task=task,
            opportunity=opportunity,
            purpose="notice_analysis",
            instruction=(
                "提取公告摘要、项目风险和对应原文引用；硬性资格要求只提取资质要求、"
                "项目经理要求和业绩要求，忽略其它资格条款；只返回 JSON 对象，"
                "字段为 summary、qualification_requirements、risk_factors、citations"
            ),
            input_data=notice_input,
            sent_fields=[key for key, value in notice_input.items() if value],
            parser=parse_notice_analysis,
            local_output={
                "summary": result["summary"],
                "qualification_requirements": result["mandatory_qualifications"],
                "risk_factors": result["risks"],
                "citations": [citation["quote"] for citation in result["citations"]],
            },
            data_classification=data_classification,
            failures=model_failures,
        )
        if notice_analysis is not None:
            opportunity.ai_analysis = {"status": "completed", **notice_analysis}

        matching_scopes = _model_matching_scopes(
            result["mandatory_qualifications"],
            result["detailed_review_criteria"],
            evidence,
        )
        if matching_scopes:
            qualification_input = {"matching_scopes": matching_scopes}
            qualification_advice = _run_model_analysis(
                db,
                gateway=gateway,
                task=task,
                opportunity=opportunity,
                purpose="qualification_analysis",
                instruction=(
                    "逐条比对匹配作用域。资格要求中，资质要求只能使用企业资质或其它信息，"
                    "项目经理要求只能使用人员信息或其它信息，业绩要求只能使用企业业绩或其它信息；"
                    "详细评审只处理含业绩、奖项或荣誉字眼的条款，其中业绩只能使用企业业绩，"
                    "奖项或荣誉只能使用企业荣誉。不得跨类别引用证据，只提供人工核对建议，"
                    "不得给出通过结论；只返回 JSON 对象，字段 matches 为对象数组，每项包含 "
                    "requirement、evidence_name、reason"
                ),
                input_data=qualification_input,
                sent_fields=["matching_scopes"],
                parser=parse_qualification_analysis,
                local_output={"matches": []},
                data_classification=data_classification,
                failures=model_failures,
            )
            if qualification_advice is not None:
                result["ai_qualification_advice"] = qualification_advice["matches"]
        if model_failures:
            needs_attention = True
            opportunity.ai_analysis = {
                **dict(opportunity.ai_analysis or {}),
                "status": "failed",
                "error": "模型分析失败，已转入人工审阅",
            }
            result["risks"] = list(
                dict.fromkeys([*result["risks"], "模型分析失败，需人工复核本地规则结论"])
            )
    _checkpoint(task, "match_evidence")
    _checkpoint(task, "build_conclusion")

    matches = result["evidence_matches"]
    qualification_matches = [
        match for match in matches if match.get("review_section") == "qualification"
    ]
    if qualification_matches and all(
        match["verdict"] == "met" for match in qualification_matches
    ):
        opportunity.qualification_overall = "met"
    elif qualification_matches:
        opportunity.qualification_overall = "insufficient_data"
    else:
        opportunity.qualification_overall = "insufficient_data"
    opportunity.qualification_items = matches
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
        "due_diligence_status": opportunity.due_diligence_status,
        "model_analysis_status": "failed" if model_failures else "completed" if gateway else "not_run",
        "message": "尽调完成，等待内勤审阅",
    }
    db.commit()
    return task


def _model_document_context(page_records: list[dict[str, Any]]) -> str:
    context = "\n\n".join(
        f"{page.get('filename') or '招标文件'} 第{page.get('page') or '?'}页\n"
        f"{str(page.get('text') or '').strip()}"
        for page in page_records
        if str(page.get("text") or "").strip()
    )
    return context[:30_000]


def _extract_heading_sections(
    text: str,
    *,
    start_headings: tuple[str, ...],
    end_headings: tuple[str, ...],
    max_chars: int = 20_000,
    max_block_chars: int = 10_000,
) -> str:
    captured: list[str] = []
    active = False
    start_number: tuple[int, ...] | None = None
    block_chars = 0
    for raw_line in text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line:
            continue
        start_heading = _line_heading(line, start_headings)
        if start_heading:
            tail = line.split(start_heading, 1)[1].lstrip(" ：:、")
            if re.fullmatch(r"[.．·…\s]+\d+", tail):
                active = False
                continue
            if not tail or re.fullmatch(r"[（(][^）)]{1,30}[）)]", tail):
                active = True
                start_number = _section_number(line)
                block_chars = 0
                if tail:
                    captured.append(tail)
                    block_chars += len(tail)
                continue
        if active and _line_heading(line, end_headings):
            active = False
            continue
        if active and _is_later_section_heading(line, start_number):
            active = False
            continue
        if active:
            captured.append(line)
            block_chars += len(line)
            if block_chars >= max_block_chars:
                active = False
            if sum(len(value) for value in captured) >= max_chars:
                break
    return "\n".join(captured)[:max_chars].strip()


def _line_heading(line: str, headings: tuple[str, ...]) -> str | None:
    for heading in headings:
        position = line.find(heading)
        if 0 <= position <= 30:
            return heading
    return None


def _section_number(line: str) -> tuple[int, ...] | None:
    match = re.match(r"^\s*(\d+(?:\.\d+)*)[.、]?\s*", line)
    if not match:
        return None
    return tuple(int(value) for value in match.group(1).split("."))


def _is_later_section_heading(
    line: str,
    start_number: tuple[int, ...] | None,
) -> bool:
    if re.match(r"^(?:第[一二三四五六七八九十百\d]+章|附件\s*\d+)[：:]?\s*", line):
        return True
    number = _section_number(line)
    if start_number is None or number is None:
        return False
    return len(number) <= len(start_number) and number != start_number


def _merge_sections(*values: str) -> str:
    return "\n".join(dict.fromkeys(value.strip() for value in values if value.strip()))


def _evidence_search_text(item: dict[str, Any]) -> str:
    metadata = item.get("metadata")
    metadata_text = json.dumps(metadata, ensure_ascii=False, default=str) if metadata else ""
    return " ".join(
        str(item.get(field) or "")
        for field in ("name", "reference_no", "evidence_type")
    ) + f" {metadata_text}"


def _requirement_fragments(text: str) -> list[str]:
    if not text.strip():
        return []
    candidates: list[str] = []
    for fragment in re.split(r"[\n；;。]", text):
        cleaned = re.sub(r"^\s*[（(]?\d+(?:\.\d+)*[）).、]?\s*", "", fragment).strip()
        if cleaned:
            candidates.append(cleaned)
    return list(dict.fromkeys(candidates))


def _is_qualification_clause(value: str) -> bool:
    stripped = value.strip()
    if (
        re.fullmatch(r"[（(].+[）)]", stripped)
        or stripped.startswith("附录")
        or re.fullmatch(r".+(?:要求|条件)[：:]?", stripped)
        or "见招标公告" in stripped
    ):
        return False
    if any(
        marker in stripped
        for marker in ("证明材料", "情况表", "网页截图", "表格", "投标人须知")
    ):
        return False
    if "提供" in stripped and any(
        marker in stripped for marker in ("材料", "证书", "截图", "表")
    ):
        return False
    if "资质" in stripped or "建造师" in stripped:
        return True
    return any(
        marker in stripped
        for marker in (
            "须",
            "应",
            "具有",
            "具备",
            "不得",
            "要求",
            "条件",
            "数量",
            "不少于",
            "不低于",
            "至少",
            "以上",
            "以来",
            "无",
        )
    )


def _is_scored_review_clause(value: str) -> bool:
    if any(marker in value for marker in ("不予计分", "不得分", "不计分")):
        return False
    return any(
        marker in value
        for marker in (
            "分",
            "得分",
            "评分",
            "计分",
            "满分",
            "加分",
            "扣分",
            "评审因素",
        )
    )


def _requirement_profile(
    requirement: str,
    *,
    section: str,
) -> tuple[list[str], tuple[str, ...]]:
    requirement_types: list[str] = []
    allowed_types: list[str] = []
    if section == "detailed_review":
        rules = (
            ("performance", ("业绩",)),
            ("honor", ("奖项", "荣誉")),
        )
        evidence_types = DETAILED_REVIEW_EVIDENCE_TYPES
    else:
        rules = (
            ("qualification", ("资质",)),
            ("project_manager", ("项目经理", "项目负责人", "建造师")),
            ("performance", ("业绩", "类似项目")),
        )
        evidence_types = QUALIFICATION_EVIDENCE_TYPES
    for requirement_type, markers in rules:
        if any(marker in requirement for marker in markers):
            requirement_types.append(requirement_type)
            for evidence_type in evidence_types[requirement_type]:
                if evidence_type not in allowed_types:
                    allowed_types.append(evidence_type)
    return requirement_types, tuple(allowed_types)


def _normalize_evidence_type(value: Any) -> str:
    normalized = str(value or "").strip()
    return EVIDENCE_TYPE_ALIASES.get(normalized, normalized)


def _requirement_scopes(
    requirement: str,
    *,
    section: str,
) -> list[tuple[str, tuple[str, ...]]]:
    requirement_types, _ = _requirement_profile(requirement, section=section)
    evidence_types = (
        DETAILED_REVIEW_EVIDENCE_TYPES
        if section == "detailed_review"
        else QUALIFICATION_EVIDENCE_TYPES
    )
    return [
        (requirement_type, evidence_types[requirement_type])
        for requirement_type in requirement_types
    ]


def _evidence_type_labels(evidence_types: tuple[str, ...]) -> str:
    labels = [EVIDENCE_TYPE_LABELS.get(value, value) for value in evidence_types]
    return "、".join(labels) or "允许的资料类别"


def _model_matching_scopes(
    qualification_requirements: list[str],
    detailed_review_criteria: list[str],
    evidence: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    scopes: list[dict[str, Any]] = []
    for section, requirements in (
        ("qualification", qualification_requirements),
        ("detailed_review", detailed_review_criteria),
    ):
        for requirement in requirements:
            for requirement_type, allowed_types in _requirement_scopes(
                requirement,
                section=section,
            ):
                scopes.append(
                    {
                        "review_section": section,
                        "requirement": requirement,
                        "requirement_type": requirement_type,
                        "allowed_evidence_types": list(allowed_types),
                        "enterprise_evidence": _model_evidence_candidates(
                            requirement,
                            evidence,
                            allowed_types=allowed_types,
                        ),
                    }
                )
    return scopes


def _model_evidence_candidates(
    requirement: str,
    evidence: list[dict[str, Any]],
    *,
    allowed_types: tuple[str, ...],
    limit: int = 5,
) -> list[dict[str, Any]]:
    eligible = [
        item
        for item in evidence
        if _normalize_evidence_type(item.get("evidence_type")) in allowed_types
    ]
    ranked = sorted(
        eligible,
        key=lambda item: _text_overlap(requirement, _evidence_search_text(item)),
        reverse=True,
    )
    candidates: list[dict[str, Any]] = []
    for item in ranked[:limit]:
        metadata = dict(item.get("metadata") or {})
        metadata.pop("attachments", None)
        metadata.pop("auto_approval", None)
        candidate = {
            key: item.get(key)
            for key in (
                "name",
                "reference_no",
                "evidence_type",
                "status",
                "valid_until",
            )
            if item.get(key) not in {None, ""}
        }
        if metadata:
            candidate["metadata"] = metadata
        candidates.append(candidate)
    return candidates


def is_citable_evidence(item: EnterpriseEvidence) -> bool:
    return item.status == "valid"


def _citable_evidence_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    values = dict(metadata or {})
    attachments = []
    for attachment in values.get("attachments", []):
        if not isinstance(attachment, dict):
            continue
        attachments.append(
            {
                key: attachment.get(key)
                for key in (
                    "id",
                    "original_filename",
                    "relative_path",
                    "document_type",
                    "parse_status",
                    "reference_status",
                )
                if attachment.get(key) not in {None, ""}
            }
        )
    for private_field in (
        "storage_key",
        "original_filename",
        "relative_path",
        "content_type",
        "size",
        "sha256",
    ):
        values.pop(private_field, None)
    if "attachments" in values:
        values["attachments"] = attachments
    return values


def _run_model_analysis(
    db: Session,
    *,
    gateway: ModelGateway,
    task: AgentTask,
    opportunity: Opportunity,
    purpose: str,
    instruction: str,
    input_data: dict[str, Any],
    sent_fields: list[str],
    parser,
    local_output: dict[str, Any],
    data_classification: str,
    failures: list[str],
) -> dict[str, Any] | None:
    execution = None
    try:
        execution = gateway.execute(
            task=purpose,
            task_instruction=instruction,
            data_classification=data_classification,
            tender_text=json.dumps(input_data, ensure_ascii=False, default=str),
            sent_fields=sent_fields,
            local_fallback=lambda: json.dumps(local_output, ensure_ascii=False),
        )
        output = parser(execution.content)
    except (ModelGatewayError, ValueError) as raw_error:
        if isinstance(raw_error, ModelGatewayError):
            error = raw_error
        else:
            error = ModelGatewayError(
                ModelRoute(
                    route=execution.route if execution else "local",
                    provider=execution.provider if execution else "on-premise",
                    model=execution.model if execution else "local-rules-and-retrieval",
                    reason="invalid_structured_output",
                ),
                str(raw_error),
            )
        failures.append(purpose)
        record_model_call(
            db,
            purpose=purpose,
            opportunity_id=opportunity.id,
            document_version_id=None,
            task_id=task.id,
            input_data=input_data,
            output_data="",
            sent_fields=sent_fields,
            provider=error.route.provider,
            model=error.route.model,
            route=error.route.route,
            data_classification=data_classification,
            success=False,
            error=str(error),
        )
        return None
    record_model_call(
        db,
        purpose=purpose,
        opportunity_id=opportunity.id,
        document_version_id=None,
        task_id=task.id,
        input_data=input_data,
        output_data=output,
        sent_fields=execution.sent_fields,
        provider=execution.provider,
        model=execution.model,
        route=execution.route,
        data_classification=execution.data_classification,
        latency_ms=execution.latency_ms,
    )
    return output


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
    left_ngrams = _chinese_ngrams(left, size=3)
    right_ngrams = _chinese_ngrams(right, size=3)
    return (direct + reverse) * 10 + len(left_ngrams & right_ngrams)


def _chinese_ngrams(value: str, *, size: int) -> set[str]:
    sequences = re.findall(r"[\u4e00-\u9fff]+", value)
    return {
        sequence[index : index + size]
        for sequence in sequences
        for index in range(len(sequence) - size + 1)
    }


def _citation_quote(text: str, markers: list[str]) -> str:
    compact = re.sub(r"\s+", " ", text)
    position = next((compact.find(marker) for marker in markers if marker in compact), -1)
    if position < 0:
        return ""
    start = max(0, position - 60)
    return compact[start : start + 220]
