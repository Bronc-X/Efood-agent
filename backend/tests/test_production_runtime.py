from __future__ import annotations

from importlib import import_module

from fastapi.testclient import TestClient


def test_non_demo_startup_bootstraps_only_real_runtime_records(tmp_path, monkeypatch):
    monkeypatch.setenv("INITIAL_ADMIN_PASSWORD", "production-test-password")
    create_app = import_module("app.main").create_app
    app = create_app(
        database_url=f"sqlite:///{tmp_path / 'production.db'}",
    )

    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "production-test-password"},
        )
        assert login.status_code == 200
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        assert client.get("/api/opportunities", headers=headers).json() == []
        assert client.get("/api/enterprise/evidence", headers=headers).json() == []
        assert client.get("/api/sources", headers=headers).json() == [
            {
                "code": "hefei",
                "name": "合肥市公共资源交易中心",
                "base_url": "https://ggzy.hefei.gov.cn/",
                "enabled": True,
                "health": "healthy",
                "last_run_at": None,
                "notice_count": 0,
                "crawl_interval_minutes": 60,
            }
        ]
