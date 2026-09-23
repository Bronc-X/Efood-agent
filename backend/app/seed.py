from __future__ import annotations

import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import Source, User


SOURCES = (
    ("hefei", "合肥市公共资源交易中心", "https://ggzy.hefei.gov.cn/jyxx/002001/engineer2.html"),
    ("ahggzyjt", "安徽公共资源交易集团", "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/"),
    ("maanshan", "马鞍山市公共资源交易中心", "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html"),
    ("luan", "六安市公共资源交易中心", "http://ggzy.luan.gov.cn/jyxx/001001/jysearch.html"),
    ("chuzhou", "滁州市公共资源交易中心", "https://ggzy.chuzhou.gov.cn/jiaoyixinxi/005001/005001003/bussinessiBulid.html?cnum=005001003"),
)


def bootstrap_runtime(db: Session) -> None:
    """Create the administrator and real source registry without demo business data."""
    if db.scalar(select(User).where(User.username == "admin")) is None:
        initial_password = os.getenv("INITIAL_ADMIN_PASSWORD")
        if not initial_password:
            raise RuntimeError("必须设置 INITIAL_ADMIN_PASSWORD")
        db.add(User(
            username="admin",
            full_name="系统管理员",
            role="admin",
            password_hash=hash_password(initial_password),
        ))
    for code, name, base_url in SOURCES:
        source = db.get(Source, code)
        if source is None:
            db.add(Source(
                code=code,
                name=name,
                base_url=base_url,
                enabled=True,
                crawl_interval_minutes=24 * 60,
            ))
        else:
            source.name = name
            source.base_url = base_url
    for obsolete_code in ("anhui", "wuhu"):
        obsolete = db.get(Source, obsolete_code)
        if obsolete is not None:
            obsolete.enabled = False
    db.commit()
