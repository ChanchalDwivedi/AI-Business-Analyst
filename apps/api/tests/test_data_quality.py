import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import data_quality

ENDPOINT = "/api/v1/data-quality/recommendations"
WRITE = {"X-Analyst-Write": "1"}
FINDINGS = {"columns": ["Amount"], "findings": ["Amount has 2 blank cells."]}


def test_recommendations_send_only_metadata(monkeypatch):
    monkeypatch.setattr(data_quality, "get_provider_config", lambda: ("http://localhost/api/chat", "local"))

    async def respond(url, payload):
        assert url == "http://localhost/api/chat"
        assert payload["model"] == "local"
        assert json.loads(payload["messages"][-1]["content"]) == FINDINGS
        return '{"recommendations":["Review the missing Amount values."]}'

    monkeypatch.setattr(data_quality, "request_ollama", respond)
    with TestClient(create_app()) as client:
        response = client.post(ENDPOINT, headers=WRITE, json=FINDINGS)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {"recommendations": ["Review the missing Amount values."]}
        assert client.post(ENDPOINT, json=FINDINGS).status_code == 403
        assert client.post(ENDPOINT, headers=WRITE, json={**FINDINGS, "rows": [["42"]]}).status_code == 422


def test_invalid_advice_cannot_return_operations(monkeypatch):
    monkeypatch.setattr(data_quality, "get_provider_config", lambda: ("http://localhost/api/chat", "local"))

    async def respond(url, payload):
        return '{"recommendations":[{"kind":"delete"}]}'

    monkeypatch.setattr(data_quality, "request_ollama", respond)
    with TestClient(create_app()) as client:
        assert client.post(ENDPOINT, headers=WRITE, json=FINDINGS).status_code == 502
        empty = client.post(ENDPOINT, headers=WRITE, json={**FINDINGS, "findings": []})
        assert empty.json() == {"recommendations": []}
