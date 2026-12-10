import asyncio
from threading import BoundedSemaphore

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError

from app.abuse_controls import client_rate_limit
from app.dashboard_ai import ChartRequest, ChartSuggestion, suggest_charts
from app.errors import ApiError
from app.request_body import read_bounded_body
from app.routes.account import require_browser_write

router = APIRouter(prefix="/dashboard-ai", tags=["dashboard"])
capacity = BoundedSemaphore(2)


@router.post("", dependencies=[Depends(require_browser_write), Depends(client_rate_limit(
    "ai-workload", 30, 60, "Too many AI requests. Try again shortly.",
))])
async def generate_chart_suggestion(request: Request, response: Response) -> ChartSuggestion:
    try:
        async with asyncio.timeout(10):
            raw = await read_bounded_body(request, 32 * 1024, "application/json")
    except TimeoutError:
        raise ApiError(408, "request_timeout", "The request body was not sent in time.") from None
    try:
        chart_request = ChartRequest.model_validate_json(raw)
    except ValidationError:
        raise ApiError(422, "validation_error", "Enter a prompt and charts using valid numeric columns.") from None

    if not capacity.acquire(blocking=False):
        raise ApiError(429, "ai_busy", "The chart assistant is busy. Try again shortly.")
    try:
        suggestion = await suggest_charts(chart_request)
    finally:
        capacity.release()

    response.headers["Cache-Control"] = "no-store"
    return suggestion
