import asyncio
import json

import httpx2
import pytest
from fastapi.testclient import TestClient

from app import dashboard_ai
from app.main import create_app
from app.routes.dashboard_ai import capacity

ENDPOINT = "/api/v1/dashboard-ai"
WRITE = {"X-Analyst-Write": "1"}
CONTEXT = {
    "prompt": "Change the chart to a line chart.",
    "columns": [{"index": 1, "name": "Revenue"}, {"index": 3, "name": "Orders"}],
    "charts": [{"kind": "bar", "measure": 1}],
}
SUGGESTED_CHARTS = [{"kind": "line", "measure": 1}]


@pytest.fixture
def client():
    with TestClient(create_app()) as client:
        yield client


def install_provider(monkeypatch, handler):
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://ollama:11434/")
    monkeypatch.setenv("OLLAMA_MODEL", "charts-test")
    monkeypatch.setattr(
        dashboard_ai,
        "AsyncClient",
        lambda **kwargs: httpx2.AsyncClient(transport=httpx2.MockTransport(handler), **kwargs),
    )


def ollama_reply(charts):
    return httpx2.Response(
        200,
        json={"done": True, "message": {"content": json.dumps({"charts": charts})}},
    )


def test_protected_json_write_is_required(client):
    assert client.post(ENDPOINT, json=CONTEXT).status_code == 403
    assert client.post(
        ENDPOINT, json=CONTEXT, headers={**WRITE, "Sec-Fetch-Site": "cross-site"}
    ).status_code == 403
    assert client.post(ENDPOINT, content="{}", headers=WRITE).status_code == 415
    assert client.post(ENDPOINT, json={"prompt": "a" * 32768}, headers=WRITE).status_code == 413


@pytest.mark.parametrize(
    "override",
    [
        {"prompt": " "},
        {"columns": [{"index": 1, "name": "Revenue"}, {"index": 1, "name": "Orders"}]},
        {"columns": []},
        {"charts": [{"kind": "bar", "measure": 2}]},
        {"charts": [{"kind": "bar", "measure": True}]},
        {"charts": [{"kind": "bar", "measure": 1}] * 7},
        {"rows": [["private"]]},
    ],
)
def test_invalid_context_never_reaches_provider(client, override):
    response = client.post(ENDPOINT, json={**CONTEXT, **override}, headers=WRITE)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_validated_proposal_and_metadata_only_ollama_request(client, monkeypatch):
    def handler(request):
        assert request.url == httpx2.URL("http://ollama:11434/api/chat")
        payload = json.loads(request.content)
        assert payload["model"] == "charts-test"
        assert payload["stream"] is False
        assert payload["format"]["$defs"]["ChartSpec"]["properties"]["measure"]["enum"] == [1, 3]
        assert json.loads(payload["messages"][-1]["content"]) == CONTEXT
        return ollama_reply(SUGGESTED_CHARTS)

    install_provider(monkeypatch, handler)
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"charts": SUGGESTED_CHARTS, "message": "Suggested 1 chart for the layout."}


def test_all_charts_can_be_removed(client, monkeypatch):
    install_provider(monkeypatch, lambda request: ollama_reply([]))
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 200
    assert response.json()["charts"] == []


@pytest.mark.parametrize(
    "reply",
    [
        lambda: ollama_reply([{"kind": "line", "measure": 2}]),
        lambda: ollama_reply([{"kind": "pie", "measure": 1}]),
        lambda: ollama_reply(SUGGESTED_CHARTS * 7),
        lambda: httpx2.Response(200, content=b"x" * (dashboard_ai.MAX_PROVIDER_BYTES + 1)),
        lambda: httpx2.Response(200, json={"done": True, "message": {"content": "invalid JSON"}}),
    ],
)
def test_invalid_provider_output_is_rejected(client, monkeypatch, reply):
    install_provider(monkeypatch, lambda request: reply())
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "ai_invalid_response"


def test_provider_timeout_releases_capacity(client, monkeypatch):
    async def handler(request):
        await asyncio.sleep(10)

    install_provider(monkeypatch, handler)
    monkeypatch.setattr(dashboard_ai, "PROVIDER_TIMEOUT", 0.01)
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "ai_timeout"

    install_provider(monkeypatch, lambda request: ollama_reply(SUGGESTED_CHARTS))
    monkeypatch.setattr(dashboard_ai, "PROVIDER_TIMEOUT", 45)
    assert client.post(ENDPOINT, json=CONTEXT, headers=WRITE).status_code == 200


def test_provider_errors_do_not_expose_upstream_details(client, monkeypatch):
    install_provider(monkeypatch, lambda request: httpx2.Response(503, text="private provider error"))
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_unavailable"
    assert "private provider error" not in response.text


def test_provider_configuration_is_optional(client, monkeypatch):
    monkeypatch.delenv("OLLAMA_BASE_URL", raising=False)
    monkeypatch.delenv("OLLAMA_MODEL", raising=False)
    response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_unavailable"


def test_concurrency_is_bounded(client):
    assert capacity.acquire(blocking=False)
    try:
        assert capacity.acquire(blocking=False)
        try:
            response = client.post(ENDPOINT, json=CONTEXT, headers=WRITE)
            assert response.status_code == 429
            assert response.json()["error"]["code"] == "ai_busy"
        finally:
            capacity.release()
    finally:
        capacity.release()
