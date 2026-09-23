from __future__ import annotations

from importlib import import_module

import pytest


def test_celery_beat_schedules_collection_at_nine_and_due_diligence_at_nine_ten():
    try:
        celery_app = import_module("app.celery_app").celery_app
    except ImportError as exc:
        pytest.fail(f"Celery application is not implemented: {exc}")

    schedule = celery_app.conf.beat_schedule

    assert set(schedule) == {
        "daily-public-source-previous-day-collection",
        "daily-opportunity-due-diligence",
    }
    job = schedule["daily-public-source-previous-day-collection"]
    assert job["task"] == "agents.scan_sources"
    assert job["args"] == ("daily_collect",)
    assert str(job["schedule"]) == "<crontab: 0 9 * * * (m/h/dM/MY/d)>"
    diligence = schedule["daily-opportunity-due-diligence"]
    assert diligence["task"] == "agents.run_due_diligence"
    assert str(diligence["schedule"]) == "<crontab: 10 9 * * * (m/h/dM/MY/d)>"


def test_project_package_parser_is_available_to_the_background_queue():
    tasks = import_module("app.tasks")

    assert tasks.parse_project_package.name == "agents.parse_project_package"
    assert tasks.index_enterprise_evidence.name == "agents.index_enterprise_evidence"
    assert tasks.run_due_diligence.name == "agents.run_due_diligence"
