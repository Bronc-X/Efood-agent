from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User


password_hash = PasswordHash.recommended()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
JWT_ALGORITHM = "HS256"
DEFAULT_JWT_SECRET = "development-only-change-me-at-least-32-bytes"


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return password_hash.verify(password, hashed)


def create_access_token(username: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": username,
        "role": role,
        "iat": now,
        "exp": now + timedelta(hours=12),
    }
    secret = os.getenv("JWT_SECRET", DEFAULT_JWT_SECRET)
    return jwt.encode(payload, secret, algorithm=JWT_ALGORITHM)


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="登录状态无效或已过期",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        secret = os.getenv("JWT_SECRET", DEFAULT_JWT_SECRET)
        payload = jwt.decode(token, secret, algorithms=[JWT_ALGORITHM])
        username = payload.get("sub")
    except jwt.PyJWTError as exc:
        raise credentials_error from exc
    if not username:
        raise credentials_error
    user = db.scalar(select(User).where(User.username == username))
    if user is None or not user.active:
        raise credentials_error
    return user


def require_roles(*roles: str):
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="当前角色无权执行该操作")
        return user

    return dependency
