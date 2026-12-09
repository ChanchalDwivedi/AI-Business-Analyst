from io import BytesIO
import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app.db import session
from app.main import create_app

CONFIG = Path(__file__).resolve().parents[2] / "apps" / "api" / "alembic.ini"
WRITE = {"X-Analyst-Write": "1"}
BASE = "/api/v1"


def test_account_permissions_theme_and_exports(monkeypatch, tmp_path):
    database = os.getenv("TEST_DATABASE_URL")
    if not database:
        pytest.skip("Set TEST_DATABASE_URL to test account data on PostgreSQL.")
    url = make_url(database)
    schema = f"account_test_{uuid4().hex}"
    engine = create_engine(url.update_query_dict({"options": f"-csearch_path={schema}"}))
    admin = create_engine(url)
    monkeypatch.setattr(session, "_engine", engine)
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "true")
    config = Config(str(CONFIG))
    try:
        with admin.begin() as connection:
            connection.execute(CreateSchema(schema))
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        with (
            TestClient(create_app(), base_url="https://testserver") as owner,
            TestClient(create_app(), base_url="https://testserver") as other,
            TestClient(create_app(), base_url="https://testserver") as guest,
        ):
            assert guest.get(f"{BASE}/account").json() == {"account": None}
            creds = {"email": "owner@example.test", "password": "fixture-password"}
            assert owner.post(f"{BASE}/account/register", json=creds).status_code == 403
            registration = owner.post(f"{BASE}/account/register", headers=WRITE, json=creds)
            assert registration.status_code == 201, registration.text
            cookie = registration.headers["set-cookie"].lower()
            assert all(flag in cookie for flag in ("httponly", "secure", "samesite=lax"))
            assert owner.put(f"{BASE}/account/appearance", headers=WRITE, json={"appearance": "dark"}).json()["account"]["appearance"] == "dark"
            assert owner.post(f"{BASE}/account/logout", headers=WRITE).status_code == 200
            assert owner.get(f"{BASE}/account").json() == {"account": None}
            assert owner.post(f"{BASE}/account/login", headers=WRITE, json=creds).json()["account"]["appearance"] == "dark"
            assert other.post(f"{BASE}/account/register", headers=WRITE, json={**creds, "email": "other@example.test"}).status_code == 201
            dashboard_id = str(uuid4())
            dashboard_path = f"{BASE}/dashboards/{dashboard_id}"
            draft = {
                "id": dashboard_id, "version": 1, "theme": "pastel", "measure": 0,
                "dataset": {"name": "orders.csv", "columns": ["Orders"], "rows": [["27"]]},
            }
            assert guest.put(dashboard_path, json=draft, headers=WRITE).status_code == 401
            saved = owner.put(dashboard_path, json=draft, headers=WRITE)
            assert saved.status_code == 200, saved.text
            assert owner.get(dashboard_path).json() == draft
            view = {
                "filter": "27", "sort": "descending", "sortColumn": 0, "layout": "stack",
                "charts": [{"kind": "bar", "measure": 0}],
            }
            extended = {**draft, "view": view}
            assert owner.put(dashboard_path, json=extended, headers={**WRITE, "X-Analyst-Account": "other@example.test"}).status_code == 409
            assert owner.get(dashboard_path).json() == draft
            assert owner.put(dashboard_path, json=extended, headers={**WRITE, "X-Analyst-Account": "owner%40example.test"}).status_code == 200
            assert owner.get(dashboard_path).json() == extended
            invalid = {**draft, "view": {**view, "charts": [{"kind": "line", "measure": 1}]}}
            assert owner.put(dashboard_path, json=invalid, headers=WRITE).status_code == 422
            assert owner.get(f"{BASE}/dashboards").json()[0]["theme"] == "pastel"
            assert other.get(f"{BASE}/dashboards").json() == []
            assert other.get(dashboard_path).status_code == 404
            assert other.delete(dashboard_path, headers=WRITE).status_code == 404
            assert owner.put(dashboard_path, json={**draft, "theme": "corporate"}, headers=WRITE).json()["theme"] == "corporate"
            assert owner.get(dashboard_path).json()["theme"] == "corporate"

            snapshot = BytesIO()
            Image.new("RGB", (300, 160), "#f1e2ff").save(snapshot, format="PNG")
            png = snapshot.getvalue()
            export_headers = {**WRITE, "Content-Type": "image/png"}
            for kind, signature in (("pdf", b"%PDF-"), ("html", b"<!doctype html>")):
                endpoint = f"{BASE}/dashboards/export/{kind}"
                assert guest.post(endpoint, headers=export_headers, content=png).status_code == 401
                response = owner.post(endpoint, headers=export_headers, content=png)
                assert response.status_code == 200, response.text[:200]
                assert response.content.startswith(signature)
                assert "attachment" in response.headers["content-disposition"]
                (tmp_path / f"dashboard.{kind}").write_bytes(response.content)
            assert owner.delete(dashboard_path, headers=WRITE).status_code == 204
            assert owner.get(dashboard_path).status_code == 404
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True, if_exists=True))
        admin.dispose()
