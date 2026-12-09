"""Deterministic report evidence and visualization artifacts from saved data."""

from collections import defaultdict
from datetime import date, datetime
import math
import re

NUMBER_RE = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\Z", re.IGNORECASE)
DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+-]+Z?)?\Z")


def _number(value: object) -> float | None:
    text = str(value or "").strip()
    if not NUMBER_RE.fullmatch(text):
        return None
    try:
        result = float(text)
    except (ValueError, OverflowError):
        return None
    return result if math.isfinite(result) else None


def _fmt(value: float) -> str:
    return format(value, ".8g")


def _safe_sum(values: list[float]) -> float | None:
    try:
        result = math.fsum(values)
    except (OverflowError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _as_month(value: object) -> str | None:
    text = str(value or "").strip()
    if not DATE_RE.fullmatch(text):
        return None
    try:
        if "T" in text or " " in text:
            stamp = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return stamp.strftime("%Y-%m")
        return date.fromisoformat(text[:10]).strftime("%Y-%m")
    except ValueError:
        return None


def _semantic_role(source: dict, index: int) -> str | None:
    semantic = source.get("semantic")
    fields = semantic.get("fields", []) if isinstance(semantic, dict) else []
    if index < len(fields) and isinstance(fields[index], dict):
        role = fields[index].get("role")
        return role.lower() if isinstance(role, str) else None
    return None


def _find_date_column(source: dict, columns: list[str], rows: list[list[str]]) -> int | None:
    for index in range(len(columns)):
        semantic = source.get("semantic")
        fields = semantic.get("fields", []) if isinstance(semantic, dict) else []
        kind = fields[index].get("kind", "").lower() if index < len(fields) and isinstance(fields[index], dict) else ""
        if kind in {"date", "datetime", "timestamp"}:
            if any(_as_month(row[index] if index < len(row) else "") for row in rows):
                return index
    candidates: list[tuple[float, int]] = []
    for index in range(len(columns)):
        present = [row[index] for row in rows if index < len(row) and str(row[index]).strip()]
        if not present:
            continue
        parsed = sum(_as_month(value) is not None for value in present)
        ratio = parsed / len(present)
        if ratio >= 0.8:
            candidates.append((ratio, index))
    return max(candidates, default=(0.0, None), key=lambda item: (item[0], -item[1] if item[1] is not None else 0))[1]


def _find_category_column(source: dict, columns: list[str], rows: list[list[str]], date_index: int | None) -> int | None:
    candidates: list[tuple[int, int, float]] = []
    row_count = len(rows)
    if not row_count:
        return None
    for index in range(len(columns)):
        if index == date_index:
            continue
        populated = [str(row[index]).strip() for row in rows if index < len(row) and str(row[index]).strip()]
        unique = len(set(populated))
        if unique < 2 or unique > min(50, max(2, int(row_count * 0.4))):
            continue
        # Prefer a corrected semantic dimension, then the lowest-cardinality useful field.
        semantic_rank = 0 if _semantic_role(source, index) == "dimension" else 1
        candidates.append((semantic_rank, unique, index))
    return min(candidates, default=(0, 0, None), key=lambda item: (item[0], item[1], item[2]))[2]


def _dataset_artifacts(source: dict, position: int):
    dataset_id = str(source["id"])
    name = str(source["name"])[:160]
    columns = [str(column) for column in source["columns"][:30]]
    rows = source["rows"]
    rows = [list(row[:len(columns)]) for row in rows]
    prefix = f"S{position}"
    evidence: list[dict] = [{
        "id": f"{prefix}-profile",
        "label": f"{name} · Dataset scope"[:160],
        "detail": f"Calculated from {len(rows)} saved rows and {len(columns)} fields in dataset {dataset_id}.",
    }]
    numeric: list[tuple[int, list[float]]] = []
    for index, column in enumerate(columns):
        values = [_number(row[index] if index < len(row) else None) for row in rows]
        values = [value for value in values if value is not None]
        if values:
            numeric.append((index, values))

    table_rows: list[list[object]] = []
    for index, values in numeric[:24]:
        total = _safe_sum(values)
        if total is None:
            continue
        average = total / len(values)
        if not math.isfinite(average):
            continue
        table_rows.append([columns[index], len(values), total, average, min(values), max(values)])
        evidence.append({
            "id": f"{prefix}-measure-{index}",
            "label": f"{name} · {columns[index]}"[:160],
            "detail": (f"Numeric observations: {len(values)} of {len(rows)} rows. Sum: {_fmt(total)}. "
                       f"Average: {_fmt(average)}. Minimum: {_fmt(min(values))}. Maximum: {_fmt(max(values))}."),
        })

    tables = []
    if table_rows:
        tables.append({
            "id": f"{prefix}-summary",
            "title": f"{name} · Numeric summary"[:160],
            "columns": ["Measure", "Observations", "Sum", "Average", "Minimum", "Maximum"],
            "rows": table_rows[:25],
        })
    elif columns:
        # A count table remains informative when a dataset contains no numeric measures.
        category_index = _find_category_column(source, columns, rows, None)
        if category_index is not None:
            counts: dict[str, int] = defaultdict(int)
            for row in rows:
                value = str(row[category_index]).strip() if category_index < len(row) else ""
                if value:
                    counts[value] += 1
            table_rows = [[label, count] for label, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:25]]
            tables.append({"id": f"{prefix}-summary", "title": f"{name} · Category counts"[:160],
                           "columns": [columns[category_index], "Records"], "rows": table_rows})

    charts: list[dict] = []
    date_index = _find_date_column(source, columns, rows)
    if numeric and date_index is not None:
        measure_index, _ = numeric[0]
        grouped: dict[str, list[float]] = defaultdict(list)
        for row in rows:
            if measure_index >= len(row) or date_index >= len(row):
                continue
            month = _as_month(row[date_index])
            value = _number(row[measure_index])
            if month is not None and value is not None:
                grouped[month].append(value)
        points = [(month, _safe_sum(values)) for month, values in sorted(grouped.items())]
        points = [(month, value) for month, value in points if value is not None]
        if len(points) >= 2:
            points = points[-12:]
            charts.append({"id": f"{prefix}-chart-date-{date_index}-{measure_index}",
                           "title": f"Monthly {columns[measure_index]} total"[:160], "kind": "line",
                           "labels": [month for month, _ in points], "values": [value for _, value in points]})

    category_index = _find_category_column(source, columns, rows, date_index)
    if len(charts) < 1 and numeric and category_index is not None:
        measure_index, _ = numeric[0]
        grouped: dict[str, list[float]] = defaultdict(list)
        for row in rows:
            if category_index >= len(row) or measure_index >= len(row):
                continue
            category = str(row[category_index]).strip()
            value = _number(row[measure_index])
            if category and value is not None:
                grouped[category].append(value)
        points = [(label, _safe_sum(values)) for label, values in grouped.items()]
        points = [(label, value) for label, value in points if value is not None]
        points.sort(key=lambda item: (-item[1], item[0]))
        points = points[:12]
        if len(points) >= 2:
            charts.append({"id": f"{prefix}-chart-category-{category_index}-{measure_index}",
                           "title": f"{columns[measure_index]} total by {columns[category_index]}"[:160],
                           "kind": "bar", "labels": [label[:120] for label, _ in points],
                           "values": [value for _, value in points]})

    return evidence[:24], charts[:4], tables[:25]


def build_dataset_artifacts(sources: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    """Summarize up to five authorized saved datasets without exporting source rows."""
    evidence: list[dict] = []
    charts: list[dict] = []
    tables: list[dict] = []
    for position, source in enumerate(sources[:5], start=1):
        source_evidence, source_charts, source_tables = _dataset_artifacts(source, position)
        remaining = 24 - len(evidence)
        evidence.extend(source_evidence[:remaining])
        if len(charts) < 4:
            charts.extend(source_charts[:4 - len(charts)])
        tables.extend(source_tables[:25 - len(tables)])
    return evidence[:24], charts[:4], tables[:25]
