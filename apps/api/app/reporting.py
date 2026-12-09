from datetime import UTC, datetime
from html import escape
from io import BytesIO
import math
from typing import Literal

from reportlab.graphics.shapes import Drawing, Line, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.errors import ApiError

ReportType = Literal["executive", "performance", "kpi", "trend", "anomaly", "forecast", "custom"]
MAX_CHARTS = 4
MAX_TABLES = 25
MAX_CHART_POINTS = 12
MAX_ARTIFACT_CELL = 500


def _safe_charts(items: object) -> list[dict]:
    if not isinstance(items, list):
        return []
    charts = []
    for item in items[:MAX_CHARTS]:
        if not isinstance(item, dict) or item.get("kind") not in {"bar", "line"}:
            continue
        labels, values = item.get("labels"), item.get("values")
        if not isinstance(labels, list) or not isinstance(values, list) or not 2 <= len(labels) <= MAX_CHART_POINTS or len(labels) != len(values):
            continue
        try:
            numeric = [float(value) for value in values]
        except (TypeError, ValueError, OverflowError):
            continue
        if not all(math.isfinite(value) and abs(value) <= 1e15 for value in numeric):
            continue
        charts.append({"id": str(item.get("id", "chart"))[:80], "title": str(item.get("title", "Chart"))[:160],
                       "kind": item["kind"], "labels": [str(value)[:120] for value in labels], "values": numeric})
    return charts


def _safe_tables(items: object) -> list[dict]:
    if not isinstance(items, list):
        return []
    tables = []
    for item in items[:MAX_TABLES]:
        if not isinstance(item, dict):
            continue
        columns, rows = item.get("columns"), item.get("rows")
        if not isinstance(columns, list) or not 1 <= len(columns) <= 8 or not isinstance(rows, list):
            continue
        normalized_rows = []
        for row in rows[:25]:
            if not isinstance(row, list) or len(row) != len(columns):
                continue
            cells = []
            for value in row:
                if value is None or isinstance(value, (str, int, float)) and not isinstance(value, bool):
                    if isinstance(value, float) and not math.isfinite(value):
                        value = None
                    cells.append(value if not isinstance(value, str) else value[:MAX_ARTIFACT_CELL])
                else:
                    cells.append(str(value)[:MAX_ARTIFACT_CELL])
            normalized_rows.append(cells)
        tables.append({"id": str(item.get("id", "table"))[:80], "title": str(item.get("title", "Table"))[:160],
                       "columns": [str(value)[:100] for value in columns], "rows": normalized_rows})
    return tables


def _html_chart(chart: dict) -> str:
    width, height = 760, 300
    left, right, top, bottom = 55.0, 20.0, 25.0, 65.0
    plot_width, plot_height = width - left - right, height - top - bottom
    values = chart["values"]
    low, high = min(0.0, min(values)), max(0.0, max(values))
    if high == low:
        high = low + 1.0
    def y(value: float) -> float:
        return top + (high - value) / (high - low) * plot_height
    baseline = y(0.0)
    svg = [f'<svg class="report-chart" role="img" aria-label="{escape(chart["title"], quote=True)}" viewBox="0 0 {width} {height}" xmlns="http://www.w3.org/2000/svg">',
           f'<line x1="{left}" y1="{top}" x2="{left}" y2="{height-bottom}" stroke="#667085"/>',
           f'<line x1="{left}" y1="{baseline:.2f}" x2="{width-right}" y2="{baseline:.2f}" stroke="#667085"/>']
    count = len(values)
    step = plot_width / count
    points = []
    for index, value in enumerate(values):
        x = left + step * (index + 0.5)
        value_y = y(value)
        if chart["kind"] == "bar":
            bar_top = min(baseline, value_y)
            bar_height = max(1.0, abs(baseline - value_y))
            svg.append(f'<rect x="{x-step*.28:.2f}" y="{bar_top:.2f}" width="{step*.56:.2f}" height="{bar_height:.2f}" fill="#2878c8"/>')
        else:
            points.append((x, value_y))
        label = escape(chart["labels"][index][:18])
        svg.append(f'<text x="{x:.2f}" y="{height-39}" text-anchor="middle" font-size="11">{label}</text>')
        svg.append(f'<text x="{x:.2f}" y="{max(14, value_y-7):.2f}" text-anchor="middle" font-size="10">{value:.5g}</text>')
    if chart["kind"] == "line":
        if len(points) > 1:
            coords = " ".join(f"{x:.2f},{value_y:.2f}" for x, value_y in points)
            svg.append(f'<polyline points="{coords}" fill="none" stroke="#2878c8" stroke-width="3"/>')
        svg.extend(f'<circle cx="{x:.2f}" cy="{value_y:.2f}" r="4" fill="#2878c8"/>' for x, value_y in points)
    svg.append("</svg>")
    return "".join(svg)


def _pdf_chart(chart: dict) -> Drawing:
    drawing = Drawing(500, 240)
    left, right, top, bottom = 48.0, 10.0, 20.0, 50.0
    plot_width, plot_height = 500 - left - right, 240 - top - bottom
    values = chart["values"]
    low, high = min(0.0, min(values)), max(0.0, max(values))
    if high == low:
        high = low + 1.0
    def y(value: float) -> float:
        return bottom + (value - low) / (high - low) * plot_height
    baseline = y(0.0)
    drawing.add(Line(left, bottom, left, 240-top, strokeColor=colors.grey))
    drawing.add(Line(left, baseline, 500-right, baseline, strokeColor=colors.grey))
    step = plot_width / len(values)
    points = []
    for index, value in enumerate(values):
        x = left + step * (index + 0.5)
        value_y = y(value)
        if chart["kind"] == "bar":
            drawing.add(Rect(x-step*.28, min(baseline, value_y), step*.56, max(1, abs(baseline-value_y)),
                             fillColor=colors.HexColor("#2878c8"), strokeColor=None))
        else:
            points.append((x, value_y))
        drawing.add(String(x, 26, chart["labels"][index][:14], textAnchor="middle", fontName="Helvetica", fontSize=7))
        drawing.add(String(x, min(220, max(42, value_y+6)), f"{value:.4g}", textAnchor="middle", fontName="Helvetica", fontSize=7))
    if chart["kind"] == "line":
        for (x1, y1), (x2, y2) in zip(points, points[1:]):
            drawing.add(Line(x1, y1, x2, y2, strokeColor=colors.HexColor("#2878c8"), strokeWidth=2))
        for x, value_y in points:
            drawing.add(Rect(x-2, value_y-2, 4, 4, fillColor=colors.HexColor("#2878c8"), strokeColor=None))
    return drawing


def _html_table(table: dict) -> str:
    header = "".join(f"<th scope='col'>{escape(str(value))}</th>" for value in table["columns"])
    body = "".join("<tr>" + "".join(f"<td>{escape('' if value is None else str(value))}</td>" for value in row) + "</tr>"
                   for row in table["rows"])
    return f"<table><caption>{escape(table['title'])}</caption><thead><tr>{header}</tr></thead><tbody>{body}</tbody></table>"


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
        charts = _safe_charts(report.get("charts"))
        tables = _safe_tables(report.get("tables"))
        if charts:
            content.append("<section><h2>Charts</h2>")
            for chart in charts:
                content.extend([f"<h3>{escape(chart['title'])}</h3>", _html_chart(chart)])
            content.append("</section>")
        if tables:
            content.append("<section><h2>Tables</h2>")
            content.extend(_html_table(table) for table in tables)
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
    for chart in _safe_charts(report.get("charts")):
        story.append(Paragraph(escape(chart["title"]), styles["Heading2"]))
        story.append(_pdf_chart(chart))
        story.append(Spacer(1, 10))
    for table in _safe_tables(report.get("tables")):
        story.append(Paragraph(escape(table["title"]), styles["Heading2"]))
        data = [[Paragraph(escape(str(value)), styles["BodyText"]) for value in table["columns"]]]
        data.extend([[Paragraph(escape("" if value is None else str(value)), styles["BodyText"]) for value in row]
                     for row in table["rows"]])
        rendered_table = Table(data, repeatRows=1, hAlign="LEFT")
        rendered_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e8eef5")),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#c5ccd5")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.extend([rendered_table, Spacer(1, 10)])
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
    return {"title": title, "reportType": report_type, "createdAt": datetime.now(UTC).isoformat(),
            "sections": sections, "evidence": evidence,
            "charts": _safe_charts(request.get("charts")), "tables": _safe_tables(request.get("tables"))}
