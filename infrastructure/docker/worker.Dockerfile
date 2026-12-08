FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY apps/worker/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home worker
COPY --chown=worker:worker apps/worker/ .
USER worker
CMD ["celery", "-A", "worker", "worker", "--loglevel=INFO"]
