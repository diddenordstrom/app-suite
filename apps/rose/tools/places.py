"""Heights and routes for each place. See README.md.

A height file is gzipped little-endian int16: the first height of a row, then the difference to the one before, in
decimetres. Rows go from south to north. Its size and scale are in src/shared/routes.json, in metres from the place's origin.
"""
import gzip, heapq, json, math, os, pathlib, sys, urllib.request, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from rasterio.enums import Resampling
from scipy.ndimage import gaussian_filter, map_coordinates

APP = pathlib.Path(__file__).resolve().parent.parent
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
KY = 111412.0

# origin lon, lat; near/far = west, south, east, north in metres and the size of a cell; smooth = metres
PLACES = {
    "kebnekaise": dict(origin=(18.5621, 67.8909), near=(-5700, -6200, 5700, 6600, 25), far=(-17000, -11000, 17000, 11000, 90), smooth=26),
    "kungsleden": dict(origin=(18.6313, 68.1040), near=(-44000, -46000, 44000, 36500, 170), far=(-114000, -76000, 114000, 68000, 600), smooth=75),
    "kungsleden-1": dict(origin=(18.4382, 67.9698), near=(-59400, -63800, 59400, 68200, 280), far=(-180400, -114400, 180400, 114400, 990), smooth=123),
    "kungsleden-2": dict(origin=(18.1220, 67.1743), near=(-35100, -37700, 35100, 40300, 160), far=(-106600, -67600, 106600, 67600, 580), smooth=73),
    "kungsleden-3": dict(origin=(16.8888, 66.4585), near=(-77000, -82600, 77000, 88400, 360), far=(-233700, -148200, 233700, 148200, 1280), smooth=160),
    "kungsleden-4": dict(origin=(15.6503, 65.9017), near=(-44600, -47800, 44600, 51200, 210), far=(-135300, -85800, 135300, 85800, 740), smooth=92),
    "galdhopiggen": dict(origin=(8.3585, 61.6306), near=(-4900, -5300, 4900, 5400, 25), far=(-15500, -10000, 15500, 10000, 85), smooth=26),
    "stadjan": dict(origin=(12.8637, 61.9394), near=(-5300, -5400, 5300, 6200, 25), far=(-15500, -10000, 15500, 10000, 85), smooth=32),
    "treparksmotet": dict(origin=(17.3600, 67.5870), near=(-9900, -10900, 9900, 11100, 40), far=(-33000, -21000, 33000, 21000, 180), smooth=45),
    "sonfjallet": dict(origin=(13.5250, 62.2850), near=(-5700, -6200, 5700, 6300, 25), far=(-18000, -11500, 18000, 11500, 100), smooth=30),
}
# parks whose borders are drawn from the point where they meet: relation ids, and the point
BORDERS = {"treparksmotet": dict(relations=[62327, 62328], at=(17.211781, 67.563996))}
# where the route's ways are found: relation ids, or a box; then from and to (lon, lat), and points it has to pass
ROUTES = {
    "keb-vastra": dict(place="kebnekaise", boxes=[(18.45, 67.86, 18.68, 67.93)], via=[(18.6205155, 67.8680445), (18.553015, 67.8724078), (18.4988, 67.8823), (18.512786, 67.894442), (18.517227, 67.900833)], end=(18.5169032, 67.9007815)),
    "keb-ostra": dict(place="kebnekaise", boxes=[(18.45, 67.86, 18.68, 67.93)], via=[(18.6205155, 67.8680445), (18.5864034, 67.871148), (18.512786, 67.894442), (18.517227, 67.900833)], avoid=[(18.553015, 67.8724078)], end=(18.5169032, 67.9007815)),
    "kungsleden": dict(place="kungsleden", relations=[8344292], via=[(18.7781189, 68.3579251), (19.0131931, 67.8506437)]),
    # The whole trail in four parts. OpenStreetMap has it stage by stage; between the first two one takes a bus and a boat.
    "kungsleden-1": dict(place="kungsleden-1", thin=44, relations=[6289365, 8928539, 10861495, 10861494, 17080095, 17080115, 17085864, 17085863], via=[(18.7781189, 68.3579251), (18.1010445, 67.5815816)]),
    "kungsleden-2": dict(place="kungsleden-2", thin=26, relations=[18864487, 18864488, 18864489, 18864490], via=[(18.5204549, 67.3940048), (17.7196067, 66.9537277)]),
    "kungsleden-3": dict(place="kungsleden-3", thin=57, relations=[18864491, 18864492, 18864493, 18864494, 18864495, 18864496, 18864497, 18864498], via=[(17.7196067, 66.9537277), (16.2057392, 65.9605725)]),
    "kungsleden-4": dict(place="kungsleden-4", thin=33, relations=[18709391, 18709392, 18709393, 18709394, 18707918, 18707919], via=[(16.2057392, 65.9605725), (15.08528, 65.8152777)]),
    "galdhopiggen": dict(place="galdhopiggen", relations=[2294378], via=[(8.4045517, 61.6251287), (8.3124426, 61.6364721)]),
    "stadjan": dict(place="stadjan", boxes=[(12.80, 61.90, 12.88, 61.95), (12.88, 61.90, 12.96, 61.95), (12.80, 61.95, 12.88, 62.00)], via=[(12.8482452, 61.9600419), (12.8787614, 61.9189127)]),
    "stadjan-lillnipen": dict(place="stadjan", boxes=[(12.80, 61.90, 12.88, 61.95), (12.88, 61.90, 12.96, 61.95), (12.80, 61.95, 12.88, 62.00)], via=[(12.8468493, 61.9661350), (12.8482452, 61.9600419), (12.8787614, 61.9189127)]),
    "sonfjallet": dict(place="sonfjallet", relations=[20012351], via=[(13.5650824, 62.3162119), (13.548509, 62.313334)]),
    "treparksmotet": dict(place="treparksmotet", boxes=[(17.10, 67.53, 17.25, 67.60), (17.25, 67.53, 17.42, 67.60), (17.10, 67.60, 17.25, 67.67), (17.25, 67.60, 17.42, 67.67)], via=[(17.3694604, 67.6470207), (17.3607980, 67.6346431), (17.2118, 67.5640)], end=(17.211781, 67.563996)),
}


def osm(path):
    req = urllib.request.Request("https://api.openstreetmap.org/api/0.6/" + path, headers={"User-Agent": "rose-places"})
    return ET.fromstring(urllib.request.urlopen(req, timeout=90).read())


def dist(a, b):
    return KY * math.hypot((a[0] - b[0]) * math.cos(math.radians(a[1])), a[1] - b[1])


def thinned(p, m):
    """The same line with fewer points, none of them more than `m` metres off."""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    long = math.hypot(bx - ax, by - ay)
    off = [abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long if long else math.hypot(x - ax, y - ay) for x, y in p]
    i = max(range(len(p)), key=off.__getitem__)
    return [p[0], p[-1]] if off[i] <= m else thinned(p[: i + 1], m)[:-1] + thinned(p[i:], m)


def reached(graph, a):
    seen, todo = {a}, [a]
    while todo:
        for b in graph[todo.pop()]:
            if b not in seen:
                seen.add(b)
                todo.append(b)
    return seen


def ends(graph, of):
    """Where paths stop; the only places to go on from."""
    return [i for i in of if len(graph[i]) == 1] or list(of)


def route(r):
    nodes, graph = {}, {}
    docs = [osm("map?bbox=" + ",".join(map(str, b))) for b in r.get("boxes", [])] + [osm(f"relation/{i}/full") for i in r.get("relations", [])]
    for doc in docs:
        for n in doc.iter("node"):
            nodes[n.get("id")] = (float(n.get("lon")), float(n.get("lat")))
        for w in doc.iter("way"):
            if not any(t.get("k") == "highway" or (t.get("k"), t.get("v")) == ("route", "ferry") for t in w.findall("tag")):
                continue
            ids = [x.get("ref") for x in w.findall("nd") if x.get("ref") in nodes]
            for a, b in zip(ids, ids[1:]):
                graph.setdefault(a, {})[b] = graph.setdefault(b, {})[a] = dist(nodes[a], nodes[b])
    near = lambda p: min(graph, key=lambda i: dist(nodes[i], p))
    for p in r.get("avoid", []):
        gone = near(p)
        for b in graph.pop(gone):
            graph[b].pop(gone, None)
    stops, out = [near(p) for p in r["via"]], []
    # Where the way goes over water by a boat that isn't on the map, go straight to the nearest shore with a path.
    for a, b in zip(stops, stops[1:]):
        while b not in (here := reached(graph, a)):
            there = [i for i in graph if i not in here]
            d, i, j = min((dist(nodes[i], nodes[j]), i, j) for i in ends(graph, here) for j in there)
            print("  over", round(d), "m at", nodes[i])
            graph[i][j] = graph[j][i] = d
    for a, b in zip(stops, stops[1:]):
        best, came, heap = {a: 0}, {}, [(0, a)]
        while heap:
            d, u = heapq.heappop(heap)
            if u == b:
                break
            for v, w in graph[u].items():
                if d + w < best.get(v, 1e18):
                    best[v], came[v] = d + w, u
                    heapq.heappush(heap, (d + w, v))
        leg = [b]
        while leg[-1] != a:
            leg.append(came[leg[-1]])
        out += leg[::-1][1 if out else 0:]
    return [nodes[i] for i in out] + ([r["end"]] if "end" in r else [])


def borders(b):
    """The borders that run from the point where the parks meet, each from there and out."""
    ways, nodes = {}, {}
    for i in b["relations"]:
        doc = osm(f"relation/{i}/full")
        for n in doc.iter("node"):
            nodes[n.get("id")] = (float(n.get("lon")), float(n.get("lat")))
        for w in doc.iter("way"):
            ways[w.get("id")] = [x.get("ref") for x in w.findall("nd")]
    left, out = list(ways.values()), []
    for w in list(left):
        ends = [dist(nodes[w[0]], b["at"]) < 5, dist(nodes[w[-1]], b["at"]) < 5]
        if any(ends):
            left.remove(w)
            out.append(w if ends[0] else w[::-1])
    # A border is in pieces: go on for as long as there is one that takes over.
    for line in out:
        while more := next((w for w in left if line[-1] in (w[0], w[-1])), None):
            left.remove(more)
            line += (more if more[0] == line[-1] else more[::-1])[1:]
    return [[nodes[i] for i in line] for line in out]


def tile(lat, lon, shape):
    name = f"Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM"
    with rasterio.open(f"/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif") as d:
        return d.read(1, out_shape=shape, resampling=Resampling.average)


def heights(origin, box, smooth):
    lon0, lat0 = origin
    kx = 111320 * math.cos(math.radians(lat0))
    w, s, e, n, cell = box
    lons = range(math.floor(lon0 + w / kx), math.floor(lon0 + e / kx) + 1)
    lats = range(math.floor(lat0 + n / KY), math.floor(lat0 + s / KY) - 1, -1)
    k = 1 if cell < 60 else 3 if cell < 250 else 6
    shape = (3600 // k, 2400 // k if lats[0] >= 60 else 3600 // k)
    with ThreadPoolExecutor(8) as pool:
        got = dict(zip([(a, o) for a in lats for o in lons], pool.map(lambda c: tile(*c, shape), [(a, o) for a in lats for o in lons])))
    z = np.vstack([np.hstack([got[a, o] for o in lons]) for a in lats]).astype("f4")
    sy, sx = KY / shape[0], kx / shape[1]
    r = max(smooth, cell * .45)
    z = gaussian_filter(z, (r / sy, r / sx))
    nx, ny = round((e - w) / cell) + 1, round((n - s) / cell) + 1
    gx, gy = np.meshgrid(w + np.arange(nx) * cell, s + np.arange(ny) * cell)
    row = (lats[0] + 1 - (gy / KY + lat0)) * shape[0] - .5
    col = (gx / kx + lon0 - lons[0]) * shape[1] - .5
    dm = np.rint(map_coordinates(z, [row, col], order=1, mode="nearest") * 10).astype("<i2")
    d = np.diff(dm, axis=1, prepend=0).astype("<i2")
    d[:, 0] = dm[:, 0]
    return dict(west=w, south=s, cell=cell, nx=nx, ny=ny), gzip.compress(d.tobytes(), 9, mtime=0)


if __name__ == "__main__":
    # Names after the script make only those; the rest is kept as it is.
    only, file = sys.argv[1:], APP / "src/shared/routes.json"
    out = json.loads(file.read_text()) if only else {"places": {}, "routes": {}}
    for name, p in PLACES.items():
        if only and name not in only:
            continue
        meta = {"origin": p["origin"]}
        for part in ("near", "far"):
            meta[part], data = heights(p["origin"], p[part], p["smooth"])
            (APP / f"public/places/{name}-{part}.bin.gz").write_bytes(data)
            print(name, part, meta[part], len(data))
        out["places"][name] = meta
    for name, r in ROUTES.items():
        if only and r["place"] not in only:
            continue
        pts = route(r)
        lon0, lat0 = PLACES[r["place"]]["origin"]
        kx = 111320 * math.cos(math.radians(lat0))
        flat = [[round((x - lon0) * kx), round((y - lat0) * KY)] for x, y in pts]
        # A long way in a small scale needs no more than what can be seen: a fiftieth of a centimetre on the print.
        out["routes"][name] = thinned(flat, r["thin"]) if "thin" in r else flat
        print(name, len(pts), round(sum(dist(a, b) for a, b in zip(pts, pts[1:]))), "m")
    for name, b in BORDERS.items():
        if only and name not in only:
            continue
        lon0, lat0 = PLACES[name]["origin"]
        kx = 111320 * math.cos(math.radians(lat0))
        out.setdefault("borders", {})[name] = [[[round((x - lon0) * kx), round((y - lat0) * KY)] for x, y in line] for line in borders(b)]
        print(name, "borders", [len(x) for x in out["borders"][name]])
    file.write_text(json.dumps(out, separators=(",", ":")) + "\n")
