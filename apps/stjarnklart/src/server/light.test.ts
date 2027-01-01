import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { placeOf } from "../shared/places";
import { createAtlas, createLight, createNearby, onLand, ratioAt, squareOf } from "./light";

/** A square that is 100 in the corner, and then one more for each step up the side and two for each along. */
function square() {
  const a = new Int8Array(600 * 600 + 1);
  a[1] = 100;
  for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) if (x || y) a[600 * y + x + 1] = x ? 2 : 1;
  return a;
}
const full = (v: number) => (5 / 195) * (Math.exp(0.0195 * v) - 1);

describe("the light atlas", () => {
  it("finds the square and the point in it", () => {
    expect(squareOf({ lat: 58, lon: 13.5 })).toEqual({ file: "binary_tile_39_25.dat.gz", ix: 421, iy: 361 });
    expect(squareOf({ lat: 59.9999, lon: 14.9999 })).toMatchObject({ ix: 600, iy: 600 });
  });
  it("unpacks a point from the changes before it", () => {
    expect(ratioAt(square(), 1, 1)).toBeCloseTo(full(100), 6);
    expect(ratioAt(square(), 4, 3)).toBeCloseTo(full(100 + 2 + 6), 6);
    expect(() => ratioAt(new Int8Array(10), 1, 1)).toThrow();
  });
  it("is asked about a place once, and not again for an hour when it is down", async () => {
    let n = 0, up = false, clock = 0;
    const light = createLight(createAtlas("http://atlas", (async () => { n++; return up ? new Response(gzipSync(square())) : new Response("no", { status: 404 }); }) as unknown as typeof fetch), { now: () => clock });
    const at = placeOf("58.00,13.50")!;
    expect([await light(at), await light(at)]).toEqual([null, null]);
    expect(n).toBe(1);
    up = true; clock += 3600_000;
    expect(await light(at)).toBeGreaterThan(0); await light(at);
    expect(n).toBe(2);
  });
  it("keeps to dry land, and to the middle of what lies in a direction", async () => {
    expect([onLand(58.3, 14.55), onLand(58.9, 13.3), onLand(57.5, 18), onLand(58, 13.5), onLand(80, 13)]).toEqual([false, false, false, true, false]);
    // Darker the farther west, with one black spot to the east and water in all of the north.
    const at = placeOf("58.00,13.50")!, seen: number[] = [];
    const nearby = createNearby(async ({ lat, lon }) => { seen.push(lat); return Math.abs(lon - 13.585) < 0.002 ? 0 : 5 + (lon - 13.5) * 4; }, { dry: (lat) => lat < 58.03 });
    const rings = await nearby(at);
    expect(rings.map((r) => r.km)).toEqual([5, 10, 15, 20, 30, 40]);
    expect(rings.every((r) => r.az === 270 || r.az === 225)).toBe(true);
    expect(rings.at(-1)!.ratio).toBeLessThan(rings[0]!.ratio);
    expect(Math.max(...seen)).toBeLessThan(58.03);
  });
});
