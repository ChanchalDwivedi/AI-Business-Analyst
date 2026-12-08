from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.db.session import database_ready
from app.errors import ApiError
from app.schemas import ApiErrorResponse, HealthResponse

router = APIRouter(prefix="/health", tags=["health"])


@router.get("/live", summary="Check that the API process is responding")
def liveness(response: Response) -> HealthResponse:
    response.headers["Cache-Control"] = "no-store"
    return HealthResponse(status="ok")


@router.get(
    "/ready",
    summary="Check that the API can connect to its database",
    responses={503: {"model": ApiErrorResponse, "description": "Database unavailable"}},
)
def readiness(
    response: Response, ready: Annotated[bool, Depends(database_ready)]
) -> HealthResponse:
    if not ready:
        raise ApiError(503, "service_unavailable", "The database is not ready.")
    response.headers["Cache-Control"] = "no-store"
    return HealthResponse(status="ok")
