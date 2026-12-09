import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app.db import session
from app.main import create_app

CONFIG = Path(__file__).resolve().parents[2] / "apps" / "api" / "alembic.ini"
WRITE = {"X-Analyst-Write": "1"}
BASE = "/api/v1"
WORKSPACES = f"{BASE}/workspaces"


@pytest.fixture
def workspace_clients(monkeypatch):
    database = os.getenv("TEST_DATABASE_URL")
    if not database:
        pytest.skip("Set TEST_DATABASE_URL to test workspace permissions on PostgreSQL.")
    url = make_url(database)
    schema = f"workspace_test_{uuid4().hex}"
    engine = create_engine(url.update_query_dict({"options": f"-csearch_path={schema}"}))
    admin = create_engine(url)
    monkeypatch.setattr(session, "_engine", engine)
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "true")
    try:
        with admin.begin() as connection:
            connection.execute(CreateSchema(schema))
        with engine.begin() as connection:
            config = Config(str(CONFIG))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        app = create_app()
        with ExitStack() as stack:
            clients = {
                role: stack.enter_context(TestClient(app, base_url="https://testserver"))
                for role in ("admin", "editor", "viewer", "outsider", "guest")
            }
            for role, client in clients.items():
                if role != "guest":
                    response = client.post(
                        f"{BASE}/account/register", headers=WRITE,
                        json={"email": f"{role}@example.test", "password": "fixture-password"},
                    )
                    assert response.status_code == 201, response.text
            yield clients
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True, if_exists=True))
        admin.dispose()


def create_workspace(client: TestClient, name: str) -> str:
    created = client.post(WORKSPACES, json={"name": name}, headers=WRITE)
    assert created.status_code == 201, created.text
    assert created.json() == {"id": created.json()["id"], "name": name, "role": "admin"}
    return f"{WORKSPACES}/{created.json()['id']}"


def test_workspace_members_and_scoped_dashboards(workspace_clients):
    admin, editor, viewer, outsider, guest = (
        workspace_clients[role] for role in ("admin", "editor", "viewer", "outsider", "guest")
    )
    assert guest.get(WORKSPACES).status_code == 401
    assert admin.post(WORKSPACES, json={"name": "Sales"}).status_code == 403
    workspace = create_workspace(admin, "Sales")
    second_workspace = create_workspace(admin, "Finance")
    members = f"{workspace}/members"
    assert outsider.get(WORKSPACES).json() == []
    assert outsider.get(members).status_code == 404

    for role in ("editor", "viewer"):
        saved = admin.put(members, json={"email": f"{role}@EXAMPLE.TEST", "role": role}, headers=WRITE)
        assert saved.status_code == 204, saved.text
    assert viewer.get(WORKSPACES).json() == [{"id": workspace.rsplit("/", 1)[-1], "name": "Sales", "role": "viewer"}]
    assert viewer.get(members).json() == [
        {"email": "admin@example.test", "role": "admin"},
        {"email": "editor@example.test", "role": "editor"},
        {"email": "viewer@example.test", "role": "viewer"},
    ]
    assert viewer.put(workspace, json={"name": "Denied"}, headers=WRITE).status_code == 403
    assert editor.put(members, json={"email": "editor@example.test", "role": "admin"}, headers=WRITE).status_code == 403
    assert outsider.put(members, json={"email": "outsider@example.test", "role": "admin"}, headers=WRITE).status_code == 404
    assert admin.put(workspace, json={"name": "Sales reports"}, headers=WRITE).json()["name"] == "Sales reports"
    assert admin.put(members, json={"email": "admin@example.test", "role": "viewer"}, headers=WRITE).json()["error"]["code"] == "last_admin"

    dashboard_id = str(uuid4())
    dashboard = f"{workspace}/dashboards/{dashboard_id}"
    draft = {
        "version": 1, "id": dashboard_id, "theme": "minimal", "measure": 0,
        "dataset": {"name": "sales.csv", "columns": ["Orders"], "rows": [["12"]]},
    }
    assert viewer.put(dashboard, json=draft, headers=WRITE).status_code == 403
    assert editor.put(dashboard, json={**draft, "id": str(uuid4())}, headers=WRITE).status_code == 422
    saved = editor.put(dashboard, json=draft, headers=WRITE)
    assert saved.status_code == 200, saved.text
    assert saved.json() == {"id": dashboard_id, "name": "sales.csv", "theme": "minimal", "row_count": 1}
    assert viewer.get(dashboard).json() == draft
    assert viewer.get(f"{workspace}/dashboards").json() == [saved.json()]
    assert outsider.get(dashboard).status_code == 404
    assert admin.get(f"{second_workspace}/dashboards/{dashboard_id}").status_code == 404
    assert admin.get(f"{BASE}/dashboards/{dashboard_id}").status_code == 404
    assert editor.delete(dashboard, headers=WRITE).status_code == 403

    removed_viewer = admin.request("DELETE", members, headers=WRITE, json={"email": "viewer@example.test"})
    assert removed_viewer.status_code == 204, removed_viewer.text
    assert viewer.get(dashboard).status_code == 404
    assert admin.delete(dashboard, headers=WRITE).status_code == 204
    assert editor.get(dashboard).status_code == 404


def test_concurrent_admin_demotions_keep_one_admin(workspace_clients):
    admin = workspace_clients["admin"]
    editor = workspace_clients["editor"]
    members = f"{create_workspace(admin, 'Operations')}/members"
    promoted = admin.put(members, headers=WRITE, json={"email": "editor@example.test", "role": "admin"})
    assert promoted.status_code == 204, promoted.text

    def demote(client: TestClient, email: str):
        return client.put(members, headers=WRITE, json={"email": email, "role": "viewer"})

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = [
            executor.submit(demote, admin, "admin@example.test"),
            executor.submit(demote, editor, "editor@example.test"),
        ]
        responses = [result.result() for result in results]
    assert sorted(response.status_code for response in responses) == [204, 409]
    rejected = next(response for response in responses if response.status_code == 409)
    assert rejected.json()["error"]["code"] == "last_admin"
    assert [member["role"] for member in admin.get(members).json()].count("admin") == 1
