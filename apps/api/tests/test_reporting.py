from html import escape

from fastapi.testclient import TestClient

from app.main import app
from app.reporting import build_report, render_report


def test_report_uses_only_supplied_evidence_and_limits():
    result = build_report({"title": "Quarterly", "evidence": [
        {"id": "kpi_total", "label": "Total", "detail": "$125,000"},
        {"id": "trend", "label": "Trend", "detail": "Up 8.4%"},
    ], "limitations": ["Only Q1 is available."], "sectionIds": ["kpi_total"]}, "executive")
    assert "Total: $125,000 [kpi_total]" in result["sections"][1]["items"]
    assert all("Trend:" not in item for item in result["sections"][1]["items"])
    assert "Only Q1 is available." in result["sections"][2]["items"]


def test_html_export_escapes_content_and_pdf_is_rendered():
    result = build_report({"title": "Sales <summary>", "evidence": [
        {"id": "total", "label": "Revenue", "detail": "$3,400"},
    ], "limitations": [], "sectionIds": None}, "kpi")
    html, content_type = render_report(result, "html")
    assert content_type == "text/html"
    assert b"Sales &lt;summary&gt;" in html
    assert b"$3,400" in html
    pdf, content_type = render_report(result, "pdf")
    assert content_type == "application/pdf"
    assert pdf.startswith(b"%PDF")


def test_report_endpoints_require_authentication():
    client = TestClient(app)
    response = client.get("/api/v1/reports")
    assert response.status_code == 401


def test_preview_rejects_ai_commentary_without_evidence_reference():
    client = TestClient(app)
    response = client.post("/api/v1/reports/preview", headers={"X-Analyst-Write": "1"}, json={
        "type": "executive",
        "evidence": [{"id": "revenue", "label": "Revenue", "detail": "$10"}],
        "commentary": {"insights": [{"text": "Unsupported assertion", "evidenceIds": ["missing"]}], "recommendations": []},
    })
    assert response.status_code == 422
