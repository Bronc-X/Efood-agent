from __future__ import annotations

import asyncio
from datetime import datetime, time, timedelta, timezone
import os
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import ModelGateway, ModelRouter, fetch_public_html
from app.database import Database
from app.models import AgentTask, Source
from app.scanning import execute_scheduled_due_diligence, execute_source_scan
from app.storage import build_object_storage


SHANGHAI = ZoneInfo("Asia/Shanghai")
COLLECTION_TIME = time(9, 0)
DUE_DILIGENCE_TIME = time(9, 10)


def _task_started_today(
    db: Session,
    *,
    agent_type: str,
    target_date: str,
    local_day,
    source_code: str | None = None,
) -> bool:
    scheduled_mode = (
        "daily_collect" if agent_type == "source_scan" else "daily_due_diligence"
    )
    tasks = db.scalars(
        select(AgentTask)
        .where(AgentTask.agent_type == agent_type)
        .order_by(AgentTask.created_at.desc())
        .limit(100)
    ).all()
    for task in tasks:
        created_at = task.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        if created_at.astimezone(SHANGHAI).date() != local_day:
            continue
        payload = task.payload or {}
        if (
            str(payload.get("target_date") or "") == target_date
            and payload.get("mode") == scheduled_mode
            and (source_code is None or source_code in payload.get("source_codes", []))
        ):
            return True
    return False


def _model_gateway() -> ModelGateway:
    return ModelGateway(
        router=ModelRouter(
            external_endpoint=os.getenv("MODEL_GATEWAY_URL") or None,
            external_model=os.getenv("MODEL_GATEWAY_MODEL") or None,
        ),
        api_key=os.getenv("MODEL_GATEWAY_API_KEY") or None,
        timeout_seconds=float(os.getenv("MODEL_GATEWAY_TIMEOUT_SECONDS", "120")),
    )


async def _run_collection(database: Database, target_date: str, source_codes: list[str]) -> None:
    from app.anhui_group import AnhuiGroupAdapter
    from app.hefei import HefeiAdapter
    from app.regional_sources import REGIONAL_SOURCE_CONFIGS, RegionalPortalAdapter

    with database.session() as db:
        task = AgentTask(
            agent_type="source_scan",
            status="queued",
            completed_steps=[],
            next_step="collect:hefei",
            payload={"mode": "daily_collect", "target_date": target_date, "source_codes": source_codes},
            result={},
        )
        db.add(task)
        db.commit()
        await execute_source_scan(
            db,
            task,
            fetcher=fetch_public_html,
            hefei_adapter=HefeiAdapter(),
            anhui_group_adapter=AnhuiGroupAdapter(),
            regional_adapters={
                code: RegionalPortalAdapter(config)
                for code, config in REGIONAL_SOURCE_CONFIGS.items()
            },
            storage=build_object_storage(),
        )
        print(
            f"[local-scheduler] 09:00 collection finished: "
            f"target={target_date} sources={','.join(source_codes)} status={task.status}",
            flush=True,
        )


def _run_due_diligence(database: Database, target_date: str) -> None:
    with database.session() as db:
        task = AgentTask(
            agent_type="scheduled_due_diligence",
            status="queued",
            completed_steps=[],
            next_step="due_diligence",
            payload={"mode": "daily_due_diligence", "target_date": target_date},
            result={},
        )
        db.add(task)
        db.commit()
        execute_scheduled_due_diligence(
            db,
            task,
            storage=build_object_storage(),
            model_gateway=_model_gateway(),
            model_data_classification=os.getenv(
                "MODEL_DATA_CLASSIFICATION", "restricted"
            ),
        )
        print(
            f"[local-scheduler] 09:10 due diligence finished: "
            f"target={target_date} status={task.status}",
            flush=True,
        )


async def run_local_scheduler(*, poll_seconds: float | None = None) -> None:
    database = Database(os.getenv("DATABASE_URL", "sqlite:///./zhonghui.db"))
    database.create_all()
    interval = poll_seconds or float(
        os.getenv("LOCAL_SCHEDULER_POLL_SECONDS", "30")
    )
    interval = min(max(interval, 10), 300)
    print(
        "[local-scheduler] active: collection 09:00, due diligence 09:10 "
        "(Asia/Shanghai)",
        flush=True,
    )
    while True:
        now = datetime.now(SHANGHAI)
        target_date = (now.date() - timedelta(days=1)).isoformat()
        if now.time() >= COLLECTION_TIME:
            with database.session() as db:
                sources = db.scalars(select(Source).where(Source.enabled.is_(True))).all()
                daily_codes = [
                    source.code for source in sources
                    if source.crawl_interval_minutes >= 1440
                    and not _task_started_today(db, agent_type="source_scan", target_date=target_date, local_day=now.date(), source_code=source.code)
                ]
                interval_codes = []
                for source in sources:
                    if source.crawl_interval_minutes >= 1440:
                        continue
                    last_run = source.last_run_at
                    if last_run is not None and last_run.tzinfo is None:
                        last_run = last_run.replace(tzinfo=timezone.utc)
                    if last_run is None or now.astimezone(timezone.utc) - last_run.astimezone(timezone.utc) >= timedelta(minutes=source.crawl_interval_minutes):
                        interval_codes.append(source.code)
            for collection_date, codes in ((target_date, daily_codes), (now.date().isoformat(), interval_codes)):
                if not codes:
                    continue
                try:
                    await _run_collection(database, collection_date, codes)
                except Exception as exc:
                    print(
                        f"[local-scheduler] collection error; services stay online: {exc}",
                        flush=True,
                    )
        if now.time() >= DUE_DILIGENCE_TIME:
            with database.session() as db:
                diligence_started = _task_started_today(
                    db,
                    agent_type="scheduled_due_diligence",
                    target_date=target_date,
                    local_day=now.date(),
                )
            if not diligence_started:
                try:
                    await asyncio.to_thread(
                        _run_due_diligence, database, target_date
                    )
                except Exception as exc:
                    print(
                        f"[local-scheduler] due diligence error; services stay online: {exc}",
                        flush=True,
                    )
        await asyncio.sleep(interval)


def main() -> None:
    asyncio.run(run_local_scheduler())


if __name__ == "__main__":
    main()
