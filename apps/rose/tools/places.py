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


def route(r):
    nodes, graph = {}, {}
    docs = [osm("map?bbox=" + ",".join(map(str, b))) for b in r.get("boxes", [])] + [osm(f"relation/{i}/full") for i in r.get("relations", [])]
    for doc in docs:
        for n in doc.iter("node"):
            nodes[n.get("id")] = (float(n.get("lon")), float(n.get("lat")))
        for w in doc.iter("way"):
            if not any(t.get("k") == "highway" for t in w.findall("tag")):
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
        out["routes"][name] = [[round((x - lon0) * kx), round((y - lat0) * KY)] for x, y in pts]
        print(name, len(pts), round(sum(dist(a, b) for a, b in zip(pts, pts[1:]))), "m")
    for name, b in BORDERS.items():
        if only and name not in only:
            continue
        lon0, lat0 = PLACES[name]["origin"]
        kx = 111320 * math.cos(math.radians(lat0))
        out.setdefault("borders", {})[name] = [[[round((x - lon0) * kx), round((y - lat0) * KY)] for x, y in line] for line in borders(b)]
        print(name, "borders", [len(x) for x in out["borders"][name]])
    file.write_text(json.dumps(out, separators=(",", ":")) + "\n")
