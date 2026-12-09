import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routes import analytics

PATH = "/api/v1/analytics/insights"
WRITE = {"X-Analyst-Write": "1"}
EVIDENCE = {"id": "trend-1", "label": "Trend", "detail": "Observed change is 12%."}


def test_analytics_requires_browser_write_and_unique_evidence():
    with TestClient(app) as client:
        assert client.post(PATH, json={"evidence": [EVIDENCE]}).status_code == 403
        assert client.post(PATH, headers=WRITE, json={"evidence": [EVIDENCE, EVIDENCE]}).status_code == 422
        assert client.post(PATH, headers=WRITE, json={"evidence": [EVIDENCE], "rows": []}).status_code == 422


@pytest.mark.parametrize(("refs", "status"), [(["trend-1"], 200), (["invented"], 502), ([], 502)])
def test_analytics_checks_model_citations(monkeypatch, refs, status):
    monkeypatch.setattr(analytics, "get_provider_config", lambda: ("local", "model"))

    async def mock_ollama(url, payload):
        assert url == "local"
        assert json.loads(payload["messages"][1]["content"]) == {"evidence": [EVIDENCE]}
        return json.dumps({
            "insights": [{"text": "The measure changed.", "evidenceIds": refs}],
            "recommendations": [],
        })

    monkeypatch.setattr(analytics, "request_ollama", mock_ollama)
    with TestClient(app) as client:
        response = client.post(PATH, headers=WRITE, json={"evidence": [EVIDENCE]})
    assert response.status_code == status
    if status == 200:
        assert response.headers["Cache-Control"] == "no-store"
        assert response.json()["insights"][0]["evidenceIds"] == refs
