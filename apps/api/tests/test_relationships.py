import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import relationships

PATH = "/api/v1/relationships/suggestions"
HEADERS = {"X-Analyst-Write": "1"}
COLUMNS = {"left": ["ID "], "right": ["customer_id"]}


def test_suggestions_are_bounded_and_match_exact_names(monkeypatch):
    monkeypatch.setattr(relationships, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        assert json.loads(payload["messages"][1]["content"]) == COLUMNS
        schema = payload["format"]["$defs"]["KeyPair"]["properties"]
        assert schema["leftKey"]["enum"] == ["ID "]
        return '{"suggestions":[{"leftKey":"ID ","rightKey":"customer_id"}]}'

    monkeypatch.setattr(relationships, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, json=COLUMNS).status_code == 403
        assert client.post(PATH, headers=HEADERS, json={**COLUMNS, "rows": []}).status_code == 422
        result = client.post(PATH, headers=HEADERS, json=COLUMNS)
        assert result.status_code == 200
        assert result.headers["cache-control"] == "no-store"
        assert result.json()["suggestions"][0]["leftKey"] == "ID "


def test_unknown_provider_columns_are_rejected(monkeypatch):
    monkeypatch.setattr(relationships, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        return '{"suggestions":[{"leftKey":"ID","rightKey":"customer_id"}]}'

    monkeypatch.setattr(relationships, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, headers=HEADERS, json=COLUMNS).status_code == 502
