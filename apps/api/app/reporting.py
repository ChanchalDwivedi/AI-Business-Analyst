from datetime import UTC, datetime
from html import escape
from io import BytesIO
from typing import Literal

from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from app.errors import ApiError

ReportType = Literal["executive", "performance", "kpi", "trend", "anomaly", "forecast", "custom"]


def render_report(report: dict, export_format: Literal["pdf", "html"]) -> tuple[bytes, str]:
    title = escape(report["title"])
    sections = report["sections"]
    if export_format == "html":
        content = ["<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>", title,
                   "</title><style>body{font:16px/1.55 system-ui;max-width:900px;margin:3rem auto;padding:0 1rem;color:#202124}section{margin:2rem 0}li{margin:.5rem 0}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:.5rem;text-align:left}</style><main><h1>", title, "</h1>"]
        for section in sections:
            content.extend(["<section><h2>", escape(section["title"]), "</h2>"])
            if section.get("body"):
                content.extend(["<p>", escape(section["body"]), "</p>"])
            if section.get("items"):
                content.append("<ul>")
                content.extend(f"<li>{escape(item)}</li>" for item in section["items"])
                content.append("</ul>")
            content.append("</section>")
        content.append(f"<footer>Generated {escape(report['createdAt'])}. All figures reference supplied analytical evidence.</footer></main></html>")
        return "".join(content).encode(), "text/html"

    output = BytesIO()
    document = SimpleDocTemplate(output, pagesize=letter, title=report["title"])
    styles = getSampleStyleSheet()
    story = [Paragraph(title, styles["Title"]), Paragraph(escape(report["reportType"].title()) + " report", styles["Normal"]), Spacer(1, 18)]
    for section in sections:
        story.append(Paragraph(escape(section["title"]), styles["Heading2"]))
        if section.get("body"):
            story.append(Paragraph(escape(section["body"]), styles["BodyText"]))
        story.extend(Paragraph("• " + escape(item), styles["BodyText"]) for item in section.get("items", []))
        story.append(Spacer(1, 10))
    story.append(Paragraph("Generated " + escape(report["createdAt"]) + ". Figures are grounded in supplied analytical evidence.", styles["Italic"]))
    document.build(story)
    return output.getvalue(), "application/pdf"


def build_report(request: dict, report_type: ReportType, ai_commentary: dict | None = None) -> dict:
    evidence = request["evidence"]
    if not evidence:
        raise ApiError(422, "evidence_required", "Add calculated analytical evidence before generating a report.")
    title = request.get("title") or f"{report_type.title()} report"
    sections = []
    intro = {
        "executive": "Summary of the supplied analytical findings and evidence-backed recommendations.",
        "performance": "Business performance observations calculated from the selected dataset.",
        "kpi": "KPI values and calculation evidence supplied for this report.",
        "trend": "Time-based patterns and comparisons calculated from the selected dataset.",
        "anomaly": "Anomaly and outlier evidence identified by the selected analysis.",
        "forecast": "Forecast estimates and their limitations as calculated by the selected analysis.",
        "custom": "Selected report sections based on the supplied evidence.",
    }[report_type]
    sections.append({"title": "Overview", "body": intro, "items": []})
    wanted = request.get("sectionIds")
    sections.append({"title": "Findings", "body": "", "items": [f"{item['label']}: {item['detail']} [{item['id']}]" for item in evidence if wanted is None or item["id"] in wanted]})
    limitations = request.get("limitations", [])
    if limitations:
        sections.append({"title": "Uncertainty and limitations", "body": "", "items": limitations})
    if ai_commentary:
        for kind, heading in (("insights", "AI insights"), ("recommendations", "Recommendations to review")):
            values = ai_commentary.get(kind, [])
            if values:
                sections.append({"title": heading, "body": "Each item cites supporting evidence.", "items": [f"{item['text']} [{', '.join(item['evidenceIds'])}]" for item in values]})
    return {"title": title, "reportType": report_type, "createdAt": datetime.now(UTC).isoformat(), "sections": sections, "evidence": evidence}
