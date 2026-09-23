from __future__ import annotations

from importlib import import_module

import pytest


def test_celery_beat_schedules_hourly_incremental_and_daily_full_scan():
    try:
        celery_app = import_module("app.celery_app").celery_app
    except ImportError as exc:
        pytest.fail(f"Celery application is not implemented: {exc}")

    schedule = celery_app.conf.beat_schedule

    assert set(schedule) == {
        "hourly-incremental-source-scan",
        "daily-hefei-full-check",
    }
    hourly = schedule["hourly-incremental-source-scan"]
    daily = schedule["daily-hefei-full-check"]
    assert hourly["task"] == "agents.scan_sources"
    assert hourly["args"] == ("incremental",)
    assert str(hourly["schedule"]) == "<crontab: 0 * * * * (m/h/dM/MY/d)>"
    assert daily["task"] == "agents.scan_sources"
    assert daily["args"] == ("daily",)
    assert str(daily["schedule"]) == "<crontab: 30 2 * * * (m/h/dM/MY/d)>"


def test_project_package_parser_is_available_to_the_background_queue():
    tasks = import_module("app.tasks")

    assert tasks.parse_project_package.name == "agents.parse_project_package"
