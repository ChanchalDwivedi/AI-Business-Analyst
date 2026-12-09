from base64 import b64encode
from html import escape
from io import BytesIO
from typing import Literal

from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.errors import ApiError


MAX_EXPORT_PIXELS = 36_000_000


def snapshot_image(png: bytes, remaining_pixels: int) -> Image.Image:
    try:
        with Image.open(BytesIO(png), formats=["PNG"]) as upload:
            width, height = upload.size
            if width * height > min(12_000_000, remaining_pixels) or max(width, height) > 12_000 or getattr(upload, "n_frames", 1) != 1:
                raise ValueError("Unsupported snapshot size.")
            rgb = Image.new("RGB", (width, height), "white")
            rgba = upload.convert("RGBA")
            rgb.paste(rgba, mask=rgba.getchannel("A"))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise ApiError(422, "invalid_snapshot", "The dashboard snapshot is invalid or too large.") from None
    return rgb


def render_dashboard_pages(pages: list[tuple[bytes, str]], export_format: Literal["pdf", "html"]) -> tuple[bytes, str]:
    remaining_pixels = MAX_EXPORT_PIXELS
    output = BytesIO()

    if export_format == "html":
        parts = [
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>Dashboard snapshot</title><style>body{margin:0;background:#eff1f4}main{margin:auto;max-width:1200px}'
            'img{display:block;width:100%;height:auto}section+section{margin-top:1rem}'
            '@media print{section+section{break-before:page}}</style><main>'
        ]
        for png, title in pages:
            with snapshot_image(png, remaining_pixels) as rgb:
                remaining_pixels -= rgb.width * rgb.height
                with BytesIO() as page:
                    rgb.save(page, format="PNG")
                    data = b64encode(page.getvalue()).decode("ascii")
            name = escape(title, quote=True)
            parts.append(f'<section aria-label="{name}"><img alt="{name}" src="data:image/png;base64,{data}"></section>')
        parts.append("</main></html>")
        return "".join(parts).encode("utf-8"), "text/html"

    canvas = Canvas(output)
    canvas.setTitle("Dashboard snapshot")
    for png, _ in pages:
        with snapshot_image(png, remaining_pixels) as rgb:
            width, height = rgb.size
            remaining_pixels -= width * height
            scale = min(720 / width, 3600 / height)
            pdf_width, pdf_height = width * scale, height * scale
            canvas.setPageSize((pdf_width, pdf_height))
            canvas.drawImage(ImageReader(rgb), 0, 0, pdf_width, pdf_height)
            canvas.showPage()
    canvas.save()
    return output.getvalue(), "application/pdf"


def render_dashboard_export(png: bytes, export_format: Literal["pdf", "html"]) -> tuple[bytes, str]:
    return render_dashboard_pages([(png, "Dashboard snapshot with its charts and table")], export_format)
