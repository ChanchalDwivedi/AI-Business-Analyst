import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import dataset_profile

PATH = "/api/v1/dataset-profile/explain"
WRITE = {"X-Analyst-Write": "1"}
METADATA = {
    "domain": "sales",
    "classification": "transactional",
    "relationships": [],
    "fields": [{
        "name": "amount", "kind": "number", "role": "measure", "semantic": "amount",
        "unit": "", "missing": 2, "distinct": 12,
    }],
}


def test_explanation_uses_validated_metadata_only(monkeypatch):
    monkeypatch.setattr(dataset_profile, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        assert json.loads(payload["messages"][-1]["content"]) == METADATA
        return '{"explanation":"Amount is a numeric measure."}'

    monkeypatch.setattr(dataset_profile, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, json=METADATA).status_code == 403
        assert client.post(PATH, headers=WRITE, json={**METADATA, "rows": []}).status_code == 422
        response = client.post(PATH, headers=WRITE, json=METADATA)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {"explanation": "Amount is a numeric measure."}


def test_explanation_rejects_invalid_model_output(monkeypatch):
    monkeypatch.setattr(dataset_profile, "get_provider_config", lambda: ("http://localhost", "test"))

    async def provider(url, payload):
        return '{"explanation":""}'

    monkeypatch.setattr(dataset_profile, "request_ollama", provider)
    with TestClient(create_app()) as client:
        assert client.post(PATH, headers=WRITE, json=METADATA).status_code == 502
