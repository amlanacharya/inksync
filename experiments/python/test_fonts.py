import io
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).parent.parent / "node_modules/@fontsource"
SAMPLES = {
    "latin": "ABCabc0123456789.,;:!?()[]{}+-=/*%&@#\"'", "accents": "éèüñçøß", "math": "×÷±≤≥≠≈√∑∫∞π", "greek": "αβγδθλμσ∇",
    "arrows": "→←↑↓", "devanagari": "कखगघचजटडतदनपबमयरलवसह", "rupee": "₹",
}


def test_glyph_coverage(record):
    report = {}
    for family in ("caveat", "kalam", "patrick-hand", "shantell-sans"):
        files = list((ROOT / family / "files").glob("*-400-normal.woff2"))
        fonts = [TTFont(io.BytesIO(f.read_bytes())) for f in files]
        glyphs = set().union(*(f.getBestCmap() for f in fonts))
        features = sorted({r.FeatureTag for f in fonts if "GSUB" in f for r in f["GSUB"].table.FeatureList.FeatureRecord})
        report[family] = {
            "license": (ROOT / family / "LICENSE").read_text().split("under the ")[1].split(".")[0],
            "missing": {name: "".join(c for c in text if ord(c) not in glyphs) for name, text in SAMPLES.items() if any(ord(c) not in glyphs for c in text)},
            "ligatureFeatures": [f for f in features if f in ("liga", "calt", "clig", "dlig")],
            "weights": sorted({f.name.split("-")[-2] for f in (ROOT / family / "files").glob("*-normal.woff2")}),
        }
    record("e8-fonts", report)
    assert all("latin" not in r["missing"] for r in report.values())
