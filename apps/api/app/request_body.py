from fastapi import Request

from app.errors import ApiError


async def read_bounded_body(request: Request, maximum: int, media_type: str) -> bytes:
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != media_type:
        raise ApiError(415, "unsupported_media_type", f"Expected {media_type}.")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > maximum:
            raise ApiError(413, "payload_too_large", "This request exceeds the size limit.")
        body.extend(chunk)
    return bytes(body)
