import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app import account_recovery
from app.db import session
from app.db.accounts import recovery_tokens
from app.main import create_app
from app.routes import account

CONFIG = Path(__file__).resolve().parents[2] / "apps" / "api" / "alembic.ini"
BASE = "/api/v1/account"
WRITE = {"X-Analyst-Write": "1"}
OWNER = {"email": "owner@example.test", "password": "fixture-password"}


@pytest.fixture
def account_database(monkeypatch):
    database = os.getenv("TEST_DATABASE_URL")
    if not database:
        pytest.skip("Set TEST_DATABASE_URL to test account data on PostgreSQL.")

    url = make_url(database)
    schema = f"account_management_test_{uuid4().hex}"
    admin = create_engine(url)
    engine = create_engine(url.update_query_dict({"options": f"-csearch_path={schema}"}))
    monkeypatch.setattr(session, "_engine", engine)
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "true")
    for attempts in (
        account.auth_attempts,
        account.recovery_attempts,
        account.reset_attempts,
        account.revocation_attempts,
    ):
        attempts.clear()
    try:
        with admin.begin() as connection:
            connection.execute(CreateSchema(schema))
        with engine.begin() as connection:
            config = Config(str(CONFIG))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        yield engine
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True, if_exists=True))
        admin.dispose()


@pytest.fixture
def outgoing_mail(monkeypatch):
    messages = []

    class RecordingSmtp:
        def __init__(self, host, port, timeout):
            assert (host, port, timeout) == ("test-mail", 1025, 5)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def send_message(self, message, *, from_addr, to_addrs):
            assert from_addr == "analyst@example.test"
            messages.append((to_addrs, message))

    monkeypatch.setenv("PUBLIC_APP_URL", "https://analyst.example.test/")
    monkeypatch.setenv("SMTP_HOST", "test-mail")
    monkeypatch.setenv("SMTP_PORT", "1025")
    monkeypatch.setenv("SMTP_FROM", "analyst@example.test")
    monkeypatch.setenv("SMTP_STARTTLS", "false")
    monkeypatch.delenv("SMTP_USERNAME", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.setattr(account_recovery.smtplib, "SMTP", RecordingSmtp)
    return messages


def get_token(outgoing_mail) -> str:
    recipients, message = outgoing_mail[-1]
    assert recipients == [OWNER["email"]]
    match = re.search(
        r"https://analyst\.example\.test/settings#reset=([A-Za-z0-9_-]{43})",
        message.get_content(),
    )
    assert match is not None
    return match.group(1)


def test_profile_and_password_confirmed_revocation(account_database):
    with (
        TestClient(create_app(), base_url="https://testserver") as owner,
        TestClient(create_app(), base_url="https://testserver") as other_device,
        TestClient(create_app(), base_url="https://testserver") as guest,
    ):
        registration = owner.post(f"{BASE}/register", headers=WRITE, json=OWNER)
        assert registration.status_code == 201, registration.text
        assert registration.json()["account"]["display_name"] is None
        assert other_device.post(f"{BASE}/login", headers=WRITE, json=OWNER).status_code == 200
        assert guest.put(f"{BASE}/profile", headers=WRITE, json={"display_name": "Guest"}).status_code == 401
        assert owner.put(f"{BASE}/profile", json={"display_name": "Owner"}).status_code == 403
        profile = owner.put(f"{BASE}/profile", headers=WRITE, json={"display_name": "  Owner  "})
        assert profile.json()["account"]["display_name"] == "Owner"
        assert other_device.get(BASE).json()["account"]["display_name"] == "Owner"
        appearance = owner.put(f"{BASE}/appearance", headers=WRITE, json={"appearance": "dark"})
        assert appearance.json()["account"] == {
            "email": OWNER["email"], "display_name": "Owner", "appearance": "dark"
        }
        assert owner.put(f"{BASE}/profile", headers=WRITE, json={"display_name": "a\nname"}).status_code == 422
        assert owner.put(f"{BASE}/profile", headers=WRITE, json={"display_name": "a" * 81}).status_code == 422
        clear_profile = owner.put(f"{BASE}/profile", headers=WRITE, json={"display_name": None})
        assert clear_profile.json()["account"]["display_name"] is None

        revoke = f"{BASE}/revoke-sessions"
        confirmation = {"password": OWNER["password"]}
        assert guest.post(revoke, headers=WRITE, json=confirmation).status_code == 401
        assert owner.post(revoke, headers=WRITE, json={"password": "invalid-password"}).status_code == 401
        assert owner.get(BASE).json()["account"] is not None
        revoked = owner.post(revoke, headers=WRITE, json=confirmation)
        assert revoked.json() == {"account": None}
        assert "max-age=0" in revoked.headers["set-cookie"].lower()
        assert owner.get(BASE).json() == {"account": None}
        assert other_device.get(BASE).json() == {"account": None}


def test_recovery_hides_account_existence_and_atomically_consumes_token(account_database, outgoing_mail):
    with (
        TestClient(create_app(), base_url="https://testserver") as owner,
        TestClient(create_app(), base_url="https://testserver") as other_device,
        TestClient(create_app(), base_url="https://testserver") as unrelated,
    ):
        assert owner.post(f"{BASE}/register", headers=WRITE, json=OWNER).status_code == 201
        assert other_device.post(f"{BASE}/login", headers=WRITE, json=OWNER).status_code == 200
        other_creds = {**OWNER, "email": "unrelated@example.test"}
        assert unrelated.post(f"{BASE}/register", headers=WRITE, json=other_creds).status_code == 201

        recovery = f"{BASE}/recovery"
        known = owner.post(recovery, headers=WRITE, json={"email": OWNER["email"].upper()})
        unknown = owner.post(recovery, headers=WRITE, json={"email": "unknown@example.test"})
        assert known.status_code == unknown.status_code == 200
        assert known.json() == unknown.json() == {"ok": True}
        assert known.headers["cache-control"] == unknown.headers["cache-control"] == "no-store"
        assert owner.post(recovery, headers=WRITE, json={"email": OWNER["email"]}).status_code == 200
        assert len(outgoing_mail) == 1
        expired_token = get_token(outgoing_mail)
        assert expired_token not in known.text

        with account_database.begin() as connection:
            stored_hash = connection.execute(select(recovery_tokens.c.token_hash)).scalar_one()
            assert stored_hash == account_recovery.hash_token(expired_token)
            assert stored_hash != expired_token
            connection.execute(
                update(recovery_tokens).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
            )

        reset = f"{BASE}/reset"
        new_password = "new-fixture-password"
        expired = owner.post(reset, headers=WRITE, json={"token": expired_token, "password": new_password})
        assert expired.status_code == 400
        assert expired.json()["error"]["code"] == "invalid_recovery_token"
        assert owner.post(recovery, headers=WRITE, json={"email": OWNER["email"]}).status_code == 200
        assert len(outgoing_mail) == 2
        token = get_token(outgoing_mail)
        assert token != expired_token
        reset_body = {"token": token, "password": new_password}
        assert owner.post(reset, json=reset_body).status_code == 403

        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(owner.post, reset, headers=WRITE, json=reset_body)
            second = executor.submit(other_device.post, reset, headers=WRITE, json=reset_body)
            results = sorted((first.result(), second.result()), key=lambda result: result.status_code)
        accepted, rejected = results
        assert accepted.status_code == 200 and accepted.json() == {"ok": True}
        assert rejected.status_code == 400
        assert rejected.json()["error"]["code"] == "invalid_recovery_token"
        assert token not in accepted.text + rejected.text
        assert owner.get(BASE).json() == {"account": None}
        assert other_device.get(BASE).json() == {"account": None}
        assert unrelated.get(BASE).json()["account"]["email"] == other_creds["email"]
        assert owner.post(f"{BASE}/login", headers=WRITE, json=OWNER).status_code == 401
        assert owner.post(
            f"{BASE}/login", headers=WRITE, json={**OWNER, "password": new_password}
        ).status_code == 200
