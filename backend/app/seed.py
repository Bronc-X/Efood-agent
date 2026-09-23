from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import EnterpriseEvidence, Opportunity, Source, User


DEFAULT_INITIAL_PASSWORD = "Zhonghui@2026"


def seed_database(db: Session) -> None:
    if db.scalar(select(func.count(User.id))) == 0:
        initial_password = os.getenv("INITIAL_ADMIN_PASSWORD", DEFAULT_INITIAL_PASSWORD)
        db.add_all(
            [
                User(username="neiqin", full_name="周敏", role="collector", password_hash=hash_password(initial_password)),
                User(username="fuzeren", full_name="王建国", role="manager", password_hash=hash_password(initial_password)),
                User(username="bianzhi", full_name="陈立", role="writer", password_hash=hash_password(initial_password)),
                User(username="admin", full_name="系统管理员", role="admin", password_hash=hash_password(initial_password)),
            ]
        )
    default_sources = [
        {
            "code": "anhui",
            "name": "安徽省公共资源交易平台（演示）",
            "base_url": "https://ggzy.ah.gov.cn/",
            "notice_count": 18,
            "enabled": False,
            "crawl_interval_minutes": 60,
        },
        {
            "code": "hefei",
            "name": "合肥市公共资源交易中心",
            "base_url": "https://ggzy.hefei.gov.cn/jyxx/002001/engineer2.html",
            "notice_count": 12,
            "enabled": True,
            "crawl_interval_minutes": 24 * 60,
        },
        {
            "code": "wuhu",
            "name": "芜湖市公共资源交易中心（演示）",
            "base_url": "https://whsggzy.wuhu.gov.cn/",
            "notice_count": 8,
            "enabled": False,
            "crawl_interval_minutes": 60,
        },
        {
            "code": "ahggzyjt",
            "name": "安徽公共资源交易集团",
            "base_url": "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/",
            "notice_count": 0,
            "enabled": True,
            "crawl_interval_minutes": 24 * 60,
        },
        {
            "code": "maanshan",
            "name": "马鞍山市公共资源交易中心",
            "base_url": "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html",
            "notice_count": 0,
            "enabled": True,
            "crawl_interval_minutes": 24 * 60,
        },
        {
            "code": "luan",
            "name": "六安市公共资源交易中心",
            "base_url": "http://ggzy.luan.gov.cn/jyxx/001001/jysearch.html",
            "notice_count": 0,
            "enabled": True,
            "crawl_interval_minutes": 24 * 60,
        },
        {
            "code": "chuzhou",
            "name": "滁州市公共资源交易中心",
            "base_url": (
                "https://ggzy.chuzhou.gov.cn/jiaoyixinxi/005001/005001003/"
                "bussinessiBulid.html?cnum=005001003"
            ),
            "notice_count": 0,
            "enabled": True,
            "crawl_interval_minutes": 24 * 60,
        },
    ]
    for values in default_sources:
        source = db.get(Source, values["code"])
        if source is None:
            db.add(Source(**values))
            continue
        source.name = values["name"]
        source.base_url = values["base_url"]
        source.enabled = values["enabled"]
        source.crawl_interval_minutes = values["crawl_interval_minutes"]
    if db.scalar(select(func.count(Opportunity.id))) == 0:
        now = datetime.now(timezone.utc)
        complete_financial = {
            "status": "complete",
            "recommendation": "recommend",
            "contribution_profit": 6580000,
            "project_margin": 0.23,
            "minimum_margin": 0.18,
            "scenarios": {
                "low": {"probability": 0.12, "expected_net_value": 609600, "bid_roi": 3.39},
                "base": {"probability": 0.22, "expected_net_value": 1267600, "bid_roi": 7.04},
                "high": {"probability": 0.32, "expected_net_value": 1925600, "bid_roi": 10.70},
            },
            "missing_fields": [],
        }
        db.add_all(
            [
                Opportunity(
                    source_code="hefei", external_id="HF-2026-0818-01",
                    title="合肥市滨湖新区道路绿化提升工程施工", region="合肥市",
                    amount=28_600_000, deadline=now + timedelta(days=29),
                    source_url="https://ggzy.hefei.gov.cn/", status="discovered",
                    qualification_overall="met",
                    qualification_items=[
                        {"name": "市政公用工程施工总承包", "verdict": "met", "reason": "资质材料匹配", "evidence": "企业资料库/资质证书"},
                        {"name": "项目负责人资格", "verdict": "met", "reason": "人员证书匹配", "evidence": "企业资料库/人员证书"},
                        {"name": "类似项目业绩", "verdict": "met", "reason": "业绩材料匹配", "evidence": "企业资料库/业绩案例"},
                    ],
                    financial_assessment=complete_financial,
                ),
                Opportunity(
                    source_code="wuhu", external_id="WH-2026-0817-08",
                    title="芜湖市镜湖公园生态修复及景观提升项目", region="芜湖市",
                    amount=16_800_000, deadline=now + timedelta(days=18),
                    source_url="https://whsggzy.wuhu.gov.cn/", status="needs_data",
                    qualification_overall="insufficient_data",
                    qualification_items=[
                        {"name": "项目负责人业绩", "verdict": "insufficient_data", "reason": "缺少可引用业绩", "evidence": None},
                    ],
                    financial_assessment={"status": "insufficient_data", "recommendation": "needs_data", "missing_fields": ["direct_cost", "base_probability"]},
                ),
                Opportunity(
                    source_code="anhui", external_id="AH-2026-0816-12",
                    title="安徽省某安置小区景观附属工程", region="滁州市",
                    amount=12_350_000, deadline=now + timedelta(days=12),
                    source_url="https://ggzy.ah.gov.cn/", status="ready_for_decision",
                    qualification_overall="met",
                    qualification_items=[
                        {"name": "企业营业执照", "verdict": "met", "reason": "主体一致", "evidence": "企业资料库/营业执照（待正式补档）"},
                    ],
                    financial_assessment={**complete_financial, "contribution_profit": 2590000, "project_margin": 0.21},
                ),
            ]
        )
    if db.scalar(select(func.count(EnterpriseEvidence.id))) == 0:
        db.add_all(
            [
                EnterpriseEvidence(evidence_type="company", name="中徽生态环境有限公司营业执照", status="pending", source_file="待补充"),
                EnterpriseEvidence(evidence_type="qualification", name="市政公用工程施工总承包", reference_no="演示数据", status="valid", source_file="资质证书.pdf"),
                EnterpriseEvidence(evidence_type="personnel", name="项目负责人及建造师证书", reference_no="演示数据", status="valid", source_file="人员证书汇总.pdf"),
                EnterpriseEvidence(evidence_type="performance", name="道路绿化类似项目业绩", reference_no="演示数据", status="needs_review", source_file="业绩案例待归集"),
            ]
        )
    db.commit()
