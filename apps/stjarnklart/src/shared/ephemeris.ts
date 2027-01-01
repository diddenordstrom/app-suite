import { cross, D, dot, clamp, norm, sum, type Vec } from "./vec";

/*
 * Where the sun, the moon and the planets are, after Paul Schlyter's method ("How to compute planetary positions"):
 * within a tenth of a degree from 1900 to 2050, which is far finer than an eye or a phone's compass.
 * Directions are in the stars' own frame (equator and equinox of J2000), so they can be drawn among them.
 */
export const PLANETS = ["Venus", "Jupiter", "Mars", "Saturnus", "Merkurius"] as const;
export type Planet = (typeof PLANETS)[number];

const sin = (x: number) => Math.sin(x * D), cos = (x: number) => Math.cos(x * D);
/** N, i, w, a, e, M: each a value and its change per day. */
type Orbit = readonly [number, number, number, number, number, number, number, number, number, number, number, number];
const ORBIT: Record<Planet | "moon", Orbit> = {
  Merkurius: [48.3313, 3.24587e-5, 7.0047, 5e-8, 29.1241, 1.01444e-5, 0.387098, 0, 0.205635, 5.59e-10, 168.6562, 4.0923344368],
  Venus: [76.6799, 2.4659e-5, 3.3946, 2.75e-8, 54.891, 1.38374e-5, 0.72333, 0, 0.006773, -1.302e-9, 48.0052, 1.6021302244],
  Mars: [49.5574, 2.11081e-5, 1.8497, -1.78e-8, 286.5016, 2.92961e-5, 1.523688, 0, 0.093405, 2.516e-9, 18.6021, 0.5240207766],
  Jupiter: [100.4542, 2.76854e-5, 1.303, -1.557e-7, 273.8777, 1.64505e-5, 5.20256, 0, 0.048498, 4.469e-9, 19.895, 0.0830853001],
  Saturnus: [113.6634, 2.3898e-5, 2.4886, -1.081e-7, 339.3939, 2.97661e-5, 9.55475, 0, 0.055546, -9.499e-9, 316.967, 0.0334442282],
  moon: [125.1228, -0.0529538083, 5.1454, 0, 318.0634, 0.1643573223, 60.2666, 0, 0.0549, 0, 115.3654, 13.0649929509],
};
const TILT = 23.4393;
const days = (ms: number) => ms / 864e5 + 2440587.5 - 2451543.5;

function kepler(M: number, e: number, a: number): [number, number] {
  const m = ((M % 360) + 360) % 360;
  let E = m + (e / D) * sin(m) * (1 + e * cos(m));
  for (let i = 0; i < 6; i++) E -= (E - (e / D) * sin(E) - m) / (1 - e * cos(E));
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E);
  return [Math.atan2(y, x) / D, Math.hypot(x, y)];
}
/** Longitude, latitude and distance on the ecliptic. */
function orbit(k: Planet | "moon", d: number): [number, number, number] {
  const o = ORBIT[k], g = (i: number) => o[i]! + o[i + 1]! * d;
  const N = g(0), i = g(2), [v, r] = kepler(g(10), g(8), g(6)), u = v + g(4);
  const x = r * (cos(N) * cos(u) - sin(N) * sin(u) * cos(i)), y = r * (sin(N) * cos(u) + cos(N) * sin(u) * cos(i));
  return [Math.atan2(y, x) / D, Math.atan2(r * sin(u) * sin(i), Math.hypot(x, y)) / D, r];
}
const xyz = (l: number, b: number, r: number): Vec => [r * cos(l) * cos(b), r * sin(l) * cos(b), r * sin(b)];
/** From the ecliptic of the date to the equator of J2000. */
function equator(v: Vec, d: number): Vec {
  const p = -3.82394e-5 * d, x = v[0] * cos(p) - v[1] * sin(p), y = v[0] * sin(p) + v[1] * cos(p);
  return [x, y * cos(TILT) - v[2] * sin(TILT), y * sin(TILT) + v[2] * cos(TILT)];
}

export interface Bodies { sun: Vec; /** From the middle of the earth, in earth radii. */ moon: Vec; /** How much of it is lit, 0 to 1. */ moonLit: number; planets: Record<Planet, Vec> }

export function bodies(ms: number): Bodies {
  const d = days(ms), Ms = 356.047 + 0.9856002585 * d, ws = 282.9404 + 4.70935e-5 * d;
  const [vs, rs] = kepler(Ms, 0.016709 - 1.151e-9 * d, 1), ls = vs + ws, S = xyz(ls, 0, rs);
  const Mj = 19.895 + 0.0830853001 * d, Ma = 316.967 + 0.0334442282 * d;
  const planets = {} as Record<Planet, Vec>;
  for (const k of PLANETS) {
    let [l, b] = orbit(k, d);
    const r = orbit(k, d)[2];
    if (k === "Jupiter") l += -0.332 * sin(2 * Mj - 5 * Ma - 67.6) - 0.056 * sin(2 * Mj - 2 * Ma + 21) + 0.042 * sin(3 * Mj - 5 * Ma + 21) - 0.036 * sin(Mj - 2 * Ma) + 0.022 * cos(Mj - Ma) + 0.023 * sin(2 * Mj - 3 * Ma + 52) - 0.016 * sin(Mj - 5 * Ma - 69);
    if (k === "Saturnus") {
      l += 0.812 * sin(2 * Mj - 5 * Ma - 67.6) - 0.229 * cos(2 * Mj - 4 * Ma - 2) + 0.119 * sin(Mj - 2 * Ma - 3) + 0.046 * sin(2 * Mj - 6 * Ma - 69) + 0.014 * sin(Mj - 3 * Ma + 32);
      b += -0.02 * cos(2 * Mj - 4 * Ma - 2) + 0.018 * sin(2 * Mj - 6 * Ma - 49);
    }
    planets[k] = norm(equator(sum([xyz(l, b, r), 1], [S, 1]), d));
  }
  let [l, b, r] = orbit("moon", d);
  const Mm = 115.3654 + 13.0649929509 * d, Nm = 125.1228 - 0.0529538083 * d, Lm = Mm + 318.0634 + 0.1643573223 * d + Nm, E = Lm - (Ms + ws), F = Lm - Nm;
  l += -1.274 * sin(Mm - 2 * E) + 0.658 * sin(2 * E) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * E) - 0.057 * sin(Mm - 2 * E + Ms) + 0.053 * sin(Mm + 2 * E) + 0.046 * sin(2 * E - Ms) + 0.041 * sin(Mm - Ms) - 0.035 * sin(E) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * E) + 0.011 * sin(Mm - 4 * E);
  b += -0.173 * sin(F - 2 * E) - 0.055 * sin(Mm - F - 2 * E) - 0.046 * sin(Mm + F - 2 * E) + 0.033 * sin(F + 2 * E) + 0.017 * sin(2 * Mm + F);
  r += -0.58 * cos(Mm - 2 * E) - 0.46 * cos(2 * E);
  return { sun: norm(equator(S, d)), moon: equator(xyz(l, b, r), d), moonLit: (1 - cos(l - ls) * cos(b)) / 2, planets };
}

/** Up, east and north where one stands, in the stars' frame. */
export interface Ground { Z: Vec; E: Vec; N: Vec }
export function ground(ms: number, place: { lat: number; lon: number }): Ground {
  const a = (280.46061837 + 360.98564736629 * (ms / 864e5 + 2440587.5 - 2451545) + place.lon) * D, p = place.lat * D;
  const Z: Vec = [Math.cos(p) * Math.cos(a), Math.cos(p) * Math.sin(a), Math.sin(p)], E: Vec = [-Math.sin(a), Math.cos(a), 0];
  return { Z, E, N: cross(Z, E) };
}
/** Degrees over the horizon, and the bearing with north as 0 and east as 90. */
export const altAz = (v: Vec, g: Ground): [alt: number, az: number] => [Math.asin(clamp(dot(v, g.Z), -1, 1)) / D, ((Math.atan2(dot(v, g.E), dot(v, g.N)) / D) + 360) % 360];
/** The moon as seen from the ground: it is near enough for that to matter by a degree. */
export const moonFrom = (b: Bodies, g: Ground): Vec => norm(sum([b.moon, 1], [g.Z, -1]));
