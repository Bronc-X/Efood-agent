from __future__ import annotations

import os

from celery import Celery
from celery.schedules import crontab


celery_app = Celery(
    "zhonghui_bid_agent",
    broker=os.getenv("CELERY_BROKER_URL", "redis://redis:6379/0"),
    backend=os.getenv("CELERY_RESULT_BACKEND", "redis://redis:6379/1"),
    include=["app.tasks"],
)
celery_app.conf.update(
    timezone="Asia/Shanghai",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "daily-public-source-previous-day-collection": {
            "task": "agents.scan_sources",
            "schedule": crontab(hour=9, minute=0),
            "args": ("daily_collect",),
        },
        "daily-opportunity-due-diligence": {
            "task": "agents.run_due_diligence",
            "schedule": crontab(hour=9, minute=10),
        },
    },
)
