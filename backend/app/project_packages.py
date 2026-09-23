from __future__ import annotations

import hashlib
import json
from collections.abc import Callable, Sequence
from datetime import datetime, timezone
from io import BytesIO
from pathlib import PurePosixPath
from typing import Any

from docx import Document
from sqlalchemy.orm import Session

from app.models import AgentTask, EnterpriseEvidence
from app.agents import (
    ModelGateway,
    ModelGatewayError,
    ModelRoute,
    parse_project_package_analysis,
)
from app.services import record_model_call


MAX_CONTEXT_CHARACTERS = 30_000
MAX_FILE_EXCERPT_CHARACTERS = 4_000


def build_folder_manifest_hash(attachments: Sequence[dict[str, Any]]) -> str:
    manifest = [
        {
            "relative_path": str(item.get("relative_path") or item.get("original_filename") or ""),
            "size": int(item.get("size") or 0),
            "sha256": str(item.get("sha256") or ""),
        }
        for item in attachments
    ]
    manifest.sort(key=lambda item: item["relative_path"])
    encoded = json.dumps(
        manifest,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def read_project_folder(
    attachments: Sequence[dict[str, Any]],
    *,
    content_loader: Callable[[dict[str, Any]], bytes],
) -> dict[str, Any]:
    folder_name = _folder_name(attachments)
    files: list[dict[str, Any]] = []
    context_sections: list[str] = []
    document_types: list[str] = []

    for attachment in attachments:
        relative_path = str(
            attachment.get("relative_path")
            or attachment.get("original_filename")
            or "未命名文件"
        )
        document_type = _document_type(relative_path)
        if document_type not in document_types:
            document_types.append(document_type)
        parsed = _read_attachment(attachment, relative_path, content_loader)
        file_result = {
            "id": str(attachment.get("id") or ""),
            "original_filename": str(attachment.get("original_filename") or PurePosixPath(relative_path).name),
            "relative_path": relative_path,
            "document_type": document_type,
            "status": parsed["status"],
            "text_length": len(parsed["text"]),
            "text_excerpt": parsed["text"][:MAX_FILE_EXCERPT_CHARACTERS],
            "error": parsed["error"],
        }
        files.append(file_result)
        if parsed["text"]:
            context_sections.append(f"[{relative_path}]\n{parsed['text']}")

    searchable_file_count = sum(item["status"] == "indexed" for item in files)
    manual_review_file_count = len(files) - searchable_file_count
    context = "\n\n".join(context_sections)
    return {
        "folder_name": folder_name,
        "file_count": len(files),
        "searchable_file_count": searchable_file_count,
        "indexed_file_count": searchable_file_count,
        "manual_review_file_count": manual_review_file_count,
        "failed_file_count": sum(item["status"] == "failed" for item in files),
        "document_types": document_types,
        "manifest_hash": build_folder_manifest_hash(attachments),
        "context_excerpt": context[:MAX_CONTEXT_CHARACTERS],
        "files": files,
    }


def execute_project_package_parse(
    db: Session,
    task: AgentTask,
    evidence: EnterpriseEvidence,
    *,
    content_loader: Callable[[dict[str, Any]], bytes],
) -> AgentTask:
    attachments = _attachments(evidence.metadata_json)
    task.status = "running"
    task.next_step = "inventory"
    task.error = None
    _complete_checkpoint(task, "inventory")

    task.next_step = "parse"
    result = read_project_folder(attachments, content_loader=content_loader)
    _complete_checkpoint(task, "parse")

    task.next_step = "assemble_context"
    task.result = result
    _complete_checkpoint(task, "assemble_context")
    task.status = "running"
    task.next_step = "analysis"

    parse_results = {item["id"]: item for item in result["files"]}
    enriched_attachments = _enrich_attachments(attachments, parse_results)

    metadata = dict(evidence.metadata_json or {})
    metadata["attachments"] = enriched_attachments
    metadata["ingestion"] = {
        "folder_name": result["folder_name"],
        "file_count": result["file_count"],
        "indexed_file_count": result["indexed_file_count"],
        "manual_review_file_count": result["manual_review_file_count"],
        "failed_file_count": result["failed_file_count"],
        "manifest_hash": result["manifest_hash"],
        "status": "processing",
        "task_id": task.id,
    }
    evidence.metadata_json = metadata
    db.commit()
    return task


def execute_project_package_analysis(
    db: Session,
    task: AgentTask,
    evidence: EnterpriseEvidence,
    *,
    gateway: ModelGateway,
    data_classification: str,
) -> dict | None:
    input_data = {
        "folder_name": task.result.get("folder_name"),
        "document_types": task.result.get("document_types", []),
        "project_metadata": (evidence.metadata_json or {}).get("project", {}),
        "document_context": task.result.get("context_excerpt", ""),
    }
    sent_fields = list(input_data)
    try:
        execution = gateway.execute(
            task="project_package_analysis",
            task_instruction=(
                "总结项目业绩资料包，提取可核验的项目事实、缺失材料和文件引用；"
                "只返回 JSON 对象，字段为 summary、project_facts、missing_items、citations"
            ),
            data_classification=data_classification,
            tender_text=json.dumps(input_data, ensure_ascii=False, default=str),
            sent_fields=sent_fields,
            local_fallback=lambda: json.dumps(
                {
                    "summary": "项目资料包已完成本地索引。",
                    "project_facts": [],
                    "missing_items": [],
                    "citations": [],
                },
                ensure_ascii=False,
            ),
        )
        analysis = parse_project_package_analysis(execution.content)
    except (ModelGatewayError, ValueError) as raw_error:
        if isinstance(raw_error, ModelGatewayError):
            error = raw_error
        else:
            error = ModelGatewayError(
                ModelRoute(
                    route=execution.route,
                    provider=execution.provider,
                    model=execution.model,
                    reason="invalid_structured_output",
                ),
                str(raw_error),
            )
        failure = AgentTask(
            agent_type="model_project_package_analysis",
            status="failed",
            completed_steps=[],
            next_step="human_takeover",
            error=str(error),
            payload={"evidence_id": evidence.id, "purpose": "project_package_analysis"},
            result={"message": "资料包模型分析失败，已转入人工待办"},
        )
        db.add(failure)
        db.flush()
        record_model_call(
            db,
            purpose="project_package_analysis",
            opportunity_id=None,
            document_version_id=None,
            task_id=failure.id,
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
        metadata = dict(evidence.metadata_json or {})
        metadata["ai_analysis"] = {
            "status": "failed",
            "summary": "模型分析失败，等待人工处理",
            "project_facts": [],
            "missing_items": [],
            "citations": [],
        }
        _finalize_project_package_processing(task, evidence, metadata)
        evidence.metadata_json = metadata
        db.commit()
        return None

    record_model_call(
        db,
        purpose="project_package_analysis",
        opportunity_id=None,
        document_version_id=None,
        task_id=task.id,
        input_data=input_data,
        output_data=analysis,
        sent_fields=execution.sent_fields,
        provider=execution.provider,
        model=execution.model,
        route=execution.route,
        data_classification=execution.data_classification,
        latency_ms=execution.latency_ms,
    )
    task.result = {**task.result, "ai_analysis": analysis}
    metadata = dict(evidence.metadata_json or {})
    metadata["ai_analysis"] = {"status": "completed", **analysis}
    _finalize_project_package_processing(task, evidence, metadata)
    evidence.metadata_json = metadata
    db.commit()
    return analysis


def execute_enterprise_evidence_ingestion(
    db: Session,
    task: AgentTask,
    evidence: EnterpriseEvidence,
    *,
    content_loader: Callable[[dict[str, Any]], bytes],
) -> AgentTask:
    """Index an already accepted enterprise upload without adding an approval gate."""

    attachments = _attachments(evidence.metadata_json)
    task.status = "running"
    task.next_step = "inventory"
    task.error = None
    _complete_checkpoint(task, "inventory")

    task.next_step = "parse"
    result = read_project_folder(attachments, content_loader=content_loader)
    _complete_checkpoint(task, "parse")

    parse_results = {item["id"]: item for item in result["files"]}
    metadata = dict(evidence.metadata_json or {})
    metadata["attachments"] = _enrich_attachments(attachments, parse_results)
    metadata["ingestion"] = {
        "status": "ready" if not result["manual_review_file_count"] else "ready_with_warnings",
        "file_count": result["file_count"],
        "indexed_file_count": result["indexed_file_count"],
        "unreadable_file_count": result["manual_review_file_count"],
        "failed_file_count": result["failed_file_count"],
        "task_id": task.id,
    }
    evidence.metadata_json = metadata
    task.result = result
    task.status = "completed"
    task.next_step = None
    _complete_checkpoint(task, "index")
    db.commit()
    return task


def _finalize_project_package_processing(
    task: AgentTask,
    evidence: EnterpriseEvidence,
    metadata: dict[str, Any],
) -> None:
    result = dict(task.result or {})
    metadata["ingestion"] = {
        **dict(metadata.get("ingestion") or {}),
        "status": "ready" if not result.get("manual_review_file_count") else "ready_with_warnings",
        "processed_at": datetime.now(timezone.utc).isoformat(),
    }
    task.status = "completed"
    task.next_step = None
    _complete_checkpoint(task, "analysis")


def _enrich_attachments(
    attachments: Sequence[dict[str, Any]],
    parse_results: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    enriched: list[dict[str, Any]] = []
    for attachment in attachments:
        parsed = parse_results.get(str(attachment.get("id")), {})
        parse_status = parsed.get("status", "failed")
        enriched.append(
            {
                **attachment,
                "parse_status": parse_status,
                "parse_error": parsed.get("error"),
                "document_type": parsed.get("document_type", "其他资料"),
                "text_length": int(parsed.get("text_length") or 0),
                "reference_status": "indexed" if parse_status == "indexed" else "uploaded",
            }
        )
    return enriched


def _read_attachment(
    attachment: dict[str, Any],
    relative_path: str,
    content_loader: Callable[[dict[str, Any]], bytes],
) -> dict[str, str]:
    extension = PurePosixPath(relative_path).suffix.lower()
    if extension in {".jpg", ".jpeg", ".png"}:
        return {
            "status": "needs_ocr",
            "text": "",
            "error": "图片已归档，需完成 OCR 后才能进入全文检索",
        }
    if extension in {".doc", ".xls"}:
        return {
            "status": "needs_conversion",
            "text": "",
            "error": "旧版 Office 文件需转换为 DOCX 或 XLSX 后读取",
        }

    try:
        content = content_loader(attachment)
        if extension == ".docx":
            text = _read_docx(content)
        elif extension == ".pdf":
            text = _read_pdf(content)
        elif extension == ".xlsx":
            text = _read_xlsx(content)
        else:
            return {
                "status": "needs_conversion",
                "text": "",
                "error": f"暂不支持直接读取 {extension or '无扩展名'} 文件",
            }
    except ModuleNotFoundError as exc:
        return {
            "status": "needs_conversion",
            "text": "",
            "error": f"当前环境缺少 {exc.name or '文档'} 解析组件",
        }
    except Exception as exc:
        return {
            "status": "failed",
            "text": "",
            "error": f"解析失败：{str(exc) or exc.__class__.__name__}",
        }

    normalized = _normalize_text(text)
    if not normalized:
        return {
            "status": "needs_ocr" if extension == ".pdf" else "needs_review",
            "text": "",
            "error": "未提取到可检索正文，需人工检查文件内容",
        }
    return {"status": "indexed", "text": normalized, "error": ""}


def _read_docx(content: bytes) -> str:
    document = Document(BytesIO(content))
    values = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            values.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(values)


def _read_pdf(content: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(content))
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def _read_xlsx(content: bytes) -> str:
    from openpyxl import load_workbook

    workbook = load_workbook(BytesIO(content), read_only=True, data_only=True)
    values: list[str] = []
    try:
        for sheet in workbook.worksheets:
            values.append(f"工作表：{sheet.title}")
            for row_number, row in enumerate(sheet.iter_rows(values_only=True), start=1):
                if row_number > 500:
                    break
                cells = [str(value).strip() for value in row if value not in {None, ""}]
                if cells:
                    values.append(" | ".join(cells))
                if sum(len(value) for value in values) >= MAX_CONTEXT_CHARACTERS:
                    break
    finally:
        workbook.close()
    return "\n".join(values)


def _folder_name(attachments: Sequence[dict[str, Any]]) -> str:
    if not attachments:
        return "未命名文件夹"
    relative_path = str(
        attachments[0].get("relative_path")
        or attachments[0].get("original_filename")
        or "未命名文件夹"
    )
    parts = PurePosixPath(relative_path).parts
    return parts[0] if len(parts) > 1 else "未命名文件夹"


def _document_type(relative_path: str) -> str:
    path = relative_path.lower()
    extension = PurePosixPath(path).suffix
    rules = [
        (("施工组织", "施工方案", "技术方案"), "施工组织"),
        (("招标", "招标公告"), "招标文件"),
        (("合同",), "施工合同"),
        (("验收", "竣工"), "验收资料"),
        (("工程量", "清单", "报价"), "工程量清单"),
        (("证书", "资质"), "证照资质"),
    ]
    for keywords, label in rules:
        if any(keyword in path for keyword in keywords):
            return label
    if extension in {".jpg", ".jpeg", ".png"}:
        return "现场图片"
    return "其他资料"


def _normalize_text(value: str) -> str:
    return "\n".join(line.strip() for line in value.splitlines() if line.strip())


def _attachments(metadata: dict[str, Any] | None) -> list[dict[str, Any]]:
    raw = (metadata or {}).get("attachments")
    if not isinstance(raw, list):
        return []
    return [dict(item) for item in raw if isinstance(item, dict) and item.get("storage_key")]


def _complete_checkpoint(task: AgentTask, step: str) -> None:
    completed = list(task.completed_steps or [])
    if step not in completed:
        completed.append(step)
    task.completed_steps = completed
