FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ENGINE_ENV=production \
    ENGINE_HOST=0.0.0.0 \
    ENGINE_PORT=8787

WORKDIR /app

RUN groupadd --system enginegroup && useradd --system --gid enginegroup --no-create-home engineuser

COPY pyproject.toml ./
COPY src ./src
COPY service ./service

RUN pip install --no-cache-dir .

USER engineuser

EXPOSE 8787

CMD ["uvicorn", "service.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8787"]
