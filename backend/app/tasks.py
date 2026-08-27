from __future__ import annotations

import asyncio
import os
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from app.agents import ModelGateway, ModelRouter, fetch_public_html
from app.celery_app import celery_app
from app.database import Database
from app.models import AgentTask
from app.models import EnterpriseEvidence
from app.project_packages import (
    execute_project_package_analysis,
    execute_project_package_parse,
)
from app.scanning import execute_source_scan, resume_agent_task


@celery_app.task(
    bind=True,
    name="agents.scan_sources",
    max_retries=2,
)
def scan_sources(self, mode: str = "incremental", task_id: str | None = None) -> dict:
    if mode not in {"incremental", "full", "daily"}:
        raise ValueError("巡检模式必须是 incremental、full 或 daily")

    database = Database(os.getenv("DATABASE_URL", "sqlite:///./zhonghui.db"))
    database.create_all()
    with database.session() as db:
        task = db.get(AgentTask, task_id) if task_id else None
        if task is None:
            task = AgentTask(
                agent_type="source_scan",
                status="queued",
                completed_steps=[],
                next_step="fetch",
                payload={
                    "mode": mode,
                    "target_date": (
                        datetime.now(ZoneInfo("Asia/Shanghai")).date()
                        - timedelta(days=1)
                    ).isoformat(),
                },
                result={},
            )
            db.add(task)
            db.flush()
            db.commit()
        elif task.status == "failed":
            resume_agent_task(task)
            db.commit()

        if mode == "daily":
            from app.hefei import HefeiAdapter
            from app.storage import build_object_storage

            result = asyncio.run(
                execute_source_scan(
                    db,
                    task,
                    fetcher=fetch_public_html,
                    actor=None,
                    hefei_adapter=HefeiAdapter(),
                    storage=build_object_storage(),
                )
            )
        else:
            result = asyncio.run(
                execute_source_scan(db, task, fetcher=fetch_public_html, actor=None)
            )
        response = {
            "task_id": result.id,
            "status": result.status,
            "attempt": result.attempt,
            "result": result.result,
        }
        if result.status == "failed" and self.request.retries < self.max_retries:
            raise self.retry(
                args=(mode, result.id),
                countdown=min(60 * (2 ** self.request.retries), 300),
            )
        return response


@celery_app.task(
    bind=True,
    name="agents.parse_project_package",
    max_retries=2,
)
def parse_project_package(self, task_id: str) -> dict:
    database = Database(os.getenv("DATABASE_URL", "sqlite:///./zhonghui.db"))
    database.create_all()
    from app.storage import build_object_storage

    storage = build_object_storage()
    with database.session() as db:
        task = db.get(AgentTask, task_id)
        if task is None:
            raise ValueError("未找到项目资料包解析任务")
        evidence_id = (task.payload or {}).get("evidence_id")
        evidence = db.get(EnterpriseEvidence, evidence_id)
        if evidence is None:
            task.status = "failed"
            task.next_step = "human_takeover"
            task.error = "未找到对应项目资料包"
            db.commit()
            return {"task_id": task.id, "status": task.status, "error": task.error}
        try:
            result = execute_project_package_parse(
                db,
                task,
                evidence,
                content_loader=lambda attachment: storage.get(str(attachment["storage_key"])),
            )
            gateway = ModelGateway(
                router=ModelRouter(
                    external_endpoint=os.getenv("MODEL_GATEWAY_URL") or None,
                    external_model=os.getenv("MODEL_GATEWAY_MODEL") or None,
                ),
                api_key=os.getenv("MODEL_GATEWAY_API_KEY") or None,
                timeout_seconds=float(os.getenv("MODEL_GATEWAY_TIMEOUT_SECONDS", "120")),
            )
            execute_project_package_analysis(
                db,
                task,
                evidence,
                gateway=gateway,
                data_classification=os.getenv(
                    "MODEL_DATA_CLASSIFICATION", "restricted"
                ),
            )
        except Exception as exc:
            task.status = "failed"
            task.next_step = task.next_step or "parse"
            task.error = str(exc) or exc.__class__.__name__
            db.commit()
            if self.request.retries < self.max_retries:
                raise self.retry(args=(task_id,), countdown=min(60 * (2 ** self.request.retries), 300)) from exc
            return {"task_id": task.id, "status": task.status, "error": task.error}
        return {
            "task_id": result.id,
            "status": result.status,
            "completed_steps": result.completed_steps,
            "result": result.result,
        }
