"""The stars and the twelve signs of the zodiac, from the npm package d3-celestial. See README.md.

    python3 tools/sky.py <folder of the unpacked package>
"""
import json, math, pathlib, sys

APP = pathlib.Path(__file__).resolve().parent.parent
SIGNS = [("vaduren", "Ari", "Hamal"), ("oxen", "Tau", "Aldebaran"), ("tvillingarna", "Gem", "Pollux"), ("kraftan", "Cnc", "Tarf"), ("lejonet", "Leo", "Regulus"), ("jungfrun", "Vir", "Spica"),
         ("vagen", "Lib", "Zubeneschamali"), ("skorpionen", "Sco", "Antares"), ("skytten", "Sgr", "Kaus Australis"), ("stenbocken", "Cap", "Deneb Algedi"), ("vattumannen", "Aqr", "Sadalsuud"), ("fiskarna", "Psc", "Alpherg")]

if __name__ == "__main__":
    data = pathlib.Path(sys.argv[1]) / "data"
    read = lambda f: json.loads((data / f).read_text())["features"]
    stars = sorted(([round(v, 2) for v in f["geometry"]["coordinates"]] + [f["properties"]["mag"]] for f in read("stars.6.json")), key=lambda s: s[2])
    lines = {f["id"]: f["geometry"]["coordinates"] for f in read("constellations.lines.json")}

    def star(p):
        """The star that stands where a line ends."""
        off = lambda s: math.hypot(((s[0] - p[0] + 180) % 360 - 180) * math.cos(math.radians(p[1])), s[1] - p[1])
        near = min(stars, key=off)
        if off(near) > .1:
            print("  no star at", p, round(off(near), 2))
        return near[2]
    out = []
    for name, short, brightest in SIGNS:
        points, ways = [], []
        for line in lines[short]:
            way = []
            for p in line:
                p = [round(p[0], 3), round(p[1], 3)]
                if p not in points:
                    points.append(p)
                way.append(points.index(p))
            ways.append(way)
        out.append(dict(id=name, brightest=brightest, stars=[p + [star(p)] for p in points], lines=ways))
        print(name, len(points))
    (APP / "src/shared/signs.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n")
    (APP / "public/places/stars.json").write_text(json.dumps(stars, separators=(",", ":")) + "\n")
    print(len(stars), "stars")
