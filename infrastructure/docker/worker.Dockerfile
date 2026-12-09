FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY apps/worker/requirements.txt apps/api/requirements.txt /tmp/
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir -r /tmp/requirements.txt \
    && useradd --create-home worker
COPY --chown=worker:worker apps/worker/ /app/
COPY --chown=worker:worker apps/api/app /app/api/app
ENV PYTHONPATH=/app/api
USER worker
CMD ["celery", "-A", "worker", "worker", "--beat", "--loglevel=INFO"]
