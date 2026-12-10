from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx2 import Response

from app.db.session import database_ready
from app.main import create_app
from app.schemas import ApiErrorResponse


@pytest.fixture
def app(monkeypatch: pytest.MonkeyPatch) -> FastAPI:
    monkeypatch.setenv("API_DOCS_ENABLED", "true")
    return create_app()


def assert_error(
    response: Response, status_code: int, code: str, message: str
) -> None:
    assert response.status_code == status_code
    request_id = response.headers["X-Request-ID"]
    assert UUID(request_id).version == 4
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "error": {"code": code, "message": message, "request_id": request_id}
    }
    ApiErrorResponse.model_validate(response.json())


def test_liveness_does_not_query_database(app: FastAPI) -> None:
    def database_must_not_be_called() -> bool:
        pytest.fail("Liveness should not require the database")

    app.dependency_overrides[database_ready] = database_must_not_be_called
    client = TestClient(app)

    first = client.get("/api/v1/health/live", headers={"X-Request-ID": "external"})
    second = client.get("/api/v1/health/live")

    for response in (first, second):
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
        assert response.headers["Cache-Control"] == "no-store"
        assert UUID(response.headers["X-Request-ID"]).version == 4
    assert first.headers["X-Request-ID"] != second.headers["X-Request-ID"]


@pytest.mark.parametrize("database_available", [True, False])
def test_readiness_reflects_database_availability(
    app: FastAPI, database_available: bool
) -> None:
    app.dependency_overrides[database_ready] = lambda: database_available

    response = TestClient(app).get("/api/v1/health/ready")

    if database_available:
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
        assert UUID(response.headers["X-Request-ID"]).version == 4
        assert response.headers["Cache-Control"] == "no-store"
    else:
        assert_error(
            response, 503, "service_unavailable", "The database is not ready."
        )


def test_framework_http_errors_use_the_contract(app: FastAPI) -> None:
    client = TestClient(app)

    missing = client.get("/api/v1/missing")
    wrong_method = client.post("/api/v1/health/live")

    assert_error(missing, 404, "not_found", "The requested resource was not found.")
    assert_error(
        wrong_method,
        405,
        "method_not_allowed",
        "This method is not allowed for the requested resource.",
    )
    assert "GET" in wrong_method.headers["Allow"]


def test_validation_errors_do_not_echo_inputs(app: FastAPI) -> None:
    @app.get("/api/v1/test/validate")
    def validate_number(number: int) -> int:
        return number

    response = TestClient(app).get("/api/v1/test/validate?number=sensitive-test-input")

    assert_error(response, 422, "validation_error", "The request contains invalid input.")
    assert "sensitive-test-input" not in response.text


def test_unexpected_errors_do_not_expose_the_exception(app: FastAPI) -> None:
    @app.get("/api/v1/test/fail")
    def fail() -> None:
        raise RuntimeError("sensitive-test-exception")

    response = TestClient(app, raise_server_exceptions=False).get("/api/v1/test/fail")

    assert_error(response, 500, "internal_error", "An unexpected error occurred.")
    assert "sensitive-test-exception" not in response.text


def test_openapi_advertises_shared_health_and_error_models(app: FastAPI) -> None:
    openapi = TestClient(app).get("/api/openapi.json").json()
    readiness = openapi["paths"]["/api/v1/health/ready"]["get"]["responses"]
    schema_path = ("content", "application/json", "schema", "$ref")

    for status_code, model in (
        ("200", "HealthResponse"),
        ("503", "ApiErrorResponse"),
        ("500", "ApiErrorResponse"),
    ):
        schema = readiness[status_code]
        for key in schema_path:
            schema = schema[key]
        assert schema == f"#/components/schemas/{model}"


def test_openapi_is_disabled_when_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("API_DOCS_ENABLED", "false")
    client = TestClient(create_app())
    assert client.get("/api/docs").status_code == 404
    assert client.get("/api/openapi.json").status_code == 404
