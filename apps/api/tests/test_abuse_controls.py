import pytest
from starlette.requests import Request

from app import abuse_controls
from app.errors import ApiError


def make_request(ip: str = "192.0.2.10") -> Request:
    return Request({
        "type": "http", "method": "POST", "path": "/", "headers": [],
        "client": (ip, 1234), "server": ("testserver", 80), "scheme": "http",
        "query_string": b"", "http_version": "1.1",
    })


@pytest.fixture(autouse=True)
def reset_abuse_limits(monkeypatch):
    monkeypatch.delenv("RATE_LIMIT_REDIS_URL", raising=False)
    abuse_controls._redis_client.cache_clear()
    with abuse_controls._memory_lock:
        abuse_controls._memory_requests.clear()
        abuse_controls._memory_email.clear()
    yield
    abuse_controls._redis_client.cache_clear()


def test_rate_limit_counts_by_client_and_rejects_after_limit():
    request = make_request()
    for _ in range(2):
        abuse_controls.enforce_rate_limit(request, bucket="test", limit=2, window_seconds=60)
    with pytest.raises(ApiError) as error:
        abuse_controls.enforce_rate_limit(request, bucket="test", limit=2, window_seconds=60)
    assert error.value.status_code == 429


def test_scheduled_email_budget_caps_account_and_global_delivery(monkeypatch):
    monkeypatch.setenv("SCHEDULED_EMAIL_ACCOUNT_DAILY_LIMIT", "3")
    monkeypatch.setenv("SCHEDULED_EMAIL_GLOBAL_DAILY_LIMIT", "4")
    abuse_controls.reserve_scheduled_email_budget("account-a", 2)
    with pytest.raises(abuse_controls.EmailDeliveryBudgetExceeded):
        abuse_controls.reserve_scheduled_email_budget("account-a", 2)
    abuse_controls.reserve_scheduled_email_budget("account-b", 2)
    with pytest.raises(abuse_controls.EmailDeliveryBudgetExceeded):
        abuse_controls.reserve_scheduled_email_budget("account-c", 1)
