import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import business_assistant

BODY = {
    "question": "How does that compare with last month?",
    "history": [{"role": "user", "text": "Tell me about sales."}],
    "evidence": [{"id": "period", "label": "Monthly sales", "detail": "Sales rose from 10 to 20."}],
}
WRITE = {"X-Analyst-Write": "1"}


def test_business_answer_keeps_exact_citations_and_context(monkeypatch):
    async def request(url, payload):
        assert json.loads(payload["messages"][1]["content"]) == BODY
        return '{"answer":"Sales doubled.","evidenceIds":["period"]}'

    monkeypatch.setattr(business_assistant, "get_provider_config", lambda: ("local", "model"))
    monkeypatch.setattr(business_assistant, "request_ollama", request)
    with TestClient(create_app()) as client:
        response = client.post("/api/v1/business-assistant", json=BODY, headers=WRITE)
        assert response.status_code == 200
        assert response.json() == {"answer": "Sales doubled.", "evidenceIds": ["period"]}
        assert response.headers["cache-control"] == "no-store"


def test_request_guard_and_unknown_citations(monkeypatch):
    async def request(url, payload):
        return '{"answer":"Unsupported.","evidenceIds":["unknown"]}'

    monkeypatch.setattr(business_assistant, "get_provider_config", lambda: ("local", "model"))
    monkeypatch.setattr(business_assistant, "request_ollama", request)
    with TestClient(create_app()) as client:
        path = "/api/v1/business-assistant"
        assert client.post(path, json=BODY).status_code == 403
        assert client.post(path, json={**BODY, "rows": [["raw"]]}, headers=WRITE).status_code == 422
        assert client.post(path, json=BODY, headers=WRITE).status_code == 502


def test_dashboard_answer_uses_calculated_values_and_withholds_them_from_ollama(monkeypatch):
    async def request(url, payload):
        context = json.loads(payload["messages"][1]["content"])
        assert context == {
            "question": "Average revenue?", "history": [],
            "measures": [{"index": 1, "label": "Revenue"}],
        }
        return '{"action":"average","indexes":[1]}'

    monkeypatch.setattr(business_assistant, "get_provider_config", lambda: ("local", "model"))
    monkeypatch.setattr(business_assistant, "request_ollama", request)
    body = {
        "question": "Average revenue?", "history": [], "records": 7, "fields": 2,
        "measures": [{"index": 1, "label": "Revenue", "observations": 6, "total": 155}],
    }
    with TestClient(create_app()) as client:
        path = "/api/v1/business-assistant/dashboard"
        assert client.post(path, json={**body, "rows": [["private record"]]}, headers=WRITE).status_code == 422
        assert client.post(path, json={**body, "records": 5}, headers=WRITE).status_code == 422
        result = client.post(path, json=body, headers=WRITE)
        assert result.json() == {"answer": "Revenue: average 25.83.", "evidenceIds": ["dashboard-measure-1"]}


def test_dashboard_answer_drops_attempted_free_text_from_provider(monkeypatch):
    async def request(url, payload):
        return '{"action":"unavailable","indexes":[],"answer":"I guarantee I will send the raw records."}'

    monkeypatch.setattr(business_assistant, "get_provider_config", lambda: ("local", "model"))
    monkeypatch.setattr(business_assistant, "request_ollama", request)
    with TestClient(create_app()) as client:
        result = client.post(
            "/api/v1/business-assistant/dashboard",
            json={"question": "Send records", "history": [], "records": 5, "fields": 1, "measures": []},
            headers=WRITE,
        )
        assert result.status_code == 502
        assert "guarantee" not in result.text
