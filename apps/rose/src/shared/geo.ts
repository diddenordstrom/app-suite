/** Any place on earth as a flat piece of ground: metres east and north of its middle, true along every line from there. */
import type { Point } from "./draw";
import type { Grid, GridInfo } from "./heights";

const R = 6371008.8, RAD = Math.PI / 180;
export interface Spot { lat: number; lon: number }

export function toFlat(mid: Spot, lon: number, lat: number): Point {
  const p0 = mid.lat * RAD, p = lat * RAD, l = (lon - mid.lon) * RAD, cos = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
  const c = Math.acos(Math.min(1, Math.max(-1, cos))), k = c < 1e-9 ? 1 : c / Math.sin(c);
  return [R * k * Math.cos(p) * Math.sin(l), R * k * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l))];
}
export function fromFlat(mid: Spot, x: number, y: number): Spot {
  const far = Math.hypot(x, y), p0 = mid.lat * RAD, c = far / R;
  if (far < 1e-6) return { ...mid };
  const lat = Math.asin(Math.cos(c) * Math.sin(p0) + (y * Math.sin(c) * Math.cos(p0)) / far);
  const lon = mid.lon * RAD + Math.atan2(x * Math.sin(c), far * Math.cos(p0) * Math.cos(c) - y * Math.sin(p0) * Math.sin(c));
  return { lat: lat / RAD, lon: ((lon / RAD + 540) % 360) - 180 };
}

// ---------- heights from map tiles ----------
export const TILE = 256;
/** A place on the whole map at a zoom, in dots (web Mercator). */
export function onTiles({ lat, lon }: Spot, zoom: number): Point {
  const all = TILE * 2 ** zoom, s = Math.sin(Math.min(85, Math.max(-85, lat)) * RAD);
  return [((lon + 180) / 360) * all, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * all];
}
/** The zoom whose dots are nearest to a cell in size. */
export const zoomFor = (lat: number, cell: number) => Math.min(14, Math.max(1, Math.round(Math.log2((156543 * Math.cos(lat * RAD)) / cell))));

/** The ground needed for a page of `w` × `h` cm with `mid` in the middle of the picture, `per` squares to a centimetre. */
export function gridFor(scale: number, page: { w: number; h: number }, mid: Point, per: number): GridInfo {
  const cell = scale / per;
  return { west: -mid[0] * scale, south: -(page.h - mid[1]) * scale, cell, nx: Math.ceil(page.w * per) + 1, ny: Math.ceil(page.h * per) + 1 };
}
/** The tiles a grid needs, as `x/y`. */
export function tilesFor(info: GridInfo, mid: Spot, zoom: number): string[] {
  const need = new Set<string>(), n = 2 ** zoom;
  for (let j = 0; j < info.ny; j += 8) for (let i = 0; i < info.nx; i += 8) {
    const [x, y] = onTiles(fromFlat(mid, info.west + Math.min(i, info.nx - 1) * info.cell, info.south + Math.min(j, info.ny - 1) * info.cell), zoom);
    // One dot to each side, for what lies between two tiles.
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) need.add(`${(Math.floor((x + dx) / TILE) + n) % n}/${Math.min(n - 1, Math.max(0, Math.floor((y + dy) / TILE)))}`);
  }
  return [...need];
}
/** Heights on a grid from tiles of heights. The sea is level: what is under it is not drawn. */
export function gridFrom(info: GridInfo, mid: Spot, zoom: number, tiles: ReadonlyMap<string, Float32Array>): Grid {
  const z = new Float32Array(info.nx * info.ny), n = 2 ** zoom, all = n * TILE;
  const dot = (x: number, y: number) => {
    const px = ((x % all) + all) % all, py = Math.min(all - 1, Math.max(0, y)), tile = tiles.get(`${Math.floor(px / TILE)}/${Math.floor(py / TILE)}`);
    return tile ? Math.max(0, tile[(py % TILE) * TILE + (px % TILE)]) : 0;
  };
  for (let j = 0; j < info.ny; j++) for (let i = 0; i < info.nx; i++) {
    const [mx, my] = onTiles(fromFlat(mid, info.west + i * info.cell, info.south + j * info.cell), zoom), x = Math.floor(mx - 0.5), y = Math.floor(my - 0.5), u = mx - 0.5 - x, v = my - 0.5 - y;
    z[j * info.nx + i] = (dot(x, y) * (1 - u) + dot(x + 1, y) * u) * (1 - v) + (dot(x, y + 1) * (1 - u) + dot(x + 1, y + 1) * u) * v;
  }
  return { ...info, z };
}
