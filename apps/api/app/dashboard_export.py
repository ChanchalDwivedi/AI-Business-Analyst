from base64 import b64encode
from io import BytesIO
from typing import Literal

from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.errors import ApiError


def render_dashboard_export(png: bytes, export_format: Literal["pdf", "html"]) -> tuple[bytes, str]:
    try:
        with Image.open(BytesIO(png), formats=["PNG"]) as upload:
            width, height = upload.size
            if width * height > 12_000_000 or max(width, height) > 12_000 or getattr(upload, "n_frames", 1) != 1:
                raise ValueError("Unsupported snapshot size.")
            rgb = Image.new("RGB", (width, height), "white")
            rgba = upload.convert("RGBA")
            rgb.paste(rgba, mask=rgba.getchannel("A"))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise ApiError(422, "invalid_snapshot", "The dashboard snapshot is invalid or too large.") from None

    output = BytesIO()
    if export_format == "html":
        rgb.save(output, format="PNG")
        data = b64encode(output.getvalue()).decode("ascii")
        document = (
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>Dashboard snapshot</title><style>body{margin:0;background:#eff1f4}main{margin:auto;max-width:1200px}'
            'img{display:block;width:100%;height:auto}</style>'
            f'<main><img alt="Dashboard snapshot with its charts and table" src="data:image/png;base64,{data}"></main></html>'
        )
        return document.encode("utf-8"), "text/html"

    scale = min(720 / width, 3600 / height)
    pdf_width, pdf_height = width * scale, height * scale
    canvas = Canvas(output, pagesize=(pdf_width, pdf_height))
    canvas.setTitle("Dashboard snapshot")
    canvas.drawImage(ImageReader(rgb), 0, 0, pdf_width, pdf_height)
    canvas.save()
    return output.getvalue(), "application/pdf"
