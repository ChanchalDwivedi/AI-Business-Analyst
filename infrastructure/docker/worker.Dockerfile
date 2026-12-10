FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY apps/worker/requirements.txt /tmp/worker-requirements.txt
COPY apps/api/requirements.txt /tmp/api-requirements.txt
RUN pip install --no-cache-dir -r /tmp/worker-requirements.txt -r /tmp/api-requirements.txt \
    && useradd --create-home worker
COPY --chown=worker:worker apps/worker/ /app/
COPY --chown=worker:worker apps/api/app /app/api/app
ENV PYTHONPATH=/app/api
USER worker
CMD ["celery", "-A", "worker", "worker", "--beat", "--concurrency=4", "--schedule=/tmp/celerybeat-schedule", "--loglevel=INFO"]
