import csv
import io
import json
import os
from pathlib import Path
import subprocess
import sys
from zipfile import BadZipFile, ZipFile

from pydantic import ValidationError

from app.account_schemas import Contract, Dataset
from app.errors import ApiError

MIB = 1024 * 1024
MAX_ROWS = 3000
MAX_COLUMNS = 30
MAX_DATA_BYTES = 2 * MIB
DELIMITED = {".csv", ".tsv"}
FORMATS = DELIMITED | {".xls", ".xlsx", ".pdf"}
DELIMITERS = {",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe"}


class ImportResult(Contract):
    dataset: Dataset | None
    sheets: list[str]
    details: str


def invalid(message: str) -> ApiError:
    return ApiError(422, "invalid_file", message)


def as_dataset(filename: str, rows: list[list[str]]) -> Dataset:
    if len(rows) < 2:
        raise invalid("The file needs headers and at least one row of data.")
    try:
        columns = [value.strip() for value in rows[0]]
        dataset = Dataset(name=filename, columns=columns, rows=rows[1:])
    except ValidationError:
        raise invalid("Use unique headers, up to 30 columns and 3,000 rows, and cells up to 2,000 characters.") from None
    if len(dataset.model_dump_json().encode("utf-8")) > MAX_DATA_BYTES:
        raise invalid("The extracted dataset is larger than 2 MiB.")
    return dataset


def decode_text(raw: bytes) -> tuple[str, str]:
    try:
        if raw.startswith((b"\xff\xfe\x00\x00", b"\x00\x00\xfe\xff")):
            return raw.decode("utf-32"), "UTF-32"
        if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
            return raw.decode("utf-16"), "UTF-16"
        if b"\x00" in raw[:8192]:
            even = raw[:8192:2]
            odd = raw[1:8192:2]
            if odd.count(b"\x00") > len(odd) / 3 and not even.count(b"\x00"):
                return raw.decode("utf-16-le"), "UTF-16LE"
            if even.count(b"\x00") > len(even) / 3 and not odd.count(b"\x00"):
                return raw.decode("utf-16-be"), "UTF-16BE"
        try:
            return raw.decode("utf-8-sig"), "UTF-8"
        except UnicodeDecodeError:
            return raw.decode("cp1252"), "Windows-1252"
    except UnicodeDecodeError:
        raise invalid("The delimited file has an unsupported text encoding.") from None


def read_delimited(raw: bytes, filename: str, extension: str) -> ImportResult:
    body, encoding = decode_text(raw)
    if any(ord(char) < 32 and char not in "\t\n\r" for char in body):
        raise invalid("The selected file does not contain delimited text.")
    sample = "\n".join([line for line in body[:8192].splitlines() if line.strip()][:20])
    delimiter = "\t" if extension == ".tsv" else ","
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters="\t" if extension == ".tsv" else "".join(DELIMITERS)).delimiter
    except csv.Error:
        pass
    rows = []
    try:
        for row in csv.reader(io.StringIO(body, newline=""), delimiter=delimiter, strict=True):
            if any(cell.strip() for cell in row):
                rows.append(row)
            if len(rows) > MAX_ROWS + 1 or len(row) > MAX_COLUMNS:
                raise invalid("Files can contain up to 30 columns and 3,000 data rows.")
    except csv.Error:
        raise invalid("The delimited file contains invalid quoting or fields.") from None
    if rows and any(len(row) != len(rows[0]) for row in rows):
        raise invalid("Each row must have the same number of fields as the header.")
    return ImportResult(dataset=as_dataset(filename, rows), sheets=[], details=f"{encoding} · {DELIMITERS[delimiter]} delimiter")


def validate_workbook_archive(raw: bytes) -> None:
    try:
        with ZipFile(io.BytesIO(raw)) as archive:
            entries = archive.infolist()
            names = {entry.filename for entry in entries}
            if (
                len(entries) > 1000 or len(names) != len(entries)
                or sum(entry.file_size for entry in entries) > 32 * MIB
                or "[Content_Types].xml" not in names or "xl/workbook.xml" not in names
                or any(entry.flag_bits & 1 for entry in entries)
            ):
                raise invalid("Choose an unencrypted XLSX workbook that expands to no more than 32 MiB.")
    except BadZipFile:
        raise invalid("The file is not a readable XLSX workbook.") from None


def worksheet_dataset(filename: str, values) -> Dataset:
    rows = []
    width = 0
    for row in values:
        cells = ["" if value is None else str(value) for value in row]
        while cells and not cells[-1].strip():
            cells.pop()
        if not any(cell.strip() for cell in cells):
            continue
        width = max(width, len(cells))
        rows.append(cells)
        if width > MAX_COLUMNS or len(rows) > MAX_ROWS + 1:
            raise invalid("Worksheets can contain up to 30 columns and 3,000 data rows.")
    for row in rows:
        row.extend([""] * (width - len(row)))
    return as_dataset(filename, rows)


def worksheet_result(filename, names, selected, get_values) -> ImportResult:
    if not names or len(names) > 100:
        raise invalid("Choose a workbook with 1–100 worksheets.")
    if selected is not None and selected not in names:
        raise invalid("The selected worksheet is not present in this workbook.")
    sheet = selected if selected is not None else names[0]
    try:
        return ImportResult(dataset=worksheet_dataset(filename, get_values(sheet)), sheets=names, details=f"Worksheet: {sheet}")
    except ApiError as error:
        if selected is not None:
            raise
        return ImportResult(dataset=None, sheets=names, details=f"{sheet}: {error}")


def read_xlsx(raw: bytes, filename: str, selected: str | None) -> ImportResult:
    from openpyxl import load_workbook

    validate_workbook_archive(raw)
    workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)

    def values(name: str):
        sheet = workbook[name]
        if (sheet.max_row or 0) > MAX_ROWS + 1 or (sheet.max_column or 0) > MAX_COLUMNS:
            raise invalid("Worksheets can contain up to 30 columns and 3,000 data rows.")
        sheet.reset_dimensions()
        return sheet.iter_rows(max_row=MAX_ROWS + 2, values_only=True)

    try:
        return worksheet_result(filename, [sheet.title for sheet in workbook.worksheets], selected, values)
    finally:
        workbook.close()


def read_xls(raw: bytes, filename: str, selected: str | None) -> ImportResult:
    import xlrd

    if xlrd.inspect_format(content=raw) != "xls":
        raise invalid("The file is not a readable XLS workbook.")
    workbook = xlrd.open_workbook(file_contents=raw, on_demand=True, ragged_rows=True)

    def values(name: str):
        sheet = workbook.sheet_by_name(name)
        if sheet.nrows > MAX_ROWS + 1 or sheet.ncols > MAX_COLUMNS:
            raise invalid("Worksheets can contain up to 30 columns and 3,000 data rows.")
        for row in sheet.get_rows():
            yield [
                xlrd.xldate_as_datetime(cell.value, workbook.datemode).isoformat()
                if cell.ctype == xlrd.XL_CELL_DATE else
                bool(cell.value) if cell.ctype == xlrd.XL_CELL_BOOLEAN else
                xlrd.error_text_from_code.get(cell.value, "#ERROR!") if cell.ctype == xlrd.XL_CELL_ERROR else
                cell.value for cell in row
            ]

    try:
        return worksheet_result(filename, workbook.sheet_names(), selected, values)
    finally:
        workbook.release_resources()


def recognize_page(page) -> str:
    if any(width * height > 25_000_000 for width, height in (image["srcsize"] for image in page.images)):
        raise invalid("A scanned image exceeds 25 megapixels. Reduce its resolution before uploading.")
    image = page.to_image(resolution=150).original
    png = io.BytesIO()
    image.save(png, format="PNG")
    try:
        run = subprocess.run(
            [os.getenv("TESSERACT_CMD", "tesseract"), "stdin", "stdout", "-l", os.getenv("TESSERACT_LANG", "eng")],
            input=png.getvalue(), capture_output=True, timeout=5, check=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except FileNotFoundError:
        raise ApiError(503, "ocr_unavailable", "This PDF needs OCR. Tesseract is unavailable on the server.") from None
    except subprocess.TimeoutExpired:
        raise invalid("OCR took too long on a scanned page. Try a smaller or lower-resolution scan.") from None
    except subprocess.CalledProcessError:
        raise invalid("OCR could not read the scanned page. Check the server's OCR language setup.") from None
    return run.stdout.decode("utf-8", errors="replace")


def read_pdf(raw: bytes, filename: str) -> ImportResult:
    import pdfplumber

    if not raw.startswith(b"%PDF-"):
        raise invalid("The file does not have a valid PDF header.")
    text_rows = [["Page", "Text"]]
    scans = 0
    with pdfplumber.open(io.BytesIO(raw), laparams=None) as document:
        if len(document.pages) > 20:
            raise invalid("PDF files can contain up to 20 pages.")

        for number, page in enumerate(document.pages, start=1):
            if not (0 < page.width <= 1800 and 0 < page.height <= 1800):
                raise invalid("The PDF page dimensions exceed the import limit.")
            if len(page.chars) > 50_000:
                raise invalid("A PDF page contains too much text to import.")
            if len(page.edges) <= 1200:
                for table in page.extract_tables():
                    rows = [[(cell or "").strip() for cell in row] for row in table]
                    if not rows or len(rows[0]) < 2:
                        continue
                    try:
                        dataset = as_dataset(filename, rows)
                    except ApiError:
                        continue
                    return ImportResult(dataset=dataset, sheets=[], details=f"PDF table · page {number}")

        for number, page in enumerate(document.pages, start=1):
            page_text = page.extract_text() or ""
            if not page_text.strip() and page.images:
                scans += 1
                if scans > 3:
                    raise invalid("OCR supports up to three scanned pages per import. Split larger scans into separate files.")
                page_text = recognize_page(page)
            for line in page_text.splitlines():
                if line.strip():
                    text_rows.append([str(number), line.strip()])
                    if len(text_rows) > MAX_ROWS + 1:
                        raise invalid("The PDF contains more than 3,000 text lines.")
    if len(text_rows) == 1:
        raise invalid("No readable table or text was found in this PDF.")
    detail = f"PDF text · OCR on {scans} {'page' if scans == 1 else 'pages'}" if scans else "PDF text"
    return ImportResult(dataset=as_dataset(filename, text_rows), sheets=[], details=detail)


def parse_import(raw: bytes, filename: str, selected: str | None = None) -> ImportResult:
    extension = Path(filename).suffix.lower()
    if extension in DELIMITED:
        return read_delimited(raw, filename, extension)
    if extension == ".xlsx":
        return read_xlsx(raw, filename, selected)
    if extension == ".xls":
        return read_xls(raw, filename, selected)
    if extension == ".pdf":
        return read_pdf(raw, filename)
    raise ApiError(415, "unsupported_file", "Choose a CSV, TSV, XLS, XLSX or PDF file.")


def main() -> None:
    if sys.platform == "linux":
        import resource

        _, hard_limit = resource.getrlimit(resource.RLIMIT_AS)
        memory_limit = 512 * MIB
        if hard_limit != resource.RLIM_INFINITY:
            memory_limit = min(memory_limit, hard_limit)
        resource.setrlimit(resource.RLIMIT_AS, (memory_limit, hard_limit))
    metadata = json.loads(sys.stdin.buffer.readline(4096))
    raw = sys.stdin.buffer.read(8 * MIB + 1)
    try:
        result = parse_import(raw, metadata["filename"], metadata["sheet"])
        payload = result.model_dump_json(exclude_unset=True)
    except ApiError as error:
        payload = json.dumps({"status": error.status_code, "code": error.code, "message": str(error)})
    except Exception:
        payload = json.dumps({"status": 422, "code": "invalid_file", "message": "This file is corrupt, encrypted, or does not match the selected format."})
    sys.stdout.buffer.write(payload.encode("utf-8"))


if __name__ == "__main__":
    main()
