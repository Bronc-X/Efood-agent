from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import extract_notice_candidates, validate_public_source_url
from app.models import AgentTask, Opportunity, Source, User
from app.services import audit


REGION_KEYWORDS = [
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
]
BUSINESS_KEYWORDS = [
    "景观绿化",
    "道路绿化",
    "公园景观",
    "小区景观",
    "景观附属",
    "绿化工程",
]
MINIMUM_AMOUNT = 10_000_000

SourceFetcher = Callable[[str], Awaitable[str]]


async def execute_source_scan(
    db: Session,
    task: AgentTask,
    *,
    fetcher: SourceFetcher,
    actor: User | None = None,
    hefei_adapter=None,
    storage=None,
) -> AgentTask:
    if (task.payload or {}).get("mode") == "daily":
        return await execute_hefei_daily_scan(
            db,
            task,
            adapter=hefei_adapter,
            storage=storage,
            actor=actor,
        )
    sources = db.scalars(
        select(Source).where(Source.enabled.is_(True)).order_by(Source.code)
    ).all()
    known_urls = _known_candidate_urls(db, excluding_task_id=task.id)
    candidates: list[dict] = []
    new_count = 0
    updated_count = 0
    active_source: Source | None = None

    task.status = "running"
    task.error = None
    task.next_step = "fetch"
    db.commit()

    try:
        for source in sources:
            active_source = source
            task.next_step = f"fetch:{source.code}"
            validate_public_source_url(source.base_url)
            html = await fetcher(source.base_url)
            _complete_checkpoint(task, "fetch")

            task.next_step = f"parse:{source.code}"
            found = extract_notice_candidates(
                html=html,
                base_url=source.base_url,
                region_keywords=REGION_KEYWORDS,
                business_keywords=BUSINESS_KEYWORDS,
                minimum_amount=MINIMUM_AMOUNT,
            )
            _complete_checkpoint(task, "parse")

            source_new = 0
            for item in found:
                state = "updated" if item.url in known_urls else "new"
                if state == "new":
                    new_count += 1
                    source_new += 1
                    known_urls.add(item.url)
                else:
                    updated_count += 1
                candidates.append(
                    {
                        "source_code": source.code,
                        "external_id": _candidate_id(source.code, item.url),
                        "title": item.title,
                        "amount": item.amount,
                        "url": item.url,
                        "state": state,
                    }
                )
            source.notice_count += source_new
            source.health = "healthy"
            source.last_run_at = datetime.now(timezone.utc)
            db.commit()

        _complete_checkpoint(task, "deduplicate")
        _complete_checkpoint(task, "classify")
        task.status = "waiting_human"
        task.next_step = "collector_confirmation"
        task.result = {
            "new": new_count,
            "updated": updated_count,
            "candidates": candidates,
            "message": "公开来源巡检完成，候选公告等待内勤确认",
        }
        audit(
            db,
            "agent.source_scan_completed",
            actor=actor,
            entity_type="agent_task",
            entity_id=task.id,
            detail={"new": new_count, "updated": updated_count},
        )
    except Exception as exc:
        if active_source is not None:
            active_source.health = "attention"
            active_source.last_run_at = datetime.now(timezone.utc)
        task.status = "failed"
        task.error = str(exc) or exc.__class__.__name__
        task.result = {
            "new": new_count,
            "updated": updated_count,
            "candidates": candidates,
            "message": "巡检失败，已转入人工待办",
        }
        audit(
            db,
            "agent.source_scan_failed",
            actor=actor,
            entity_type="agent_task",
            entity_id=task.id,
            detail={"step": task.next_step, "error": task.error},
        )
    db.commit()
    return task


async def execute_hefei_daily_scan(
    db: Session,
    task: AgentTask,
    *,
    adapter=None,
    storage=None,
    actor: User | None = None,
) -> AgentTask:
    from datetime import date

    from app.due_diligence import execute_opportunity_due_diligence
    from app.hefei import HefeiAdapter, collect_hefei_notices
    from app.models import AgentTask
    from app.storage import build_object_storage

    raw_target = str((task.payload or {}).get("target_date") or "")
    try:
        target_date = date.fromisoformat(raw_target)
    except ValueError as exc:
        task.status = "failed"
        task.next_step = "target_date"
        task.error = "目标日期无效"
        db.commit()
        return task
    collector = adapter or HefeiAdapter()
    object_storage = storage or build_object_storage()
    task.status = "running"
    task.error = None
    task.next_step = "collect_list"
    db.commit()
    try:
        summary = await collect_hefei_notices(
            db,
            adapter=collector,
            storage=object_storage,
            target_date=target_date,
        )
        _complete_checkpoint(task, "collect_list")
        _complete_checkpoint(task, "archive_details")
        _complete_checkpoint(task, "download_tender_pdfs")
        task.next_step = "due_diligence"
        analysis_failed = 0
        child_task_ids: list[str] = []
        for opportunity_id in summary.analysis_opportunity_ids:
            opportunity = db.get(Opportunity, opportunity_id)
            if opportunity is None:
                continue
            child = AgentTask(
                agent_type="opportunity_due_diligence",
                status="queued",
                completed_steps=[],
                next_step="parse_pdf",
                payload={
                    "parent_task_id": task.id,
                    "opportunity_id": opportunity.id,
                    "notice_version": opportunity.notice_version,
                },
                result={},
            )
            db.add(child)
            db.flush()
            child_task_ids.append(child.id)
            try:
                execute_opportunity_due_diligence(
                    db,
                    child,
                    opportunity,
                    storage=object_storage,
                )
            except Exception as exc:
                child.status = "failed"
                child.next_step = child.next_step or "due_diligence"
                child.error = str(exc) or exc.__class__.__name__
                opportunity.due_diligence_status = "failed"
                analysis_failed += 1
                db.commit()
        _complete_checkpoint(task, "due_diligence")
        task.status = "waiting_human"
        task.next_step = "collector_review"
        task.result = {
            **summary.as_dict(),
            "analysis_failed": analysis_failed,
            "child_task_ids": child_task_ids,
            "message": "合肥公告采集与尽调完成，等待内勤审阅",
        }
        audit(
            db,
            "agent.hefei_daily_scan_completed",
            actor=actor,
            entity_type="agent_task",
            entity_id=task.id,
            detail={
                "target_date": target_date.isoformat(),
                "total": summary.total,
                "new": summary.new,
                "updated": summary.updated,
                "analysis_failed": analysis_failed,
            },
        )
    except Exception as exc:
        task.status = "failed"
        task.error = str(exc) or exc.__class__.__name__
        task.result = {
            "target_date": target_date.isoformat(),
            "message": "合肥公告批次失败，已转人工恢复",
        }
        audit(
            db,
            "agent.hefei_daily_scan_failed",
            actor=actor,
            entity_type="agent_task",
            entity_id=task.id,
            detail={"target_date": target_date.isoformat(), "error": task.error},
        )
    db.commit()
    return task


def resume_agent_task(task: AgentTask) -> None:
    if task.status != "failed" or not task.next_step:
        raise ValueError("只有失败且存在检查点的任务可以恢复")
    task.status = "running"
    task.error = None
    task.attempt += 1


def _complete_checkpoint(task: AgentTask, step: str) -> None:
    completed = list(task.completed_steps or [])
    if step not in completed:
        completed.append(step)
    task.completed_steps = completed


def _candidate_id(source_code: str, url: str) -> str:
    digest = sha256(url.encode("utf-8")).hexdigest()[:16]
    return f"{source_code}-{digest}"


def _known_candidate_urls(db: Session, *, excluding_task_id: str) -> set[str]:
    known = set(db.scalars(select(Opportunity.source_url)).all())
    prior_tasks = db.scalars(
        select(AgentTask).where(AgentTask.id != excluding_task_id)
    ).all()
    for prior in prior_tasks:
        for candidate in (prior.result or {}).get("candidates", []):
            url = candidate.get("url")
            if url:
                known.add(str(url))
    return known
