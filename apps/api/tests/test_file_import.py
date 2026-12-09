from io import BytesIO
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi.testclient import TestClient
from openpyxl import Workbook
from PIL import Image
import pytest
from reportlab.lib.colors import black
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle
import xlwt

from app.file_import import read_pdf
from app.main import app

ENDPOINT = "/api/v1/imports"
WRITE = {"X-Analyst-Write": "1", "Content-Type": "application/octet-stream"}


def upload(filename, raw, **params):
    with TestClient(app) as client:
        return client.post(ENDPOINT, params={"filename": filename, **params}, headers=WRITE, content=raw)


@pytest.mark.parametrize(
    ("filename", "data", "encoding", "delimiter"),
    [
        ("data.csv", "Name;Total\nCafé;12".encode("cp1252"), "Windows-1252", "semicolon"),
        ("data.csv", "Name|Total\nCafé|12".encode("utf-16"), "UTF-16", "pipe"),
        ("data.csv", "Name,Total\nCafé,12".encode("utf-16-le"), "UTF-16LE", "comma"),
        ("data.tsv", "Name\tTotal\nCafé\t12".encode(), "UTF-8", "tab"),
    ],
)
def test_delimiter_and_encoding(filename, data, encoding, delimiter):
    response = upload(filename, data)
    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "dataset": {"name": filename, "columns": ["Name", "Total"], "rows": [["Café", "12"]]},
        "details": f"{encoding} · {delimiter} delimiter", "sheets": [],
    }


def test_upload_validation_and_browser_guard():
    with TestClient(app) as client:
        assert client.post(ENDPOINT, params={"filename": "data.csv"}, content=b"A\n1").status_code == 403
    assert upload("data.exe", b"123").status_code == 415
    assert upload("data.csv", b"").status_code == 422
    assert upload("data.csv", b"A\n" + b"a" * (1024 * 1024)).status_code == 413
    assert upload("data.csv", b"A,B\n1,2,3").status_code == 422
    assert upload("data.csv", b"A,B\n1,2", sheet="Sheet1").status_code == 422
    assert upload("data.pdf", b"x").status_code == 422


def test_xlsx_sheet_selection_and_empty_default_sheet():
    workbook = Workbook()
    workbook.active.title = "Blank"
    sheet = workbook.create_sheet("Sales")
    sheet.append(["Region", "Value"])
    sheet.append(["North", 14])
    payload = BytesIO()
    workbook.save(payload)
    raw = payload.getvalue()
    default = upload("book.xlsx", raw)
    assert default.status_code == 200, default.text
    assert default.json()["dataset"] is None
    assert default.json()["sheets"] == ["Blank", "Sales"]
    selected = upload("book.xlsx", raw, sheet="Sales")
    assert selected.status_code == 200, selected.text
    assert selected.json()["dataset"]["rows"] == [["North", "14"]]
    assert upload("book.xlsx", raw, sheet="Missing").status_code == 422


def test_oversized_xlsx_expansion():
    payload = BytesIO()
    with ZipFile(payload, mode="w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "")
        archive.writestr("xl/workbook.xml", "")
        archive.writestr("xl/oversized.xml", b"x" * (32 * 1024 * 1024 + 1))
    response = upload("book.xlsx", payload.getvalue())
    assert response.status_code == 422
    assert "32 MiB" in response.json()["error"]["message"]


def test_legacy_xls():
    workbook = xlwt.Workbook()
    sheet = workbook.add_sheet("Operations")
    for row, values in enumerate([["Site", "Count"], ["Bengaluru", 42]]):
        for column, value in enumerate(values):
            sheet.write(row, column, value)
    payload = BytesIO()
    workbook.save(payload)
    response = upload("legacy.xls", payload.getvalue(), sheet="Operations")
    assert response.status_code == 200, response.text
    assert response.json()["dataset"]["rows"] == [["Bengaluru", "42.0"]]


def make_pdf(draw):
    payload = BytesIO()
    canvas = Canvas(payload)
    draw(canvas)
    canvas.showPage()
    canvas.save()
    return payload.getvalue()


def test_pdf_text_and_table():
    text = upload("note.pdf", make_pdf(lambda canvas: canvas.drawString(100, 700, "Quarterly summary")))
    assert text.status_code == 200, text.text
    assert text.json()["dataset"]["rows"] == [["1", "Quarterly summary"]]

    def draw_table(canvas):
        table = Table([["Team", "Orders"], ["North", "10"]], colWidths=[90, 90])
        table.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 1, black)]))
        table.wrapOn(canvas, 180, 100)
        table.drawOn(canvas, 100, 650)

    result = upload("table.pdf", make_pdf(draw_table))
    assert result.status_code == 200, result.text
    assert result.json()["dataset"]["columns"] == ["Team", "Orders"]
    assert result.json()["dataset"]["rows"] == [["North", "10"]]


def test_scanned_pdf_calls_tesseract_with_rendered_image(monkeypatch):
    def recognize(command, *, input, capture_output, timeout, check, **kwargs):
        assert command[1:4] == ["stdin", "stdout", "-l"]
        assert input.startswith(b"\x89PNG")
        assert timeout == 5 and capture_output and check
        return subprocess.CompletedProcess(command, 0, stdout=b"Recognized text\n")

    monkeypatch.setattr(subprocess, "run", recognize)
    image = Image.new("RGB", (100, 100), "white")
    result = read_pdf(make_pdf(lambda canvas: canvas.drawInlineImage(image, 80, 80)), "scan.pdf")
    assert result.details == "PDF text · OCR on 1 page"
    assert result.dataset.rows == [["1", "Recognized text"]]
