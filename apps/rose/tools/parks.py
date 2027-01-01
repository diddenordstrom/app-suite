"""Sweden with its national parks: heights, the outline of the country and the parks. See README.md.

Everything is in metres from ORIGIN in SWEREF 99 TM, so that the country has its right shape from Skåne to Lappland.
"""
import gzip, json, math, pathlib, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from pyproj import Transformer
from rasterio import features
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter, label, map_coordinates
from shapely import Polygon, MultiPolygon, make_valid, unary_union
from shapely.geometry import shape
from shapely.ops import linemerge, polygonize
from places import APP, osm, tile

ORIGIN = (594000, 6901000)
CELL = 1600
to_map, to_earth = Transformer.from_crs(4326, 3006, always_xy=True), Transformer.from_crs(3006, 4326, always_xy=True)
# OpenStreetMap's relations
PARKS = {
    "Abisko": 240859, "Björnlandet": 7621644, "Blå Jungfrun": 1437739, "Dalby Söderskog": 9881669, "Djurö": 1395382, "Fulufjället": 1469679,
    "Färnebofjärden": 304725, "Garphyttan": 2783117, "Gotska Sandön": 1459269, "Hamra": 13393266, "Haparanda skärgård": 7078156, "Kosterhavet": 1021058,
    "Muddus": 299329, "Norra Kvill": 1437738, "Nämdöskärgården": 19450666, "Padjelanta": 62326, "Pieljekaise": 7078105, "Sarek": 62327, "Skuleskogen": 1458969,
    "Sonfjället": 1459422, "Stenshuvud": 270588, "Stora Sjöfallet": 62328, "Store Mosse": 1424588, "Söderåsen": 971967, "Tiveden": 1125853, "Tresticklan": 1397323,
    "Tyresta": 2411683, "Töfsingdalen": 1469671, "Vadvetjåkka": 240860, "Ängsö": 7078157, "Åsnen": 10410200,
}


def ground(x, y):
    e, n = to_map.transform(x, y)
    return np.asarray(e) - ORIGIN[0], np.asarray(n) - ORIGIN[1]


def country(file):
    """The outline from Natural Earth (public domain), as world-atlas packs it."""
    topo = json.loads(pathlib.Path(file).read_text())
    (kx, ky), (x0, y0) = topo["transform"]["scale"], topo["transform"]["translate"]

    def arc(i):
        p = np.cumsum(topo["arcs"][i if i >= 0 else ~i], axis=0)
        p = np.column_stack(ground(p[:, 0] * kx + x0, p[:, 1] * ky + y0))
        return p if i >= 0 else p[::-1]
    sweden = next(g for g in topo["objects"]["countries"]["geometries"] if g["properties"]["name"] == "Sweden")
    ring = lambda arcs: np.vstack([arc(a)[1 if k else 0:] for k, a in enumerate(arcs)])
    return unary_union([make_valid(Polygon(ring(p[0]))) for p in sweden["arcs"]])


def park(relation):
    doc = osm(f"relation/{relation}/full")
    nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in doc.iter("node")}
    ways = {w.get("id"): [nodes[x.get("ref")] for x in w.findall("nd")] for w in doc.iter("way")}
    outer = [ways[m.get("ref")] for r in doc.iter("relation") if r.get("id") == str(relation) for m in r.findall("member") if m.get("type") == "way" and m.get("role") != "inner" and m.get("ref") in ways]
    lines = linemerge([list(zip(*map(np.ndarray.tolist, ground(*zip(*w))))) for w in outer if len(w) > 1])
    return unary_union(list(polygonize(lines)))


def heights(land):
    x0, y0, x1, y1 = land.bounds
    west, south = math.floor(x0 / CELL) * CELL - 4 * CELL, math.floor(y0 / CELL) * CELL - 4 * CELL
    nx, ny = math.ceil((x1 - west) / CELL) + 5, math.ceil((y1 - south) / CELL) + 5
    gx, gy = np.meshgrid(west + np.arange(nx) * CELL, south + np.arange(ny) * CELL)
    lon, lat = to_earth.transform(gx + ORIGIN[0], gy + ORIGIN[1])
    n = 240
    lats, lons = range(int(lat.max()), int(lat.min()) - 1, -1), range(int(lon.min()), int(lon.max()) + 1)

    def one(c):
        # Tiles of nothing but sea don't exist.
        try: return tile(*c, (n, n))
        except Exception as e:
            if "404" not in str(e) and "not recognized" not in str(e) and "does not exist" not in str(e): raise
            return np.zeros((n, n), "f4")
    todo = [(a, o) for a in lats for o in lons]
    with ThreadPoolExecutor(12) as pool:
        got = dict(zip(todo, pool.map(one, todo)))
    z = np.vstack([np.hstack([got[a, o] for o in lons]) for a in lats]).astype("f4")
    at = [(lats[0] + 1 - lat) * n - .5, (lon - lons[0]) * n - .5]
    # Large lakes are quite flat in the heights.
    dy, dx = np.gradient(z)
    flat = map_coordinates(((np.hypot(dx, dy) < .02) & (z > .05)).astype("f4"), at, order=1) > .3
    blobs, count = label(flat)
    lakes = [Polygon()]
    for i in range(1, count + 1):
        if (blobs == i).sum() * (CELL / 1000) ** 2 > 100:
            to = from_origin(west - CELL / 2, south - CELL / 2, CELL, -CELL)
            lakes += [shape(g) for g, v in features.shapes((blobs == i).astype("u1"), transform=to) if v]
    z = map_coordinates(gaussian_filter(z, (2.6, 1.4)), at, order=1, mode="nearest")
    dm = np.rint(z * 10).astype("<i2")
    d = np.diff(dm, axis=1, prepend=0).astype("<i2")
    d[:, 0] = dm[:, 0]
    return dict(west=west, south=south, cell=CELL, nx=nx, ny=ny), gzip.compress(d.tobytes(), 9, mtime=0), unary_union(lakes)


def rings(g, tolerance, least):
    parts = [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > least]
    return [[[round(x), round(y)] for x, y in r.simplify(tolerance).coords[:-1]] for p in parts for r in (p.exterior, *(i for i in p.interiors if Polygon(i).area > least))]


if __name__ == "__main__":
    land = country(sys.argv[1])
    grid, data, lakes = heights(land)
    print(grid, len(data), "lakes", [round(p.area / 1e6) for p in getattr(lakes, "geoms", [lakes])])
    # Lakes come as squares, so their corners are taken off.
    soft = lakes.buffer(2200).buffer(-4000).buffer(1800)
    out = dict(grid=grid, outline=rings(land.difference(soft), 350, 12e6), parks=[])
    for name, relation in PARKS.items():
        g = park(relation)
        big = max(getattr(g, "geoms", [g]), key=lambda p: p.area).representative_point() if name == "Åsnen" else g.centroid
        print(name, round(g.area / 1e6, 1), "km2")
        out["parks"].append(dict(name=name, x=round(big.x), y=round(big.y), shape=rings(g, 250, 12e6)))
    (APP / "public/places/nationalparker.bin.gz").write_bytes(data)
    (APP / "public/places/nationalparker.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("points", sum(map(len, out["outline"])), len(out["parks"]), "parks")
