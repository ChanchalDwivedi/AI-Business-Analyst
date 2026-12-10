import asyncio
import json
from pathlib import Path
import subprocess
import sys
from threading import BoundedSemaphore

from fastapi import APIRouter, Depends, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from app.abuse_controls import client_rate_limit
from app.errors import ApiError
from app.file_import import DELIMITED, FORMATS, ImportResult, MIB
from app.request_body import read_bounded_body
from app.routes.account import require_browser_write

router = APIRouter(prefix="/imports", tags=["imports"])
capacity = BoundedSemaphore(2)


def run_parser(raw: bytes, filename: str, sheet: str | None) -> ImportResult:
    metadata = json.dumps({"filename": filename, "sheet": sheet}, ensure_ascii=False).encode("utf-8")
    try:
        result = subprocess.run(
            [sys.executable, "-m", "app.file_import"],
            input=metadata + b"\n" + raw,
            cwd=Path(__file__).resolve().parents[2],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True, timeout=30,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired:
        raise ApiError(504, "import_timeout", "File processing timed out. Try a smaller file.") from None
    except subprocess.CalledProcessError:
        raise ApiError(422, "invalid_file", "The file could not be processed.") from None
    try:
        payload = json.loads(result.stdout)
        if isinstance(payload, dict) and "status" in payload:
            raise ApiError(payload["status"], payload["code"], payload["message"])
        return ImportResult.model_validate(payload)
    except ValueError:
        raise ApiError(422, "invalid_file", "The file could not be processed.") from None


@router.post("", dependencies=[Depends(require_browser_write), Depends(client_rate_limit(
    "file-import", 20, 3600, "Too many file imports. Try again later.",
))], response_model_exclude_unset=True)
async def import_file(
    request: Request,
    response: Response,
    filename: str = Query(min_length=1, max_length=255),
    sheet: str | None = Query(default=None, min_length=1, max_length=255),
) -> ImportResult:
    if any(ord(character) < 32 or character in "/\\" for character in filename):
        raise ApiError(422, "invalid_file", "Use a valid filename.")
    extension = Path(filename).suffix.lower()
    if extension not in FORMATS:
        raise ApiError(415, "unsupported_file", "Choose a CSV, TSV, XLS, XLSX or PDF file.")
    if sheet is not None and extension not in {".xls", ".xlsx"}:
        raise ApiError(422, "invalid_file", "Worksheet selection is available for Excel files.")
    if not capacity.acquire(blocking=False):
        raise ApiError(429, "import_busy", "File processing is busy. Try again shortly.")
    try:
        try:
            async with asyncio.timeout(15):
                raw = await read_bounded_body(
                    request, MIB if extension in DELIMITED else 8 * MIB, "application/octet-stream",
                )
        except TimeoutError:
            raise ApiError(408, "upload_timeout", "File upload timed out. Try again.") from None
        if not raw:
            raise ApiError(422, "invalid_file", "The selected file is empty.")
        result = await run_in_threadpool(run_parser, raw, filename, sheet)
    finally:
        capacity.release()
    response.headers["Cache-Control"] = "no-store"
    return result
