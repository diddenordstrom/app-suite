"""Montserrat's letters as outlines, so that a print looks the same on screen and in the PDF without a font in either. See README.md."""
import io, json, pathlib, tarfile, urllib.request
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

APP = pathlib.Path(__file__).resolve().parent.parent
VERSION = "5.2.8"
WANTED = set(range(0x20, 0x7F)) | set(range(0xA0, 0x250)) | {0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033, 0x2212}


class Pen(BasePen):
    """Moves, lines and cubic curves with whole numbers: M x y L x y C x y x y x y Z."""
    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.d = []

    def put(self, op, *pts):
        self.d.append(op + " ".join(str(round(v)) for p in pts for v in p))

    def _moveTo(self, p): self.put("M", p)
    def _lineTo(self, p): self.put("L", p)
    def _curveToOne(self, a, b, c): self.put("C", a, b, c)
    def _closePath(self): self.d.append("Z")


if __name__ == "__main__":
    pkg = urllib.request.urlopen(f"https://registry.npmjs.org/@fontsource/montserrat/-/montserrat-{VERSION}.tgz").read()
    tar = tarfile.open(fileobj=io.BytesIO(pkg))
    out = {}
    for weight in (300, 500, 700):
        out[weight] = {}
        for part in ("latin", "latin-ext"):
            font = TTFont(io.BytesIO(tar.extractfile(f"package/files/montserrat-{part}-{weight}-normal.woff2").read()))
            glyphs, k = font.getGlyphSet(), 1000 / font["head"].unitsPerEm
            for code, name in font.getBestCmap().items():
                if code in WANTED and chr(code) not in out[weight]:
                    pen = Pen(glyphs)
                    glyphs[name].draw(pen)
                    assert k == 1
                    out[weight][chr(code)] = [round(glyphs[name].width), "".join(pen.d)]
        print(weight, len(out[weight]))
    (APP / "public/glyphs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
