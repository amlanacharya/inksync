"""Synthetic documents, built at test time so that no binary files are kept in Git."""
import io
import zipfile

import docx
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Inches
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Image as PdfImage
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Table, TableStyle

ROWS = [["Method", "Recall", "nDCG"], ["BM25", "0.61", "0.48"], ["Dense", "0.74", "0.59"]]


def figure() -> bytes:
    image = Image.new("RGB", (240, 120), "#faf6eb")
    ImageDraw.Draw(image).line([(10, 110), (120, 20), (230, 110)], fill="#527ba5", width=5)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def word() -> bytes:
    d = docx.Document()
    d.add_heading("Vector similarity", 1)
    p = d.add_paragraph("Cosine similarity measures ")
    p.add_run("directional").bold = True
    p.add_run(" alignment.")
    d.add_heading("Results", 2)
    for text in ("Normalise the vectors", "Take the dot product"):
        d.add_paragraph(text, style="List Bullet")
    table = d.add_table(rows=0, cols=3)
    for row in ROWS:
        for cell, value in zip(table.add_row().cells, row):
            cell.text = value
    d.add_picture(io.BytesIO(figure()), width=Inches(2))
    tracked = d.add_paragraph("The learning rate is ")
    ns = nsdecls("w")
    tracked._p.append(parse_xml(f'<w:del {ns} w:id="90" w:author="R" w:date="2026-01-01T00:00:00Z"><w:r><w:delText>DELETEDWORD</w:delText></w:r></w:del>'))
    tracked._p.append(parse_xml(f'<w:ins {ns} w:id="91" w:author="R" w:date="2026-01-01T00:00:00Z"><w:r><w:t>INSERTEDWORD</w:t></w:r></w:ins>'))
    d.add_comment(tracked.runs, text="COMMENTTEXT", author="R")
    m = nsdecls("m")
    d.add_paragraph()._p.append(parse_xml(f'<m:oMath {m}><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>'))
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def pdf() -> bytes:
    s = getSampleStyleSheet()
    out = io.BytesIO()
    table = Table(ROWS)
    table.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, "black")]))
    SimpleDocTemplate(out, pagesize=A4).build([
        Paragraph("Vector similarity", s["Heading1"]), Paragraph("Cosine similarity measures directional alignment. " * 4, s["BodyText"]),
        Paragraph("Results", s["Heading2"]), table, PageBreak(),
        Paragraph("Normalization", s["Heading1"]), Paragraph("Unit vectors have length one. " * 4, s["BodyText"]),
        PdfImage(io.BytesIO(figure()), 240, 120),
    ])
    return out.getvalue()


def encrypted_pdf() -> bytes:
    writer = PdfWriter()
    writer.append(PdfReader(io.BytesIO(pdf())))
    writer.encrypt("secret", algorithm="AES-256") if _has_aes() else writer.encrypt("secret", algorithm="RC4-128")
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def _has_aes() -> bool:
    try:
        import cryptography  # noqa: F401
    except ImportError:
        return False
    return True


SCANNED = "Gradient descent moves opposite the gradient. The learning rate sets the step size."


def scanned_pdf() -> bytes:
    page = Image.new("RGB", (1240, 700), "white")
    font = ImageFont.load_default(size=36)
    draw = ImageDraw.Draw(page)
    for i, line in enumerate(SCANNED.split(". ")):
        draw.text((90, 120 + i * 80), line.rstrip(".") + ".", fill="black", font=font)
    out = io.BytesIO()
    page.rotate(0.6, fillcolor="white").save(out, "PDF", resolution=150)
    return out.getvalue()


def zip_bomb() -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", b"0" * 300_000_000)
    return out.getvalue()


def zip_with(name: str, body: str = "x") -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(word())) as source, zipfile.ZipFile(out, "w") as z:
        for item in source.infolist():
            z.writestr(item, source.read(item))
        z.writestr(name, body)
    return out.getvalue()
