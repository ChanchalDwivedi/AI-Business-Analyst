"""Shared Redis-backed request throttles and scheduled-email budgets."""

import hashlib
import ipaddress
import os
import threading
import time
from datetime import UTC, datetime, timedelta
from functools import lru_cache

from fastapi import Request
from redis import Redis
from redis.exceptions import RedisError

from app.errors import ApiError

_RATE_LIMIT_SCRIPT = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return current
"""
_EMAIL_BUDGET_SCRIPT = """
local account_used = tonumber(redis.call('GET', KEYS[1]) or '0')
local global_used = tonumber(redis.call('GET', KEYS[2]) or '0')
local amount = tonumber(ARGV[1])
if account_used + amount > tonumber(ARGV[2]) or global_used + amount > tonumber(ARGV[3]) then
  return 0
end
account_used = redis.call('INCRBY', KEYS[1], amount)
global_used = redis.call('INCRBY', KEYS[2], amount)
if account_used == amount then redis.call('EXPIRE', KEYS[1], ARGV[4]) end
if global_used == amount then redis.call('EXPIRE', KEYS[2], ARGV[4]) end
return 1
"""
_memory_lock = threading.Lock()
_memory_requests: dict[str, tuple[int, float]] = {}
_memory_email: dict[str, int] = {}


@lru_cache(maxsize=1)
def _redis_client() -> Redis | None:
    url = os.getenv("RATE_LIMIT_REDIS_URL", "").strip()
    return Redis.from_url(url, socket_connect_timeout=2, socket_timeout=2) if url else None


def _client_ip(request: Request) -> str:
    # Caddy overwrites this header with the socket peer address. The API is not
    # published directly, so browsers cannot choose the value used for quotas.
    forwarded = request.headers.get("x-analyst-client-ip", "").strip()
    candidate = forwarded or (request.client.host if request.client else "unknown")
    try:
        return ipaddress.ip_address(candidate).compressed
    except ValueError:
        return "unknown"


def _key_part(identity: str) -> str:
    return hashlib.sha256(identity.encode("utf-8", errors="replace")).hexdigest()[:32]


def enforce_rate_limit(
    request: Request,
    *,
    bucket: str,
    limit: int,
    window_seconds: int,
    message: str = "Too many requests. Try again shortly.",
    identity: str | None = None,
) -> None:
    who = identity if identity is not None else _client_ip(request)
    slot = int(time.time()) // window_seconds
    key = f"abuse:rate:{bucket}:{_key_part(who)}:{slot}"
    client = _redis_client()
    if client is not None:
        try:
            count = int(client.eval(_RATE_LIMIT_SCRIPT, 1, key, window_seconds * 2))
        except RedisError:
            raise ApiError(503, "rate_limiter_unavailable", "Request protection is temporarily unavailable.") from None
    else:
        now = time.monotonic()
        with _memory_lock:
            for stale_key, (_, expires_at) in list(_memory_requests.items()):
                if expires_at <= now:
                    _memory_requests.pop(stale_key, None)
            count, _ = _memory_requests.get(key, (0, now + window_seconds * 2))
            count += 1
            _memory_requests[key] = (count, now + window_seconds * 2)
    if count > limit:
        raise ApiError(429, "rate_limited", message)


def client_rate_limit(bucket: str, limit: int, window_seconds: int, message: str):
    def dependency(request: Request) -> None:
        enforce_rate_limit(
            request, bucket=bucket, limit=limit,
            window_seconds=window_seconds, message=message,
        )
    return dependency


class EmailDeliveryBudgetExceeded(RuntimeError):
    def __init__(self, retry_at: datetime) -> None:
        super().__init__("Scheduled email delivery budget reached.")
        self.retry_at = retry_at


def reserve_scheduled_email_budget(account_id: object, recipient_count: int) -> None:
    now = datetime.now(UTC)
    try:
        account_limit = int(os.getenv("SCHEDULED_EMAIL_ACCOUNT_DAILY_LIMIT", "25"))
        global_limit = int(os.getenv("SCHEDULED_EMAIL_GLOBAL_DAILY_LIMIT", "500"))
    except ValueError:
        raise RuntimeError("Scheduled email budget configuration is invalid.") from None
    if recipient_count < 1 or account_limit < 1 or global_limit < 1:
        raise RuntimeError("Scheduled email budget configuration is invalid.")

    tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    day = now.strftime("%Y%m%d")
    account_key = f"abuse:email:account:{_key_part(str(account_id))}:{day}"
    global_key = f"abuse:email:global:{day}"
    client = _redis_client()
    if client is not None:
        try:
            reserved = int(client.eval(
                _EMAIL_BUDGET_SCRIPT, 2, account_key, global_key, recipient_count,
                account_limit, global_limit, 172800,
            ))
        except RedisError:
            raise RuntimeError("Scheduled email budget service is unavailable.") from None
    else:
        with _memory_lock:
            for stale_key in [key for key in _memory_email if not key.endswith(f":{day}")]:
                _memory_email.pop(stale_key, None)
            account_used = _memory_email.get(account_key, 0)
            global_used = _memory_email.get(global_key, 0)
            reserved = int(account_used + recipient_count <= account_limit and global_used + recipient_count <= global_limit)
            if reserved:
                _memory_email[account_key] = account_used + recipient_count
                _memory_email[global_key] = global_used + recipient_count
    if not reserved:
        raise EmailDeliveryBudgetExceeded(tomorrow)
