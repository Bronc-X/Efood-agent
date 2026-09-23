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
    execute_enterprise_evidence_ingestion,
    execute_project_package_analysis,
    execute_project_package_parse,
)
from app.scanning import (
    execute_scheduled_due_diligence,
    execute_source_scan,
    resume_agent_task,
)


@celery_app.task(
    bind=True,
    name="agents.scan_sources",
    max_retries=2,
)
def scan_sources(self, mode: str = "incremental", task_id: str | None = None) -> dict:
    if mode not in {"incremental", "full", "daily", "daily_collect"}:
        raise ValueError("巡检模式必须是 incremental、full、daily 或 daily_collect")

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

        if mode in {"daily", "daily_collect"}:
            from app.anhui_group import AnhuiGroupAdapter
            from app.hefei import HefeiAdapter
            from app.regional_sources import (
                REGIONAL_SOURCE_CONFIGS,
                RegionalPortalAdapter,
            )
            from app.storage import build_object_storage

            result = asyncio.run(
                execute_source_scan(
                    db,
                    task,
                    fetcher=fetch_public_html,
                    actor=None,
                    hefei_adapter=HefeiAdapter(),
                    anhui_group_adapter=AnhuiGroupAdapter(),
                    regional_adapters={
                        code: RegionalPortalAdapter(config)
                        for code, config in REGIONAL_SOURCE_CONFIGS.items()
                    },
                    storage=build_object_storage(),
                    model_gateway=ModelGateway(
                        router=ModelRouter(
                            external_endpoint=os.getenv("MODEL_GATEWAY_URL") or None,
                            external_model=os.getenv("MODEL_GATEWAY_MODEL") or None,
                        ),
                        api_key=os.getenv("MODEL_GATEWAY_API_KEY") or None,
                        timeout_seconds=float(os.getenv("MODEL_GATEWAY_TIMEOUT_SECONDS", "120")),
                    ),
                    model_data_classification=os.getenv(
                        "MODEL_DATA_CLASSIFICATION", "restricted"
                    ),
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
    name="agents.run_due_diligence",
    max_retries=2,
)
def run_due_diligence(self, task_id: str | None = None) -> dict:
    database = Database(os.getenv("DATABASE_URL", "sqlite:///./zhonghui.db"))
    database.create_all()
    from app.storage import build_object_storage

    with database.session() as db:
        task = db.get(AgentTask, task_id) if task_id else None
        if task is None:
            task = AgentTask(
                agent_type="scheduled_due_diligence",
                status="queued",
                completed_steps=[],
                next_step="due_diligence",
                payload={
                    "mode": "daily_due_diligence",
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
        result = execute_scheduled_due_diligence(
            db,
            task,
            storage=build_object_storage(),
            model_gateway=_model_gateway(),
            model_data_classification=os.getenv(
                "MODEL_DATA_CLASSIFICATION", "restricted"
            ),
        )
        response = {
            "task_id": result.id,
            "status": result.status,
            "attempt": result.attempt,
            "result": result.result,
        }
        if result.status == "failed" and self.request.retries < self.max_retries:
            raise self.retry(
                args=(result.id,),
                countdown=min(60 * (2 ** self.request.retries), 300),
            )
        return response


def _model_gateway() -> ModelGateway:
    return ModelGateway(
        router=ModelRouter(
            external_endpoint=os.getenv("MODEL_GATEWAY_URL") or None,
            external_model=os.getenv("MODEL_GATEWAY_MODEL") or None,
        ),
        api_key=os.getenv("MODEL_GATEWAY_API_KEY") or None,
        timeout_seconds=float(os.getenv("MODEL_GATEWAY_TIMEOUT_SECONDS", "120")),
    )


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


@celery_app.task(
    bind=True,
    name="agents.index_enterprise_evidence",
    max_retries=2,
)
def index_enterprise_evidence(self, task_id: str) -> dict:
    database = Database(os.getenv("DATABASE_URL", "sqlite:///./zhonghui.db"))
    database.create_all()
    from app.storage import build_object_storage

    storage = build_object_storage()
    with database.session() as db:
        task = db.get(AgentTask, task_id)
        if task is None:
            raise ValueError("未找到企业资料自动索引任务")
        evidence_id = (task.payload or {}).get("evidence_id")
        evidence = db.get(EnterpriseEvidence, evidence_id)
        if evidence is None:
            task.status = "failed"
            task.next_step = "index_recovery"
            task.error = "未找到对应企业资料"
            db.commit()
            return {"task_id": task.id, "status": task.status, "error": task.error}
        try:
            result = execute_enterprise_evidence_ingestion(
                db,
                task,
                evidence,
                content_loader=lambda attachment: storage.get(str(attachment["storage_key"])),
            )
        except Exception as exc:
            task.status = "failed"
            task.next_step = task.next_step or "index_recovery"
            task.error = str(exc) or exc.__class__.__name__
            metadata = dict(evidence.metadata_json or {})
            metadata["ingestion"] = {
                **dict(metadata.get("ingestion") or {}),
                "status": "failed",
                "task_id": task.id,
                "error": "自动索引失败，资料仍已通过并可按录入信息引用",
            }
            evidence.metadata_json = metadata
            db.commit()
            if self.request.retries < self.max_retries:
                raise self.retry(
                    args=(task_id,),
                    countdown=min(60 * (2 ** self.request.retries), 300),
                ) from exc
            return {"task_id": task.id, "status": task.status, "error": task.error}
        return {
            "task_id": result.id,
            "status": result.status,
            "completed_steps": result.completed_steps,
            "result": result.result,
        }
