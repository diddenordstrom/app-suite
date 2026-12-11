/**
 * Fartlek Wrapped (docs/decisions/fartlek-wrapped.md): a runner's year as one scrolling timeline. This file holds the
 * response contract and the pure rules behind the cards: the distance comparison, the split before and after the first
 * plan, the clock and weather facts and the runner type. The server gathers the numbers (server/wrapped.ts).
 */
import type { ISODate } from "./dates";
import { weekday } from "./dates";

/** A road distance to compare the year's km with. Names differ only where English has its own. */
export interface Distance { from: string; to: string; km: number; fromEn?: string; toEn?: string }

/** Rough road distances, shortest first. Above the last one the year is told as Sweden end to end, times over. */
export const DISTANCES: Distance[] = [
  { from: "Uppsala", to: "Stockholm", km: 70 },
  { from: "Göteborg", to: "Jönköping", km: 150, fromEn: "Gothenburg" },
  { from: "Malmö", to: "Göteborg", km: 275, toEn: "Gothenburg" },
  { from: "Jönköping", to: "Stockholm", km: 320 },
  { from: "Göteborg", to: "Stockholm", km: 470, fromEn: "Gothenburg" },
  { from: "Malmö", to: "Stockholm", km: 610 },
  { from: "Stockholm", to: "Umeå", km: 640 },
  { from: "Stockholm", to: "Luleå", km: 900 },
  { from: "Stockholm", to: "Berlin", km: 1050 },
];
/** Smygehuk to Treriksröset by road, roughly: Sweden end to end. */
export const SWEDEN_KM = 2000;
export const MARATHON_KM = 42.195;

export type DistanceLine =
  | { kind: "marathons"; n: number }
  | { kind: "from"; road: Distance; more: boolean }
  | { kind: "almost"; road: Distance }
  | { kind: "sweden"; times: number };

/**
 * The year's km as a trip: the longest road it covers ("from A to B", with `more` when it went well past it), or
 * "almost" the next one when that is at most 10 % further. Under the shortest road, in marathons.
 */
export function distanceLine(km: number): DistanceLine {
  if (km >= SWEDEN_KM) return { kind: "sweden", times: Math.round((km / SWEDEN_KM) * 10) / 10 };
  const i = DISTANCES.findLastIndex((d) => d.km <= km);
  const next = DISTANCES[i + 1] ?? { from: "Smygehuk", to: "Treriksröset", km: SWEDEN_KM };
  if (km >= next.km * 0.9) return { kind: "almost", road: next };
  if (i < 0) return { kind: "marathons", n: Math.round((km / MARATHON_KM) * 10) / 10 };
  return { kind: "from", road: DISTANCES[i], more: km > DISTANCES[i].km * 1.15 };
}

/** One week of the year: run km and seconds easy (zones 1–2), mid (3) and hard (4–5). */
export interface WrappedWeek { weekStart: ISODate; km: number; low: number; mid: number; high: number; plannedKm: number | null }
export interface SideFacts { weeks: number; kmPerWeek: number; easyShare: number; hardShare: number }
export interface BeforeAfter { split: ISODate; before: SideFacts; after: SideFacts }

/** Weeks needed with running before the first plan, and weeks since it, for the comparison to say anything. */
export const MIN_SIDE_WEEKS = 4;

function side(weeks: WrappedWeek[]): SideFacts {
  const km = weeks.reduce((s, w) => s + w.km, 0);
  const low = weeks.reduce((s, w) => s + w.low, 0), mid = weeks.reduce((s, w) => s + w.mid, 0), high = weeks.reduce((s, w) => s + w.high, 0);
  const all = low + mid + high || 1;
  return { weeks: weeks.length, kmPerWeek: Math.round((km / Math.max(1, weeks.length)) * 10) / 10, easyShare: low / all, hardShare: high / all };
}

/**
 * Before and after the first planned block: the weeks from the year's first run up to the block, against the weeks
 * since (the running week left out, being unfinished). Shares, not hours, since the two sides differ in length.
 * Null when either side has fewer than MIN_SIDE_WEEKS weeks with running, or there was no block.
 */
export function beforeAfter(weeks: WrappedWeek[], split: ISODate | null): BeforeAfter | null {
  if (!split) return null;
  const firstRun = weeks.findIndex((w) => w.km > 0);
  if (firstRun < 0) return null;
  const before = weeks.slice(firstRun).filter((w) => w.weekStart < split);
  const after = weeks.filter((w) => w.weekStart >= split);
  const ran = (ws: WrappedWeek[]) => ws.filter((w) => w.km > 0).length;
  if (ran(before) < MIN_SIDE_WEEKS || ran(after) < MIN_SIDE_WEEKS) return null;
  return { split, before: side(before), after: side(after) };
}

/** When the runs started, from each run's local start time ("YYYY-MM-DD HH:MM:SS"). */
export interface ClockFacts {
  /** Runs by start hour, 0–23. */
  hours: number[];
  /** Runs by weekday, Monday first. */
  days: number[];
  earliest: string | null; latest: string | null;
  /** Share of runs starting 10–14, before 9 and from 17. */
  lunch: number; morning: number; evening: number;
}

export function clockOf(runs: { startTimeLocal: string; date: ISODate }[]): ClockFacts {
  const hours = Array<number>(24).fill(0), days = Array<number>(7).fill(0);
  let earliest: string | null = null, latest: string | null = null;
  for (const r of runs) {
    const hm = r.startTimeLocal.slice(11, 16);
    if (hm.length !== 5) continue;
    hours[Number(hm.slice(0, 2))]++;
    days[(weekday(r.date) + 6) % 7]++;
    if (!earliest || hm < earliest) earliest = hm;
    if (!latest || hm > latest) latest = hm;
  }
  const n = hours.reduce((s, x) => s + x, 0) || 1;
  const share = (from: number, to: number) => hours.slice(from, to).reduce((s, x) => s + x, 0) / n;
  return { hours, days, earliest, latest, lunch: share(10, 14), morning: share(0, 9), evening: share(17, 24) };
}

export interface WeatherFacts {
  runs: number;
  hottest: { tempC: number; date: ISODate };
  coldest: { tempC: number; date: ISODate };
  belowZero: number; belowFive: number;
}
/** Runs with weather needed before the card shows. */
export const MIN_WEATHER_RUNS = 5;

export function weatherOf(runs: { date: ISODate; tempC: number }[]): WeatherFacts | null {
  if (runs.length < MIN_WEATHER_RUNS) return null;
  let hot = runs[0], cold = runs[0];
  for (const r of runs) { if (r.tempC > hot.tempC) hot = r; if (r.tempC < cold.tempC) cold = r; }
  return {
    runs: runs.length,
    hottest: { tempC: Math.round(hot.tempC * 10) / 10, date: hot.date },
    coldest: { tempC: Math.round(cold.tempC * 10) / 10, date: cold.date },
    belowZero: runs.filter((r) => r.tempC < 0).length, belowFive: runs.filter((r) => r.tempC < 5).length,
  };
}

/**
 * The runner type: an adjective from how the time was spent and a noun from when the runs start, each only when it
 * clearly holds. "calm" + "lunch" reads "Den lugna lunchlöparen". The traits behind it are listed with their numbers.
 */
export type PersonaAdj = "calm" | "threshold" | null;
export type PersonaNoun = "lunch" | "morning" | "evening" | "any";
export type TraitId = "easy" | "threshold" | "lunch" | "morning" | "evening" | "plan";
export interface Trait { id: TraitId; value: number; of?: number }
export interface Persona { adj: PersonaAdj; noun: PersonaNoun; traits: Trait[] }

export const PERSONA = { calmShare: 0.6, thresholdShare: 0.06, clockShare: 0.4, planShare: 0.9, planMin: 8 };

export function personaOf(x: { easyShare: number | null; thresholdShare: number; clock: ClockFacts; plan: { sessions: number; done: number } | null }): Persona {
  const traits: Trait[] = [];
  let adj: PersonaAdj = null;
  if (x.easyShare != null && x.easyShare >= PERSONA.calmShare) { adj = "calm"; traits.push({ id: "easy", value: x.easyShare }); }
  else if (x.thresholdShare >= PERSONA.thresholdShare) { adj = "threshold"; traits.push({ id: "threshold", value: x.thresholdShare }); }
  const c = x.clock;
  const clocks = ([["lunch", c.lunch], ["morning", c.morning], ["evening", c.evening]] as const).filter(([, v]) => v >= PERSONA.clockShare);
  clocks.sort((a, b) => b[1] - a[1]);
  const noun: PersonaNoun = clocks[0]?.[0] ?? "any";
  if (clocks[0]) traits.push({ id: clocks[0][0], value: clocks[0][1] });
  const p = x.plan;
  if (p && p.sessions >= PERSONA.planMin && p.done / p.sessions >= PERSONA.planShare) traits.push({ id: "plan", value: p.done, of: p.sessions });
  return { adj, noun, traits };
}

/** Kebnekaise's height, for the climb, and a cinnamon bun's energy, for the kcal (both rounded). */
export const KEBNEKAISE_M = 2097;
export const BUN_KCAL = 280;
/** Shoes are mentioned from this many km in the year: past where a pair starts to wear. */
export const SHOE_KM = 400;
/** A pair usually lasts this many km, at most and at least. */
export const SHOE_LIFE = { low: 500, high: 800 };

export interface WrappedResponse {
  year: number; from: ISODate; to: ISODate;
  /** No runs in the year: the page says so and shows nothing else. */
  empty: boolean;
  totals: {
    km: number; runs: number; durationS: number; prevKm: number | null;
    longest: { km: number; date: ISODate } | null;
    biggestWeek: { km: number; week: number } | null;
    fitness: { now: number; before: number } | null;
    thresholdPace: number | null;
    calmest: { km: number; date: ISODate } | null;
  };
  distance: DistanceLine;
  weeks: WrappedWeek[];
  beforeAfter: BeforeAfter | null;
  zones: {
    secs: number[]; atS: number; overS: number; targetS: number;
    band: { low: number; high: number } | null; targetPace: number | null;
    bestThreshold: { date: ISODate; atS: number } | null;
  };
  plan: { since: ISODate; sessions: number; done: number; key: number; doneKey: number; long: number; doneLong: number; km: number; doneKm: number } | null;
  fun: { elevationM: number; kcal: number | null; heartbeats: number };
  clock: ClockFacts;
  weather: WeatherFacts | null;
  gym: { sessions: number; kg: number; months: number[]; biggestKg: number } | null;
  persona: Persona;
}
