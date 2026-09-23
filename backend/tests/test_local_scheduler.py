from datetime import datetime

from app.database import Database
from app.local_scheduler import SHANGHAI, _task_started_today
from app.models import AgentTask


def test_manual_collection_does_not_suppress_daily_source_schedule(tmp_path):
    database = Database(f"sqlite:///{tmp_path / 'scheduler.db'}")
    database.create_all()
    today = datetime.now(SHANGHAI).date()
    target = today.isoformat()
    with database.session() as db:
        db.add(AgentTask(
            agent_type="source_scan", status="completed", completed_steps=[],
            payload={"mode": "manual_source_collect", "target_date": target}, result={},
        ))
        db.commit()
        assert not _task_started_today(db, agent_type="source_scan", target_date=target, local_day=today, source_code="hefei")

        db.add(AgentTask(
            agent_type="source_scan", status="completed", completed_steps=[],
            payload={"mode": "daily_collect", "target_date": target, "source_codes": ["hefei"]}, result={},
        ))
        db.commit()
        assert _task_started_today(db, agent_type="source_scan", target_date=target, local_day=today, source_code="hefei")
        assert not _task_started_today(db, agent_type="source_scan", target_date=target, local_day=today, source_code="luan")
