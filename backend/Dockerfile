FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY pyproject.toml alembic.ini ./
COPY app ./app
COPY migrations ./migrations

RUN pip install . \
    && addgroup --system zhonghui \
    && adduser --system --ingroup zhonghui --home /app zhonghui \
    && mkdir -p /app/data/objects \
    && chown -R zhonghui:zhonghui /app

USER zhonghui

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
