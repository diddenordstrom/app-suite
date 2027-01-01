"""The letters of a print as outlines, so that it looks the same on screen and in the PDF without a font in either. See README.md."""
import io, json, pathlib
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

APP = pathlib.Path(__file__).resolve().parent.parent
FONTS = APP.parent.parent / "node_modules/@fontsource-variable"
WANTED = set(range(0x20, 0x7F)) | set(range(0xA0, 0x180)) | {0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033, 0x2212}
FACES = {
    "serif": ("newsreader/files/newsreader-{}-standard-normal.woff2", dict(wght=400, opsz=60)),
    "italic": ("newsreader/files/newsreader-{}-standard-italic.woff2", dict(wght=400, opsz=24)),
    "sans": ("geist/files/geist-{}-wght-normal.woff2", dict(wght=400)),
}
# Pairs that are kerned: the letters of Nordic names
PAIRS = "ABCDEFGHIJKLMNOPQRSTUVWXYZÅÄÖÆØabcdefghijklmnopqrstuvwxyzåäöæøéá0123456789.,-– "


class Pen(BasePen):
    """Moves, lines and cubic curves with whole thousandths: M x y L x y C x y x y x y Z."""
    def __init__(self, glyphs, k):
        super().__init__(glyphs)
        self.d, self.k = [], k

    def put(self, op, *pts):
        self.d.append(op + " ".join(str(round(v * self.k)) for p in pts for v in p))

    def _moveTo(self, p): self.put("M", p)
    def _lineTo(self, p): self.put("L", p)
    def _curveToOne(self, a, b, c): self.put("C", a, b, c)
    def _closePath(self): self.d.append("Z")


def kerning(font, k):
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    f = hb.Font(hb.Face(buf.getvalue()))

    def width(text):
        b = hb.Buffer()
        b.add_str(text)
        b.guess_segment_properties()
        hb.shape(f, b, {"kern": True, "liga": False, "calt": False})
        return sum(p.x_advance for p in b.glyph_positions)
    alone = {c: width(c) for c in PAIRS}
    pairs = {a + b: round((width(a + b) - alone[a] - alone[b]) * k) for a in PAIRS for b in PAIRS}
    return {p: v for p, v in pairs.items() if abs(v) >= 3}


if __name__ == "__main__":
    out = {}
    for face, (file, axes) in FACES.items():
        letters, kern = {}, {}
        for part in ("latin", "latin-ext"):
            font = instantiateVariableFont(TTFont(FONTS / file.format(part)), axes)
            glyphs, k = font.getGlyphSet(), 1000 / font["head"].unitsPerEm
            for code, name in font.getBestCmap().items():
                if code in WANTED and chr(code) not in letters:
                    pen = Pen(glyphs, k)
                    glyphs[name].draw(pen)
                    letters[chr(code)] = [round(glyphs[name].width * k), "".join(pen.d)]
            if part == "latin":
                kern = kerning(font, k)
        out[face] = {"letters": letters, "kern": kern}
        print(face, len(letters), "letters", len(kern), "pairs")
    (APP / "public/glyphs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
