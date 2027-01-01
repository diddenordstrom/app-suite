"""Each national park by itself, with its own heights and border, for the print where they stand one by one. See README.md."""
import gzip, json, math
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import contains_xy
from parks import CELL, ORIGIN, PARKS, park, rings, to_earth
from places import APP, KY, tile

# The year each was founded, and square kilometres as they are given (sv.wikipedia.org/wiki/Nationalparker_i_Sverige).
FACTS = {
    "Abisko": (1909, 77), "Garphyttan": (1909, 1.1), "Gotska Sandön": (1909, 45), "Hamra": (1909, 14), "Pieljekaise": (1909, 153), "Sarek": (1909, 1970),
    "Stora Sjöfallet": (1909, 1278), "Sonfjället": (1909, 103), "Ängsö": (1909, 2), "Dalby Söderskog": (1918, .4), "Vadvetjåkka": (1920, 26), "Blå Jungfrun": (1926, 2),
    "Norra Kvill": (1927, 1.1), "Nämdöskärgården": (2025, 253), "Töfsingdalen": (1930, 16), "Muddus": (1942, 493), "Padjelanta": (1962, 1984), "Store Mosse": (1982, 79),
    "Tiveden": (1983, 20), "Skuleskogen": (1984, 24), "Stenshuvud": (1986, 3.9), "Björnlandet": (1991, 24), "Djurö": (1991, 24), "Tyresta": (1993, 20),
    "Haparanda skärgård": (1995, 60), "Tresticklan": (1996, 29), "Färnebofjärden": (1998, 101), "Söderåsen": (2001, 16), "Fulufjället": (2002, 385), "Kosterhavet": (2009, 389), "Åsnen": (2018, 19),
}
ACROSS = 96


def nice(v):
    p = 10 ** math.floor(math.log10(v))
    return next(k * p for k in (1, 2, 5, 10) if k * p >= v)


def one(name):
    g = park(PARKS[name])
    x0, y0, x1, y1 = g.bounds
    wide = max(x1 - x0, y1 - y0)
    cell = max(wide / ACROSS, 12)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    nx, ny = math.ceil((x1 - x0) / cell) + 5, math.ceil((y1 - y0) / cell) + 5
    west, south = -(nx - 1) / 2 * cell, -(ny - 1) / 2 * cell
    gx, gy = np.meshgrid(west + np.arange(nx) * cell, south + np.arange(ny) * cell)
    lon, lat = to_earth.transform(gx + mx + ORIGIN[0], gy + my + ORIGIN[1])
    lats, lons = range(int(lat.max()), int(lat.min()) - 1, -1), range(int(lon.min()), int(lon.max()) + 1)
    k = 1 if cell < 60 else 3
    shape = (3600 // k, 2400 // k if lats[0] >= 60 else 3600 // k)
    z = np.vstack([np.hstack([tile(a, o, shape) for o in lons]) for a in lats]).astype("f4")
    row, col = (lats[0] + 1 - lat) * shape[0] - .5, (lon - lons[0]) * shape[1] - .5
    r0, c0 = int(max(0, row.min() - 9)), int(max(0, col.min() - 9))
    z = z[r0:int(row.max()) + 9, c0:int(col.max()) + 9]
    kx = 111320 * math.cos(math.radians(lat.mean())) / shape[1]
    r = max(1.3 * cell, 28)
    z = map_coordinates(gaussian_filter(z, (r / (KY / shape[0]), r / kx)), [row - r0, col - c0], order=1, mode="nearest")
    inside = z[contains_xy(g, gx + mx, gy + my)]
    # Where much of it is sea the shapes are the islands.
    dry, water = inside[inside > .8], float(np.quantile(inside, .1))
    levels = [1, float(np.quantile(dry, .7))] if len(dry) < .7 * len(inside) else [float(np.quantile(inside, .5)), float(np.quantile(inside, .85))]
    # And where it is a lake, what stands out of it.
    if water > 1 and np.median(inside) - water < 1.2:
        levels = [float(np.median(inside)) + 1.2]
        levels.append(max(levels[0] + 1, float(np.quantile(inside[inside > levels[0]], .6))))
        print("  a lake", water, np.median(inside))
    low, high = np.quantile(inside, .01), np.quantile(inside, .99)
    dm = np.rint(z * 10).astype("<i2")
    d = np.diff(dm, axis=1, prepend=0).astype("<i2")
    d[:, 0] = dm[:, 0]
    from shapely.affinity import translate
    out = rings(translate(g, -mx, -my), wide / 700, g.area / 900)
    year, km2 = FACTS[name]
    print(name, nx, ny, round(cell), [round(v) for v in levels], round(low), round(high), len(out), sum(map(len, out)), flush=True)
    return dict(name=name, y=my, year=year, km2=km2, grid=dict(west=round(west, 1), south=round(south, 1), cell=round(cell, 3), nx=nx, ny=ny), levels=[round(v, 1) for v in levels], step=nice(max(high - low, 4) / 9), outline=out), d.tobytes()


if __name__ == "__main__":
    with ThreadPoolExecutor(5) as pool:
        got = sorted(pool.map(one, PARKS), key=lambda g: -g[0]["y"])
    for g, _ in got:
        del g["y"]
    (APP / "public/places/nationalparker-alla.bin.gz").write_bytes(data := gzip.compress(b"".join(b for _, b in got), 9, mtime=0))
    (APP / "public/places/nationalparker-alla.json").write_text(json.dumps([g for g, _ in got], ensure_ascii=False, separators=(",", ":")) + "\n")
    print(len(data), "bytes of heights")
