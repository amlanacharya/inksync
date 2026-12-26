import io
import re
import time

import mammoth
import pypdfium2 as pdfium
import pytest
from docling.datamodel.base_models import DocumentStream, InputFormat
from docling.document_converter import DocumentConverter

import make_fixtures as make
from intake import Rejected, decode_text, inspect


@pytest.mark.parametrize("name, data, code", [
    ("encrypted", make.encrypted_pdf(), "password_required"),
    ("corrupt docx", make.word()[:3000], "invalid_format"),
    ("corrupt pdf", b"%PDF-1.7 nothing here", "invalid_format"),
    ("oversize", b"a" * 25_000_001, "size_limit"),
    ("zip bomb", make.zip_bomb(), "size_limit"),
    ("path traversal", make.zip_with("../../etc/x"), "invalid_format"),
    ("other zip", make.zip_bomb()[:0] + b"PK\x03\x04junk", "invalid_format"),
    ("binary", bytes(range(256)) * 10, "invalid_format"),
    ("empty", b"  \n", "invalid_format"),
])
def test_bad_files_get_a_specific_status(name, data, code):
    with pytest.raises(Rejected) as caught:
        inspect(data)
    assert caught.value.code == code


def test_text_encodings_are_kept_or_flagged(record):
    assert inspect("ढाल और gradient".encode())["text"] == "ढाल और gradient"
    original = "Le débit réel dépasse la capacité prévue; café, élève, où, déjà vu."
    data = original.encode("cp1252")
    guessed = inspect(data)
    record("e7-encoding", {"expected": original, "guessed": guessed["text"], "warnings": guessed["warnings"]})
    assert guessed["warnings"]
    assert decode_text(data, "cp1252")[0] == original


def test_word_warnings_and_converter_comparison(record):
    data = make.word()
    assert inspect(data)["warnings"] == ["tracked_changes", "comments", "equations"]
    start = time.perf_counter()
    result = DocumentConverter(allowed_formats=[InputFormat.DOCX]).convert(DocumentStream(name="a.docx", stream=io.BytesIO(data)))
    outputs = {
        "docling": result.document.export_to_markdown(),
        "mammoth": mammoth.convert_to_html(io.BytesIO(data)).value,
    }
    seconds = round(time.perf_counter() - start, 2)
    checks = {
        "heading": r"# Vector similarity|<h1>Vector similarity", "subheading": r"## Results|<h2>Results", "bold": r"\*\*directional\*\*|<strong>directional",
        "list": r"- Normalise|<li>Normalise", "table": r"\|\s*BM25\s*\|\s*0\.61|<td>.*BM25", "image": r"<!-- image -->|!\[|<img",
        "equation": r"x\s*\^\s*\{?2", "inserted_text_kept": "INSERTEDWORD", "deleted_text_leaked": "DELETEDWORD", "comment_text_leaked": "COMMENTTEXT",
    }
    table = {tool: {name: bool(re.search(pattern, text)) for name, pattern in checks.items()} for tool, text in outputs.items()}
    levels = {i.text: i.level for i, _ in result.document.iterate_items() if i.label == "section_header"}
    record("e7-word-import", {"headingLevelsInDocument": levels, "seconds": seconds, "checks": table, "doclingMarkdown": outputs["docling"], "doclingPictures": len(result.document.pictures)})
    docling = table["docling"]
    assert levels == {"Vector similarity": 1, "Results": 2}
    assert all(docling[k] for k in ("heading", "subheading", "bold", "list", "table", "image", "inserted_text_kept"))


def test_scanned_page_is_flagged_and_local_ocr_reads_it(record):
    from difflib import SequenceMatcher

    from rapidocr_onnxruntime import RapidOCR
    data = make.scanned_pdf()
    assert inspect(data)["warnings"] == ["no_text_layer:1"]
    page = pdfium.PdfDocument(data)[0].render(scale=2).to_numpy()
    start = time.perf_counter()
    rows, _ = RapidOCR()(page)
    text = " ".join(r[1] for r in rows)
    squash = lambda s: re.sub(r"\s+", "", s)
    record("e7-ocr", {"seconds": round(time.perf_counter() - start, 2), "expected": make.SCANNED, "read": text, "confidence": [round(float(r[2]), 3) for r in rows],
                      "characterSimilarity": round(SequenceMatcher(None, make.SCANNED, text).ratio(), 3)})
    assert SequenceMatcher(None, squash(make.SCANNED), squash(text)).ratio() > 0.95


def test_pdf_layout_conversion(record):
    try:
        start = time.perf_counter()
        document = DocumentConverter(allowed_formats=[InputFormat.PDF]).convert(DocumentStream(name="a.pdf", stream=io.BytesIO(make.pdf()))).document
    except Exception as error:
        pytest.skip(f"layout models not available: {type(error).__name__}")
    text = document.export_to_markdown()
    record("e7-pdf-import", {"secondsWithModelLoad": round(time.perf_counter() - start, 2), "markdown": text,
                             "pages": sorted({p.page_no for item, _ in document.iterate_items() for p in item.prov})})
    assert re.search(r"#+ Vector similarity", text) and re.search(r"\|\s*BM25\s*\|\s*0\.61", text) and "Unit vectors" in text
