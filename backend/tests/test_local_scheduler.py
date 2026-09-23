from datetime import date, datetime, timezone
from importlib import import_module


def test_local_scheduler_only_starts_each_daily_job_once(tmp_path):
    database_module = import_module("app.database")
    models = import_module("app.models")
    scheduler = import_module("app.local_scheduler")
    database = database_module.Database(f"sqlite:///{tmp_path / 'scheduler.db'}")
    database.create_all()
    assert scheduler.DUE_DILIGENCE_TIME == datetime.strptime("09:10", "%H:%M").time()

    with database.session() as db:
        task = models.AgentTask(
            agent_type="source_scan",
            status="failed",
            completed_steps=[],
            next_step="source_recovery",
            payload={"mode": "daily_collect", "target_date": "2026-09-14"},
            result={},
            created_at=datetime(2026, 9, 15, 1, 5, tzinfo=timezone.utc),
        )
        db.add(task)
        db.commit()

        assert scheduler._task_started_today(
            db,
            agent_type="source_scan",
            target_date="2026-09-14",
            local_day=date(2026, 9, 15),
        )
        assert not scheduler._task_started_today(
            db,
            agent_type="scheduled_due_diligence",
            target_date="2026-09-14",
            local_day=date(2026, 9, 15),
        )
        assert not scheduler._task_started_today(
            db,
            agent_type="source_scan",
            target_date="2026-09-13",
            local_day=date(2026, 9, 15),
        )
