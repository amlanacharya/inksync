"""Checks that run before any converter sees an uploaded file."""
import io
import re
import zipfile
from pathlib import PurePosixPath

import pypdfium2 as pdfium
from charset_normalizer import from_bytes

MAX_BYTES = 25_000_000
MAX_PAGES = 200
MAX_UNPACKED = 200_000_000
MAX_RATIO = 200


class Rejected(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def check_word(data: bytes) -> list[str]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
        items = archive.infolist()
    except zipfile.BadZipFile as error:
        raise Rejected("invalid_format") from error
    size = sum(i.file_size for i in items)
    if len(items) > 5_000 or size > MAX_UNPACKED or size > MAX_RATIO * len(data):
        raise Rejected("size_limit")
    if any(PurePosixPath(i.filename).is_absolute() or ".." in PurePosixPath(i.filename).parts for i in items):
        raise Rejected("invalid_format")
    names = {i.filename for i in items}
    if "word/document.xml" not in names:
        raise Rejected("invalid_format")
    try:
        body = archive.read("word/document.xml").decode("utf-8", "replace")
        links = "".join(archive.read(n).decode("utf-8", "replace") for n in names if n.endswith(".rels"))
    except (zipfile.BadZipFile, EOFError) as error:
        raise Rejected("invalid_format") from error
    if "<!DOCTYPE" in body or "<!ENTITY" in body:
        raise Rejected("invalid_format")
    found = {
        "macros_ignored": any(n.endswith("vbaProject.bin") for n in names),
        "tracked_changes": bool(re.search(r"<w:(ins|del|moveFrom|moveTo)\b", body)),
        "comments": "word/comments.xml" in names and "<w:commentReference" in body,
        "external_content_not_loaded": bool(re.search(r'/(image|oleObject|attachedTemplate)"[^>]*TargetMode="External"', links)),
        "equations": "<m:oMath" in body,
    }
    return [name for name, present in found.items() if present]


def check_pdf(data: bytes) -> list[str]:
    try:
        document = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as error:
        raise Rejected("password_required" if "password" in str(error).lower() else "invalid_format") from error
    if len(document) > MAX_PAGES:
        raise Rejected("size_limit")
    empty = [i + 1 for i in range(len(document)) if len(document[i].get_textpage().get_text_bounded().strip()) < 10]
    return [f"no_text_layer:{','.join(map(str, empty))}"] if empty else []


def decode_text(data: bytes, chosen: str | None = None) -> tuple[str, str]:
    """`chosen` is the encoding the person picked after seeing a wrong preview. A guess on short text is often wrong."""
    if chosen:
        return data.decode(chosen), chosen
    if b"\0" in data[:4096] and not data.startswith((b"\xff\xfe", b"\xfe\xff")):
        raise Rejected("invalid_format")
    try:
        return data.decode("utf-8-sig"), "utf-8"
    except UnicodeDecodeError:
        best = from_bytes(data).best()
        if best is None:
            raise Rejected("invalid_format") from None
        return str(best), best.encoding


def inspect(data: bytes) -> dict:
    if len(data) > MAX_BYTES:
        raise Rejected("size_limit")
    if not data.strip():
        raise Rejected("invalid_format")
    if data.startswith(b"%PDF-"):
        return {"type": "pdf", "warnings": check_pdf(data)}
    if data.startswith(b"PK\x03\x04"):
        return {"type": "docx", "warnings": check_word(data)}
    text, encoding = decode_text(data)
    return {"type": "text", "warnings": [] if encoding == "utf-8" else [f"encoding_guessed:{encoding}"], "text": text}
