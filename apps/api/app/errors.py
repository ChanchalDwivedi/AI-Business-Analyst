import logging
from collections.abc import Mapping
from uuid import uuid4

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.schemas import ApiErrorResponse, ErrorDetail

logger = logging.getLogger(__name__)

REQUEST_ID_HEADER = "X-Request-ID"

HTTP_ERRORS = {
    400: ("bad_request", "The request could not be processed."),
    401: ("unauthorized", "Authentication is required."),
    403: ("forbidden", "You do not have permission to perform this action."),
    404: ("not_found", "The requested resource was not found."),
    405: ("method_not_allowed", "This method is not allowed for the requested resource."),
    409: ("conflict", "The request conflicts with the current resource state."),
    429: ("rate_limit_exceeded", "Too many requests."),
}


class ApiError(Exception):
    """An expected API failure with a client-safe message."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


def request_id_for(request: Request) -> str:
    request_id = getattr(request.state, "request_id", None)
    if request_id is None:
        request_id = str(uuid4())
        request.state.request_id = request_id
    return request_id


def error_response(
    request: Request,
    status_code: int,
    code: str,
    message: str,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    request_id = request_id_for(request)
    body = ApiErrorResponse(
        error=ErrorDetail(code=code, message=message, request_id=request_id)
    )
    response = JSONResponse(
        body.model_dump(mode="json"), status_code=status_code, headers=headers
    )
    response.headers[REQUEST_ID_HEADER] = request_id
    response.headers["Cache-Control"] = "no-store"
    return response


def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
    return error_response(request, exc.status_code, exc.code, str(exc))


def handle_http_error(request: Request, exc: HTTPException) -> JSONResponse:
    default_error = (
        ("internal_error", "An unexpected error occurred.")
        if exc.status_code >= 500
        else ("request_failed", "The request could not be completed.")
    )
    code, message = HTTP_ERRORS.get(exc.status_code, default_error)
    return error_response(request, exc.status_code, code, message, exc.headers)


def handle_validation_error(
    request: Request, _exc: RequestValidationError
) -> JSONResponse:
    return error_response(
        request, 422, "validation_error", "The request contains invalid input."
    )


def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "Unhandled API error: request_id=%s error_type=%s",
        request_id_for(request),
        type(exc).__name__,
    )
    return error_response(request, 500, "internal_error", "An unexpected error occurred.")
