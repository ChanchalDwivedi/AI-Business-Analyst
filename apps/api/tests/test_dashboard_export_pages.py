from io import BytesIO
from uuid import uuid4

import pdfplumber
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.routes.account import require_account_id


def png(size, color):
    with Image.new("RGB", size, color) as image, BytesIO() as output:
        image.save(output, format="PNG")
        return output.getvalue()


def test_export_pages_auth_order_and_legacy_png():
    app = create_app()
    headers = {"X-Analyst-Write": "1"}
    first = png((120, 80), "navy")
    second = png((100, 120), "white")
    files = [
        ("pages", ("summary.png", first, "image/png")),
        ("titles", (None, "Overview")),
        ("pages", ("trends.png", second, "image/png")),
        ("titles", (None, '<script>alert("x")</script>')),
    ]
    with TestClient(app) as client:
        pdf_url = "/api/v1/dashboards/export/pdf"
        html_url = "/api/v1/dashboards/export/html"
        assert client.post(pdf_url, headers=headers, files=files).status_code == 401
        assert client.post(html_url, headers=headers, files=files).status_code == 401
        app.dependency_overrides[require_account_id] = uuid4
        assert client.post(pdf_url, files=files).status_code == 403
        pdf = client.post(pdf_url, headers=headers, files=files)
        assert pdf.status_code == 200
        with pdfplumber.open(BytesIO(pdf.content)) as document:
            assert [(page.width, page.height) for page in document.pages] == [(720, 480), (720, 864)]
        html = client.post(html_url, headers=headers, files=files)
        assert html.status_code == 200
        assert html.text.count("data:image/png;base64,") == 2
        assert html.text.index("Overview") < html.text.index("&lt;script&gt;")
        assert "<script>" not in html.text
        assert "sandbox" in html.headers["Content-Security-Policy"]
        assert client.post(pdf_url, headers=headers, files=files[:-1]).status_code == 422
        single = client.post(pdf_url, headers={**headers, "Content-Type": "image/png"}, content=first)
        assert single.status_code == 200
        with pdfplumber.open(BytesIO(single.content)) as document:
            assert len(document.pages) == 1
