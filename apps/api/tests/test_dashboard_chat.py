from fastapi.testclient import TestClient

from app.main import create_app
from app.routes import dashboard_chat

INPUT = {
    "prompt": "Rename the first chart", "columns": ["Sales"], "numeric": [0],
    "charts": [{"kind": "bar", "measure": 0}], "kpis": ["Rows"],
    "pages": [], "layout": "grid", "history": [],
}
WRITE = {"X-Analyst-Write": "1"}


def test_proposal_omits_unchanged_options(monkeypatch):
    async def propose(url, payload):
        assert "response_format" not in payload
        assert "Rename the first chart" in payload["messages"][1]["content"]
        return '{"message":"Review the title.","operations":[{"kind":"edit","index":0,"chart":{"kind":"bar","measure":0,"title":"Revenue"}}]}'

    monkeypatch.setattr(dashboard_chat, "get_provider_config", lambda: ("local", "local"))
    monkeypatch.setattr(dashboard_chat, "request_ollama", propose)
    with TestClient(create_app()) as client:
        response = client.post("/api/v1/dashboard-chat", json=INPUT, headers=WRITE)
        assert response.status_code == 200
        assert response.json()["operations"][0]["chart"] == {"kind": "bar", "measure": 0, "title": "Revenue"}
        assert response.headers["cache-control"] == "no-store"


def test_guard_and_invalid_model_operation(monkeypatch):
    async def propose(url, payload):
        return '{"message":"Invalid","operations":[{"kind":"run_code"}]}'

    monkeypatch.setattr(dashboard_chat, "get_provider_config", lambda: ("local", "local"))
    monkeypatch.setattr(dashboard_chat, "request_ollama", propose)
    with TestClient(create_app()) as client:
        assert client.post("/api/v1/dashboard-chat", json=INPUT).status_code == 403
        assert client.post("/api/v1/dashboard-chat", json={**INPUT, "rows": []}, headers=WRITE).status_code == 422
        assert client.post("/api/v1/dashboard-chat", json=INPUT, headers=WRITE).status_code == 502
