import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import dashboard_generation

PATH = "/api/v1/dashboard-generation/theme"
WRITE = {"X-Analyst-Write": "1"}
METADATA = {"domain": "sales", "fields": ["Revenue", "Month"]}


def test_recommends_an_allowed_theme_from_metadata_only(monkeypatch):
    monkeypatch.setattr(dashboard_generation, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        assert json.loads(payload["messages"][-1]["content"]) == METADATA
        return '{"theme":"corporate"}'

    monkeypatch.setattr(dashboard_generation, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, json=METADATA).status_code == 403
        assert client.post(PATH, headers=WRITE, json={**METADATA, "rows": []}).status_code == 422
        response = client.post(PATH, headers=WRITE, json=METADATA)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {"theme": "corporate"}


def test_rejects_invalid_theme_from_model(monkeypatch):
    monkeypatch.setattr(dashboard_generation, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        return '{"theme":"custom"}'

    monkeypatch.setattr(dashboard_generation, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, headers=WRITE, json=METADATA).status_code == 502
