import { propagate, twoline2satrec } from "satellite.js";
import { altAz, bodies, ground } from "./ephemeris";
import type { Spell } from "./night";
import { D, dot, norm, sum, type Vec } from "./vec";

/*
 * When the International Space Station can be seen: it is up, the sky is dark here, and up there it is still in the
 * sun. Reckoned from its orbit as it was last measured (two lines of numbers, a "TLE"), which is good for some days,
 * since it is pushed higher now and then.
 */
export type Tle = [string, string];
export interface Spot { t: number; alt: number; az: number }
export interface Pass { from: Spot; top: Spot; to: Spot; /** It goes out in the middle of the sky, in the shadow of the earth. */ fades: boolean; path: Spot[] }

/** Lower than this it is behind trees and haze. */
const LOW = 10;
/** A pass that never gets higher is not worth telling about. */
const WORTH = 18;
const DARK = -6;
/** The times hold for this long after it was measured. After that only the days do, roughly. */
const GOOD_MS = 10 * 864e5;
const MINUTE = 60_000;
const EARTH = 6378.137, FLAT = 1 / 298.257223563, AROUND = 6371;

export const isTle = (v: unknown): v is Tle => Array.isArray(v) && v.length === 2 && v.every((l, i) => typeof l === "string" && l.length === 69 && l.startsWith(`${i + 1} 25544`));
/** When the orbit was measured. */
export function measured([one]: Tle): number {
  const y = Number(one.slice(18, 20)), day = Number(one.slice(20, 32));
  return Date.UTC(2000 + y, 0, 1) + (day - 1) * 864e5;
}

/** Every pass worth looking at from a place between two moments. Nothing beyond what the orbit is good for. */
export function passes(tle: Tle, place: { lat: number; lon: number }, from: number, to: number, { step = 10_000, good = GOOD_MS } = {}): Pass[] {
  const sat = twoline2satrec(...tle), age = measured(tle), out: Pass[] = [];
  const e2 = FLAT * (2 - FLAT), s = Math.sin(place.lat * D), n = EARTH / Math.sqrt(1 - e2 * s * s);
  let path: Spot[] = [], minute = -1, sun: Vec = [1, 0, 0], dark = false;
  const end = (fades: boolean) => {
    const top = path.reduce<Spot | null>((a, b) => (a && a.alt >= b.alt ? a : b), null);
    if (top && top.alt >= WORTH && path.at(-1)!.t - path[0]!.t >= MINUTE) out.push({ from: path[0]!, top, to: path.at(-1)!, fades, path });
    path = [];
  };
  for (let t = Math.max(from, age - good); t <= Math.min(to, age + good); t += step) {
    const g = ground(t, place);
    if (Math.floor(t / MINUTE) !== minute) { minute = Math.floor(t / MINUTE); sun = bodies(t).sun; dark = altAz(sun, g)[0] < DARK; }
    if (!dark) { if (path.length) end(false); continue; }
    const p = propagate(sat, new Date(t))?.position;
    if (!p) return out;
    const at: Vec = [p.x, p.y, p.z];
    // From here, and not from the middle of the earth, which is flatter than a ball.
    const here: Vec = sum([[g.Z[0], g.Z[1], 0], n], [[0, 0, g.Z[2]], n * (1 - e2)]);
    const [alt, az] = altAz(norm(sum([at, 1], [here, -1])), g), along = dot(at, sun);
    const lit = along > 0 || Math.hypot(...sum([at, 1], [sun, -along])) > AROUND;
    if (alt >= LOW && lit) path.push({ t, alt, az }); else if (path.length) end(alt >= LOW);
  }
  if (path.length) end(false);
  return out;
}
/**
 * About when it can be seen again: for weeks at a time every pass is in the shadow of the earth or in daylight. Good
 * to a day or so, which is why it is a day and not a time.
 */
export function returns(tle: Tle, place: { lat: number; lon: number }, from: number, days = 45): number | null {
  for (let i = 0; i < days; i++) {
    const first = passes(tle, place, from + i * 864e5, from + (i + 1) * 864e5, { step: 30_000, good: Infinity })[0];
    if (first) return first.top.t;
  }
  return null;
}
/** The ones that fall in a clear spell. */
export const within = (all: Pass[], s: Spell) => all.filter((p) => p.top.t >= s.from && p.top.t <= s.to);
