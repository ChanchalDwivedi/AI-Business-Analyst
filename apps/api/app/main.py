from collections.abc import Awaitable, Callable
import os

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from app.errors import (
    REQUEST_ID_HEADER,
    ApiError,
    handle_api_error,
    handle_http_error,
    handle_unexpected_error,
    handle_validation_error,
    request_id_for,
)
from app.routes import account, dashboard_ai, dashboards, datasets, external_connections, health, imports, workspaces
from app.schemas import ApiErrorResponse
from app.routes import analytics, business_assistant, dashboard_chat, dashboard_generation, data_quality, dataset_profile, relationships, reports
from app.routes import analyst

API_PREFIX = "/api/v1"


def create_app() -> FastAPI:
    docs_enabled = os.getenv("API_DOCS_ENABLED", "false").lower() == "true"
    app = FastAPI(
        title="AI Business Analyst API",
        version="0.1.0",
        docs_url="/api/docs" if docs_enabled else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if docs_enabled else None,
        swagger_ui_oauth2_redirect_url=None,
        responses={500: {"model": ApiErrorResponse, "description": "Internal error"}},
    )
    app.add_exception_handler(ApiError, handle_api_error)
    app.add_exception_handler(HTTPException, handle_http_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(Exception, handle_unexpected_error)

    @app.middleware("http")
    async def add_request_id(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = request_id_for(request)
        response = await call_next(request)
        response.headers[REQUEST_ID_HEADER] = request_id
        return response

    app.include_router(health.router, prefix=API_PREFIX)
    app.include_router(account.router, prefix=API_PREFIX)
    app.include_router(dashboards.router, prefix=API_PREFIX)
    app.include_router(dashboard_ai.router, prefix=API_PREFIX)
    app.include_router(dashboard_chat.router, prefix=API_PREFIX)
    app.include_router(business_assistant.router, prefix=API_PREFIX)
    app.include_router(data_quality.router, prefix=API_PREFIX)
    app.include_router(relationships.router, prefix=API_PREFIX)
    app.include_router(dataset_profile.router, prefix=API_PREFIX)
    app.include_router(analytics.router, prefix=API_PREFIX)
    app.include_router(reports.router, prefix=API_PREFIX)
    app.include_router(dashboard_generation.router, prefix=API_PREFIX)
    app.include_router(imports.router, prefix=API_PREFIX)
    app.include_router(datasets.router, prefix=API_PREFIX)
    app.include_router(external_connections.router, prefix=API_PREFIX)
    app.include_router(workspaces.router, prefix=API_PREFIX)
    app.include_router(analyst.router, prefix=API_PREFIX)
    return app


app = create_app()
