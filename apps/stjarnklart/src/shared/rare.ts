import { altAz, bodies, ground, moonFrom } from "./ephemeris";
import { at, addDays, type Night, type Spell } from "./night";
import type { Place } from "./places";
import { apart, D, norm, sum } from "./vec";

/*
 * What is up tonight and not most nights. Jupiter can wait until tomorrow and these can't, so they go before
 * everything else, also when they need a darker place than one's own: then that is what is said.
 */
export type Shower = "quadrantids" | "perseids" | "geminids";
export interface Rare {
  /** The thing in items.ts that it lights. */
  item: "met" | "ecl" | "aur" | "sol";
  from: number; to: number; /** When it is at its best. */ best: number;
  shower?: Shower; /** An eclipse that turns the whole moon red, and not only takes a bite of it. */ total?: boolean; kp?: number;
  /** How much of the sun's width the moon covers, 0 to 1. */ part?: number;
}
/** Hour by hour or so, how disturbed the earth's magnetic field is expected to be: 0 to 9. */
export type Kp = readonly (readonly [number, number])[];
const KP_HOURS = 3;

/** The three rich enough to go out for, by the evening the night begins, and the hour the most fall. */
export const SHOWERS: { name: Shower; evening: string; best: string }[] = [
  { name: "quadrantids", evening: "01-03", best: "05:00" },
  { name: "perseids", evening: "08-12", best: "02:00" },
  { name: "geminids", evening: "12-13", best: "01:00" },
];
/** Degrees between the moon and the middle of the earth's shadow: inside the first it is bitten, inside the second all of it is in the shadow. */
const BITE = 0.95, WHOLE = 0.45;

/** How disturbed it must be for northern lights to be seen from there. In the far north it takes little, but then it is no rarity either. */
export const kpFor = (place: Pick<Place, "lat">) => Math.max(4, Math.round((2 + (67.9 - place.lat) * 0.37) * 3) / 3);

export function rareTonight(night: Night, place: Place, kp: Kp = []): Rare[] {
  if (!night.dark) return [];
  const { dark, steps, date } = night, out: Rare[] = [];

  const shadow = steps.flatMap((s) => {
    if (s.sun > -3 || altAz(moonFrom(s.bodies, s.ground), s.ground)[0] < 3) return [];
    const d = apart(norm(s.bodies.moon), norm(sum([s.bodies.sun, -1])));
    return d < BITE ? [{ t: s.t, d }] : [];
  });
  if (shadow.length) {
    const deep = shadow.reduce((a, b) => (b.d < a.d ? b : a));
    out.push({ item: "ecl", from: shadow[0]!.t, to: shadow.at(-1)!.t, best: deep.t, total: deep.d < WHOLE });
  }

  const need = kpFor(place), storm = kp.filter(([t, v]) => v >= need && t + KP_HOURS * 3600_000 > dark.from && t < dark.to);
  if (storm.length) {
    const top = storm.reduce((a, b) => (b[1] > a[1] ? b : a));
    const inside = (t: number) => Math.min(dark.to, Math.max(dark.from, t));
    out.push({ item: "aur", from: inside(storm[0]![0]), to: inside(storm.at(-1)![0] + KP_HOURS * 3600_000), best: inside(top[0] + (KP_HOURS / 2) * 3600_000), kp: top[1] });
  }

  const shower = SHOWERS.find((s) => s.evening === date.slice(5));
  if (shower) {
    // They fall all night, and more of them towards the morning.
    const best = at(shower.best < "12" ? addDays(date, 1) : date, shower.best);
    out.push({ item: "met", from: dark.from, to: dark.to, best: Math.min(dark.to, Math.max(dark.from, best)), shower: shower.name });
  }
  return out;
}

/** Degrees from the sun's middle to its edge, and the moon's size in earth radii. */
const SUN = 0.2666, MOON = 0.2725;
const MINUTE = 60_000;
/** A bite smaller than this nobody would notice. */
const LEAST = 0.05;
/** The next eclipse of the sun to be seen from a place, if there is one within so many days. Right to a few minutes, and a few hundredths of the sun. */
export function sunEclipse(from: number, days: number, place: Pick<Place, "lat" | "lon">): Rare | null {
  let out: Rare | null = null;
  const step = 5 * MINUTE;
  for (let t = Math.ceil(from / step) * step; t < from + days * 864e5; t += step) {
    const b = bodies(t);
    // Far from each other, and an hour brings them half a degree nearer at most.
    if (apart(b.sun, norm(b.moon)) > 2.5) { if (out) return out; t += 30 * MINUTE; continue; }
    const g = ground(t, place), far = Math.hypot(...sum([b.moon, 1], [g.Z, -1])), moon = Math.asin(MOON / far) / D;
    const part = altAz(b.sun, g)[0] > 1 ? (SUN + moon - apart(b.sun, moonFrom(b, g))) / (2 * SUN) : 0;
    if (part >= LEAST) {
      out ??= { item: "sol", from: t, to: t, best: t, part: 0 };
      out.to = t;
      if (part > out.part!) { out.part = part; out.best = t; }
    } else if (out) return out;
  }
  return out;
}

/** When it is both going on and clear. Null when the clouds are in the way all along; the whole of it when they are unknown. */
export function seenThrough(r: Rare, night: Night): Spell | null {
  if (!night.known) return { from: r.from, to: r.to };
  const parts = night.spells.map((s) => ({ from: Math.max(s.from, r.from), to: Math.min(s.to, r.to) })).filter((s) => s.to > s.from);
  return parts.sort((a, b) => b.to - b.from - (a.to - a.from))[0] ?? null;
}
/** The moon drowns the faint ones. */
export const moonlit = (night: Night) => { const s = night.steps[20]!; return s.bodies.moonLit > 0.6; };
/** From here on out it pays to leave the lamps behind for northern lights and shooting stars. An eclipse is seen from a city square. */
export const wantsDark = (r: Rare, index: number | null) => r.item !== "ecl" && r.item !== "sol" && index !== null && index >= 4;
