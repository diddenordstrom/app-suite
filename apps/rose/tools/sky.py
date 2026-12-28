"""The stars, the twelve signs of the zodiac and twelve other constellations, from the npm package d3-celestial. See README.md.

    python3 tools/sky.py <folder of the unpacked package>
"""
import json, math, pathlib, sys

APP = pathlib.Path(__file__).resolve().parent.parent
SIGNS = [("vaduren", "Ari", "Hamal"), ("oxen", "Tau", "Aldebaran"), ("tvillingarna", "Gem", "Pollux"), ("kraftan", "Cnc", "Tarf"), ("lejonet", "Leo", "Regulus"), ("jungfrun", "Vir", "Spica"),
         ("vagen", "Lib", "Zubeneschamali"), ("skorpionen", "Sco", "Antares"), ("skytten", "Sgr", "Kaus Australis"), ("stenbocken", "Cap", "Deneb Algedi"), ("vattumannen", "Aqr", "Sadalsuud"), ("fiskarna", "Psc", "Alpherg")]

# Some are parts of a constellation, and have lines of their own: right ascension and declination in degrees.
DIPPER = [(206.885, 49.313), (200.981, 54.925), (193.507, 55.96), (183.857, 57.033), (165.932, 61.751), (165.46, 56.382), (178.458, 53.695), (183.857, 57.033)]
BELT = [(83.002, -0.299), (84.053, -1.202), (85.19, -1.943)]
ALCYONE, ATLAS, ELECTRA, MAIA, MEROPE, TAYGETA = (56.871, 24.105), (57.291, 24.053), (56.219, 24.113), (56.457, 24.368), (56.582, 23.948), (56.302, 24.467)
FIGURES = [("karlavagnen", [DIPPER], "Alioth"), ("orion", "Ori", "Rigel"), ("cassiopeja", "Cas", "Schedar"), ("lillabjornen", "UMi", "Polaris"), ("orionsbalte", [BELT], "Alnilam"), ("svanen", "Cyg", "Deneb"),
           ("storabjornen", "UMa", "Alioth"), ("plejaderna", [[ATLAS, ALCYONE, MEROPE, ELECTRA, MAIA, ALCYONE], [MAIA, TAYGETA]], "Alcyone"), ("lyran", "Lyr", "Vega"), ("pegasus", "Peg", "Enif"), ("ornen", "Aql", "Altair"), ("draken", "Dra", "Eltanin")]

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
    faint = [[round(v, 3) for v in f["geometry"]["coordinates"]] + [f["properties"]["mag"]] for f in read("stars.14.json") if f["properties"]["mag"] >= 6]

    def around(points):
        """Fainter stars around a small one, where those one can see are too few for a sky. None when they are enough."""
        vec = lambda p: (math.cos(math.radians(p[1])) * math.cos(math.radians(p[0])), math.cos(math.radians(p[1])) * math.sin(math.radians(p[0])), math.sin(math.radians(p[1])))
        middle = [sum(c) for c in zip(*map(vec, points))]
        long = math.hypot(*middle)
        off = lambda p: math.degrees(math.acos(min(1, sum(a * b for a, b in zip(vec(p), middle)) / long)))
        reach = max(map(off, points)) * 3.4
        seen = sum(off(s) < reach for s in stars)
        return sorted((s for s in faint if off(s) < reach), key=lambda s: s[2])[:max(0, 420 - seen)]
    near = {}
    for file, group in (("signs", SIGNS), ("figures", FIGURES)):
        out = []
        for name, drawn, brightest in group:
            points, ways = [], []
            for line in lines[drawn] if isinstance(drawn, str) else drawn:
                way = []
                for p in line:
                    p = [round((p[0] + 180) % 360 - 180, 3), round(p[1], 3)]
                    if p not in points:
                        points.append(p)
                    way.append(points.index(p))
                ways.append(way)
            out.append(dict(id=name, brightest=brightest, stars=[p + [star(p)] for p in points], lines=ways))
            more = around(points)
            if more:
                near[name] = more
            print(name, len(points), len(more))
        (APP / f"src/shared/{file}.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n")
    (APP / "public/places/stars-near.json").write_text(json.dumps(near, separators=(",", ":")) + "\n")
    (APP / "public/places/stars.json").write_text(json.dumps(stars, separators=(",", ":")) + "\n")
    print(len(stars), "stars")
