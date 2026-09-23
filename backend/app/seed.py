from __future__ import annotations

import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.models import Source, User


def bootstrap_runtime(db: Session) -> None:
    """Create only records required to operate an otherwise empty system."""
    if db.scalar(select(User).where(User.username == "admin")) is None:
        initial_password = os.getenv("INITIAL_ADMIN_PASSWORD")
        if not initial_password:
            raise RuntimeError("必须设置 INITIAL_ADMIN_PASSWORD")
        db.add(
            User(
                username="admin",
                full_name="系统管理员",
                role="admin",
                password_hash=hash_password(initial_password),
            )
        )
    if db.get(Source, "hefei") is None:
        db.add(
            Source(
                code="hefei",
                name="合肥市公共资源交易中心",
                base_url="https://ggzy.hefei.gov.cn/",
            )
        )
    db.commit()
