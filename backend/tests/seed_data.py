from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import EnterpriseEvidence, Opportunity, Source, User


TEST_PASSWORD = "Zhonghui@2026"


def seed_test_database(db: Session, *, password: str = TEST_PASSWORD) -> None:
    password_hash = hash_password(password)
    db.add_all(
        [
            User(username="neiqin", full_name="测试内勤", role="collector", password_hash=password_hash),
            User(username="fuzeren", full_name="测试负责人", role="manager", password_hash=password_hash),
            User(username="bianzhi", full_name="测试编制", role="writer", password_hash=password_hash),
            User(username="admin", full_name="测试管理员", role="admin", password_hash=password_hash),
            Source(code="anhui", name="测试安徽来源", base_url="https://ggzy.ah.gov.cn/", notice_count=18),
            Source(code="hefei", name="测试合肥来源", base_url="https://ggzy.hefei.gov.cn/", notice_count=12),
            Source(code="wuhu", name="测试芜湖来源", base_url="https://whsggzy.wuhu.gov.cn/", notice_count=8, health="attention"),
        ]
    )
    now = datetime.now(timezone.utc)
    complete_financial = {
        "status": "complete",
        "recommendation": "recommend",
        "contribution_profit": 6_580_000,
        "project_margin": 0.23,
        "minimum_margin": 0.18,
        "scenarios": {
            "low": {"probability": 0.12, "expected_net_value": 609_600, "bid_roi": 3.39},
            "base": {"probability": 0.22, "expected_net_value": 1_267_600, "bid_roi": 7.04},
            "high": {"probability": 0.32, "expected_net_value": 1_925_600, "bid_roi": 10.70},
        },
        "missing_fields": [],
    }
    db.add_all(
        [
            Opportunity(
                source_code="hefei",
                external_id="TEST-HF-001",
                title="测试道路绿化提升工程",
                region="合肥市",
                amount=28_600_000,
                deadline=now + timedelta(days=29),
                source_url="https://ggzy.hefei.gov.cn/",
                status="discovered",
                qualification_overall="met",
                qualification_items=[
                    {"name": "市政公用工程施工总承包", "verdict": "met", "reason": "测试证据匹配", "evidence": "测试资质证书"},
                    {"name": "项目负责人资格", "verdict": "met", "reason": "测试证据匹配", "evidence": "测试人员证书"},
                    {"name": "类似项目业绩", "verdict": "met", "reason": "测试证据匹配", "evidence": "测试业绩材料"},
                ],
                financial_assessment=complete_financial,
            ),
            Opportunity(
                source_code="wuhu",
                external_id="TEST-WH-002",
                title="测试公园生态修复项目",
                region="芜湖市",
                amount=16_800_000,
                deadline=now + timedelta(days=18),
                source_url="https://whsggzy.wuhu.gov.cn/",
                status="needs_data",
                qualification_overall="insufficient_data",
                qualification_items=[
                    {"name": "项目负责人业绩", "verdict": "insufficient_data", "reason": "缺少测试证据", "evidence": None},
                ],
                financial_assessment={"status": "insufficient_data", "recommendation": "needs_data", "missing_fields": ["direct_cost", "base_probability"]},
            ),
            Opportunity(
                source_code="anhui",
                external_id="TEST-AH-003",
                title="测试小区景观附属工程",
                region="滁州市",
                amount=12_350_000,
                deadline=now + timedelta(days=12),
                source_url="https://ggzy.ah.gov.cn/",
                status="ready_for_decision",
                qualification_overall="met",
                qualification_items=[
                    {"name": "企业营业执照", "verdict": "met", "reason": "测试主体一致", "evidence": "测试营业执照"},
                ],
                financial_assessment={**complete_financial, "contribution_profit": 2_590_000, "project_margin": 0.21},
            ),
            EnterpriseEvidence(evidence_type="company", name="测试营业执照", status="pending", source_file="待上传"),
            EnterpriseEvidence(evidence_type="qualification", name="市政公用工程施工总承包", reference_no="TEST-QUAL", status="valid", source_file="资质证书.pdf"),
            EnterpriseEvidence(evidence_type="personnel", name="测试项目负责人证书", reference_no="TEST-PERSON", status="valid", source_file="测试人员证书.pdf"),
            EnterpriseEvidence(evidence_type="performance", name="测试道路绿化项目业绩", reference_no="TEST-PERF", status="needs_review", source_file="测试业绩材料.pdf"),
        ]
    )
    db.commit()
