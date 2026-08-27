from __future__ import annotations

from importlib import import_module

import pytest


def test_celery_beat_only_schedules_previous_day_hefei_collection_at_nine():
    try:
        celery_app = import_module("app.celery_app").celery_app
    except ImportError as exc:
        pytest.fail(f"Celery application is not implemented: {exc}")

    schedule = celery_app.conf.beat_schedule

    assert set(schedule) == {"daily-hefei-previous-day-collection"}
    job = schedule["daily-hefei-previous-day-collection"]
    assert job["task"] == "agents.scan_sources"
    assert job["args"] == ("daily",)
    assert str(job["schedule"]) == "<crontab: 0 9 * * * (m/h/dM/MY/d)>"


def test_project_package_parser_is_available_to_the_background_queue():
    tasks = import_module("app.tasks")

    assert tasks.parse_project_package.name == "agents.parse_project_package"
