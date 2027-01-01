import { altAz, bodies, type Bodies, ground, type Ground } from "./ephemeris";
import { darkFor, type Item, ITEMS, lowest, type StarName, where } from "./items";
import { ease } from "./light";
import type { Place } from "./places";

/*
 * One night, from four in the afternoon to eight in the morning, in quarters of an hour: how dark it is, how cloudy,
 * and when each thing stands best. Used by the app for tonight and by the server for the notification, so they agree.
 */
export const ZONE = "Europe/Stockholm";
const HOUR = 3600_000, QUARTER = HOUR / 4;
export const STEPS = 65;
/** At most this much of the sky covered, in percent, counts as clear. */
export const CLEAR = 35;
/** A clear spell shorter than this is not worth putting shoes on for. */
export const SPELL_MS = HOUR;

const PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** The Swedish date and time, wherever the phone or the server thinks it is. */
export function local(ms: number): { date: string; time: string } {
  const p = Object.fromEntries(PARTS.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** The moment a Swedish clock shows this. */
export function at(date: string, time: string): number {
  const want = Date.parse(`${date}T${time}:00Z`);
  let t = want;
  for (let i = 0; i < 2; i++) { const l = local(t); t += want - Date.parse(`${l.date}T${l.time}:00Z`); }
  return t;
}
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The date the night began: until eight in the morning it is still last night. */
export function nightOf(ms: number): string {
  const l = local(ms);
  return l.time < "08:00" ? addDays(l.date, -1) : l.date;
}

export interface Step { t: number; ground: Ground; bodies: Bodies; /** The sun's height. */ sun: number; /** Percent of the sky covered; null when unknown. */ cloud: number | null }
export interface Spell { from: number; to: number }
export interface Best { step: number; alt: number; az: number }
/** Percent covered, by the hour it is for (ms). */
export type Clouds = ReadonlyMap<number, number>;
export interface Night { date: string; place: Place; steps: Step[]; /** Dark and clear; the whole dark when the clouds are unknown. */ spells: Spell[]; /** Dark at all, clouds aside. */ dark: Spell | null; known: boolean }

/** Between two hours the cover is somewhere between theirs. */
function coverAt(clouds: Clouds, t: number): number | null {
  const a = Math.floor(t / HOUR) * HOUR, x = clouds.get(a), y = clouds.get(a + HOUR);
  return x === undefined ? null : y === undefined ? x : x + ((y - x) * (t - a)) / HOUR;
}
const DARK = -8;

export function createNight(date: string, place: Place, clouds: Clouds = new Map()): Night {
  const start = at(date, "16:00");
  const steps = Array.from({ length: STEPS }, (_, i): Step => {
    const t = start + i * QUARTER, g = ground(t, place), b = bodies(t);
    return { t, ground: g, bodies: b, sun: altAz(b.sun, g)[0], cloud: coverAt(clouds, t) };
  });
  const dark = steps.filter((s) => s.sun < DARK);
  const known = dark.length > 0 && dark.every((s) => s.cloud !== null);
  const spells: Spell[] = [];
  let open: Spell | null = null;
  for (const s of steps) {
    if (s.sun < DARK && (!known || s.cloud! <= CLEAR)) { if (open) open.to = s.t; else spells.push((open = { from: s.t, to: s.t })); } else open = null;
  }
  return { date, place, steps, known, dark: dark.length ? { from: dark[0]!.t, to: dark.at(-1)!.t } : null, spells: spells.filter((s) => s.to - s.from >= SPELL_MS) };
}

/**
 * When something stands best: high, and rather in the evening than in the middle of the night. `within` narrows it to a
 * clear spell. Mercury and Venus are often only up in the dusk, before the dark a spell is counted from, so a spell may
 * be looked at a little early.
 */
export function best(x: Item, night: Night, within?: Spell): Best | null {
  let top: (Best & { score: number }) | null = null;
  night.steps.forEach((s, i) => {
    if (within && (s.t < within.from || s.t > within.to)) return;
    if (s.sun > darkFor(x)) return;
    const v = where(x, s.bodies);
    if (!v) return;
    const [alt, az] = altAz(v, s.ground);
    if (alt < lowest(x)) return;
    const evening = i >= 4 && i <= 28;
    const score = Math.min(alt, 60) + (evening ? 60 : 0) - Math.abs(i - 20) * 0.5;
    if (!top || score > top.score) top = { step: i, alt, az, score };
  });
  return top;
}
/** In the longest clear spell if there is one, else as if the sky were clear. */
export const longest = (spells: Spell[]): Spell | undefined => [...spells].sort((a, b) => b.to - b.from - (a.to - a.from))[0];
export function bestTonight(x: Item, night: Night): Best | null {
  const within = night.known ? longest(night.spells) : undefined;
  return best(x, night, within) ?? null;
}

const BY_ORION: ReadonlySet<StarName> = new Set<StarName>(["Rigel", "Betelgeuse", "Alnitak", "Alnilam", "Mintaka", "Bellatrix"]);
const BY_BEAR: ReadonlySet<StarName> = new Set<StarName>(["Dubhe", "Merak", "Alkaid", "Mizar", "Alioth"]);
/** Is there something on the way that has been found before? Then it is easier to find from. */
const nearKnown = (x: Item, found: ReadonlySet<string>) => (x.from ?? []).some((f) => typeof f === "string" && (found.has(f) || (found.has("Ori") && BY_ORION.has(f)) || (found.has("UMa") && BY_BEAR.has(f))));
/** What is hard from here is suggested later. */
const HARD = { easy: 0, fair: 5, hard: 16, dark: 16, luck: 28 } as const;
/** What is gone in three weeks goes before what is up all winter: planets above all, since the stars are back next year and a planet may not be. */
const SOON_DAYS = 21, LEAVING = { planet: 45, other: 12 };
const LIKED: Record<Item["kind"], number> = { planet: 36, constellation: 10, star: 4, galaxy: 15, fuzzy: 4, moment: 0 };

export interface Suggestion { item: Item; best: Best }
/** Up to `n` not found yet, of different kinds if it can be helped: about to leave, easy from there (`limit`, light.ts), high up and near something known first. What is rare has a place of its own before these (rare.ts). */
export function suggest(night: Night, found: ReadonlySet<string>, { n = 3, within, limit = null }: { n?: number; within?: Spell; limit?: number | null } = {}): Suggestion[] {
  const later = createNight(addDays(night.date, SOON_DAYS), night.place);
  const every = ITEMS.filter((x) => !found.has(x.id)).flatMap((item) => {
    const b = within ? best(item, night, within) : bestTonight(item, night);
    if (!b) return [];
    const score = (b.step >= 4 && b.step <= 28 ? 40 : 0) - HARD[ease(item, limit)] + LIKED[item.kind] + Math.min(b.alt, 50) * 0.3 + (nearKnown(item, found) ? 10 : 0) + (best(item, later) ? 0 : item.kind === "planet" ? LEAVING.planet : LEAVING.other);
    return [{ item, best: b, score }];
  }).sort((a, b) => b.score - a.score);
  // What drowns in the light there comes up only when nothing else is left, and never as a reason to go out.
  const seen = every.filter((s) => ease(s.item, limit) !== "dark"), all = seen.length || within ? seen : every;
  const out: typeof all = [];
  for (const s of all) if (out.length < n && !out.some((o) => o.item.kind === s.item.kind)) out.push(s);
  for (const s of all) if (out.length < n && !out.includes(s)) out.push(s);
  return out.map(({ item, best }) => ({ item, best }));
}

/** The next night with a clear spell, as far as the forecast reaches. */
export function nextClear(date: string, place: Place, clouds: Clouds, days = 6): Night | null {
  for (let i = 1; i <= days; i++) {
    const n = createNight(addDays(date, i), place, clouds);
    if (n.known && n.spells.length) return n;
  }
  return null;
}

/** When something that is not up tonight comes back: the month, and whether it is an evening or a morning thing. */
export function comesBack(x: Item, place: Place, after: string): { year: number; month: number; evening: boolean } | null {
  let [year, month] = after.split("-").map(Number) as [number, number];
  for (let i = 0; i < 30; i++) {
    const day = `${year}-${String(month).padStart(2, "0")}-15`;
    if (day > after) for (const evening of [true, false]) {
      const middle = at(evening ? day : addDays(day, 1), evening ? "21:00" : "05:00");
      for (let h = -3; h <= 2; h++) {
        const t = middle + h * HOUR, g = ground(t, place), b = bodies(t), v = where(x, b);
        if (v && altAz(b.sun, g)[0] < darkFor(x) && altAz(v, g)[0] > lowest(x)) return { year, month, evening };
      }
    }
    if (++month > 12) { month = 1; year++; }
  }
  return null;
}
