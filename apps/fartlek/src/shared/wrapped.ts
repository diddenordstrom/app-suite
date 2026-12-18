/**
 * Fartlek Wrapped (docs/decisions/fartlek-wrapped.md): a runner's year as one scrolling timeline. This file holds the
 * response contract and the pure rules behind the cards: the distance comparison, the split before and after the first
 * plan, the clock and weather facts and the runner type. The server gathers the numbers (server/wrapped.ts).
 */
import type { ISODate } from "./dates";
import { addDays, weekday } from "./dates";

/** A road distance to compare the year's km with. Names differ only where English has its own. */
/**
 * The year Fartlek Wrapped is offered for on Home on `today`: this year from 1 December, last year until 15 January,
 * else none (docs/decisions/fartlek-wrapped.md).
 */
export function wrappedSeason(today: ISODate): number | null {
  const y = Number(today.slice(0, 4)), md = today.slice(5);
  if (md >= "12-01") return y;
  if (md <= "01-15") return y - 1;
  return null;
}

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
 * The runner type (docs/decisions/fartlek-wrapped.md): an adjective from how the time was spent and a noun, the kind of
 * runner, each only when it clearly holds. "calm" + "lunch" reads "Den lugna lunchlöparen". Every kind that holds gets a
 * score from 0 (just over its threshold) to 1 (as clear as it gets); the highest is the noun and the next two, if any,
 * are "also": what else the year was. Ties go by the order of KINDS. With no kind the noun is "sporadic", or "any" for a
 * runner with a plan that was followed less closely. The traits behind the name are listed with their numbers.
 */
export type PersonaAdj = "calm" | "threshold" | null;
export type ClockNoun = "lunch" | "morning" | "evening" | "any";
export type PersonaKind = "comeback" | "steady" | "planner" | "records" | "longrun" | "hills" | "hardy" | "weekend" | "allround" | "lunch" | "morning" | "evening";
export type PersonaNoun = PersonaKind | "sporadic" | "any";
export type TraitId = "easy" | "threshold" | PersonaKind | "weeks";
export interface Trait { id: TraitId; value: number; of?: number }
export interface Persona { adj: PersonaAdj; noun: PersonaNoun; also: PersonaKind[]; traits: Trait[] }

/** Traits whose value is a share (0–1), shown as a percentage; the others are counts or a rate. */
export const SHARE_TRAITS: TraitId[] = ["easy", "threshold", "lunch", "morning", "evening", "weekend", "longrun", "hardy"];

export const PERSONA = {
  calmShare: 0.6, thresholdShare: 0.06, clockShare: 0.4, planShare: 0.9, planMin: 8,
  /** Weeks without running that make a comeback, and the weeks of running after it that make it one. */
  comebackGap: 8, comebackBack: 8, comebackPrevKm: 30,
  /** Weeks in a row with running. */
  steadyWeeks: 8,
  /** The plan type needs this many sessions for its full score. */
  planFull: 60,
  /** Personal bests. */
  records: 2,
  /** A long run: at least this long and this many times the median run; their share of the km. */
  longKm: 10, longTimes: 1.8, longShare: 0.3, longRuns: 3,
  /** Metres climbed per km, from this many km in the year. */
  hillsPerKm: 20, hillsMinKm: 100,
  /** Share of runs in the cold (under 5 °C), from this many runs with weather. */
  hardyShare: 0.25,
  /** Share of the km on Saturday and Sunday. */
  weekendShare: 0.5,
  /** Gym sessions and runs. */
  gymSessions: 20, allroundRuns: 20,
};

/** Each kind's score: how far its value is from its threshold toward its full mark, 0–1. */
const score = (v: number, from: number, full: number) => Math.min(1, Math.max(0, (v - from) / (full - from)));

/** The clock noun: when most runs start, from CLOCK share, else "any". */
export function clockNounOf(c: ClockFacts): { noun: ClockNoun; share: number } {
  const best = ([["lunch", c.lunch], ["morning", c.morning], ["evening", c.evening]] as const).filter(([, v]) => v >= PERSONA.clockShare).sort((a, b) => b[1] - a[1])[0];
  return best ? { noun: best[0], share: best[1] } : { noun: "any", share: 0 };
}

export interface PersonaIn {
  easyShare: number | null; thresholdShare: number; clock: ClockFacts;
  plan: { sessions: number; done: number } | null;
  /** Whole weeks of the year, oldest first. */
  weeks: WrappedWeek[];
  consistency: Pick<Consistency, "weekStreak">;
  runs: { date: ISODate; km: number; elevationM: number }[];
  prevKm: number | null;
  weather: WeatherFacts | null;
  pbs: number;
  gymSessions: number;
}

/** The longest stretch of weeks without running that is followed by at least `back` weeks with running. */
export function comebackGap(weeks: WrappedWeek[], back: number): number {
  let best = 0;
  for (let i = 0; i < weeks.length;) {
    if (weeks[i].km > 0) { i++; continue; }
    let j = i;
    while (j < weeks.length && weeks[j].km <= 0) j++;
    if (weeks.slice(j).filter((w) => w.km > 0).length >= back) best = Math.max(best, j - i);
    i = j;
  }
  return best;
}

export function personaOf(x: PersonaIn): Persona {
  const traits: Trait[] = [];
  let adj: PersonaAdj = null;
  if (x.easyShare != null && x.easyShare >= PERSONA.calmShare) { adj = "calm"; traits.push({ id: "easy", value: x.easyShare }); }
  else if (x.thresholdShare >= PERSONA.thresholdShare) { adj = "threshold"; traits.push({ id: "threshold", value: x.thresholdShare }); }

  const km = x.runs.reduce((s, r) => s + r.km, 0);
  const found: { id: PersonaKind; score: number; trait: Trait }[] = [];
  const add = (id: PersonaKind, sc: number, trait: Trait) => found.push({ id, score: sc, trait });

  const gap = comebackGap(x.weeks, PERSONA.comebackBack);
  if (gap >= PERSONA.comebackGap && x.prevKm != null && x.prevKm >= PERSONA.comebackPrevKm) add("comeback", score(gap, PERSONA.comebackGap, 26), { id: "comeback", value: gap });
  const streak = x.consistency.weekStreak?.weeks ?? 0;
  if (streak >= PERSONA.steadyWeeks) add("steady", score(streak, PERSONA.steadyWeeks, 40), { id: "steady", value: streak });
  const p = x.plan;
  if (p && p.sessions >= PERSONA.planMin && p.done / p.sessions >= PERSONA.planShare) add("planner", score(p.done / p.sessions, PERSONA.planShare, 1) * Math.min(1, p.sessions / PERSONA.planFull), { id: "planner", value: p.done, of: p.sessions });
  if (x.pbs >= PERSONA.records) add("records", score(x.pbs, PERSONA.records, 5), { id: "records", value: x.pbs });
  const sorted = x.runs.map((r) => r.km).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const long = x.runs.filter((r) => r.km >= PERSONA.longKm && r.km >= median * PERSONA.longTimes);
  const longShare = km ? long.reduce((s, r) => s + r.km, 0) / km : 0;
  if (long.length >= PERSONA.longRuns && longShare >= PERSONA.longShare) add("longrun", score(longShare, PERSONA.longShare, 0.6), { id: "longrun", value: longShare });
  const perKm = km ? x.runs.reduce((s, r) => s + r.elevationM, 0) / km : 0;
  if (km >= PERSONA.hillsMinKm && perKm >= PERSONA.hillsPerKm) add("hills", score(perKm, PERSONA.hillsPerKm, 40), { id: "hills", value: Math.round(perKm) });
  const w = x.weather;
  if (w && w.belowFive / w.runs >= PERSONA.hardyShare) add("hardy", score(w.belowFive / w.runs, PERSONA.hardyShare, 0.6), { id: "hardy", value: w.belowFive / w.runs });
  const weekendKm = km ? x.runs.filter((r) => { const d = weekday(r.date); return d === 0 || d === 6; }).reduce((s, r) => s + r.km, 0) / km : 0;
  if (weekendKm >= PERSONA.weekendShare) add("weekend", score(weekendKm, PERSONA.weekendShare, 0.8), { id: "weekend", value: weekendKm });
  if (x.gymSessions >= PERSONA.gymSessions && x.runs.length >= PERSONA.allroundRuns) add("allround", score(x.gymSessions, PERSONA.gymSessions, 80), { id: "allround", value: x.gymSessions });
  const clock = clockNounOf(x.clock);
  if (clock.noun !== "any") add(clock.noun, score(clock.share, PERSONA.clockShare, 0.9), { id: clock.noun, value: clock.share });

  // Stable sort: equal scores keep the order they were added in, which is the order of the kinds above.
  found.sort((a, b) => b.score - a.score);
  const top = found[0];
  const planned = !!p && p.sessions >= PERSONA.planMin;
  const noun: PersonaNoun = top ? top.id : planned ? "any" : "sporadic";
  if (top) traits.push(top.trait);
  else {
    const first = x.weeks.findIndex((wk) => wk.km > 0);
    if (first >= 0) { const since = x.weeks.slice(first); traits.push({ id: "weeks", value: since.filter((wk) => wk.km > 0).length, of: since.length }); }
  }
  // What else the year was, each with its own number.
  const also = found.slice(1, 3);
  traits.push(...also.map((f) => f.trait));
  return { adj, noun, also: also.map((f) => f.id), traits };
}

/** Kebnekaise's height, for the climb, and a cinnamon bun's energy, for the kcal (both rounded). */
export const KEBNEKAISE_M = 2097;
export const BUN_KCAL = 280;
/** Without a weigh-in the year's kcal is estimated from this weight, and the card says so. */
export const ASSUMED_KG = 80;
/** Shoes are mentioned from this many km in the year: past where a pair starts to wear. */
export const SHOE_KM = 400;
/** A pair usually lasts this many km, at most and at least. */
export const SHOE_LIFE = { low: 500, high: 800 };

/** A pair's limit when the runner set none, in km. */
export const SHOE_DEFAULT_LIMIT_KM = 700;
/** From this share of the limit the heading says the pair has done its job. */
export const SHOE_WORN_SHARE = 0.85;
/** Active pairs shown, the most used first. */
export const SHOE_PAIRS_SHOWN = 3;
/**
 * The pace behind the countdown: km per day over the last `weeks` weeks. It counts as stable with running in at least
 * `minWeeks` of them, weekly km varying by at most `maxCv` (standard deviation over mean) and at least `minKmPerDay`.
 */
export const SHOE_PACE = { weeks: 6, minWeeks: 5, maxCv: 0.5, minKmPerDay: 0.5 };

export interface ShoeIn { name: string; model: string | null; distanceM: number; limitM: number | null; firstUsed: ISODate | null; retired: boolean }
export interface WrappedShoe { name: string; model: string | null; km: number; limitKm: number; ownLimit: boolean; share: number }
export interface WrappedShoes {
  /** The 1–3 most used active pairs, most km first. */
  pairs: WrappedShoe[];
  /** Index in `pairs` of the most worn pair (largest share of its limit). */
  worn: number;
  /** Past SHOE_WORN_SHARE of its limit. */
  tired: boolean;
  /** Days until the most worn pair reaches its own limit at the recent pace; null unless both hold. */
  countdown: { days: number; kmPerDay: number } | null;
}

/** Km per day over the last SHOE_PACE.weeks weeks up to `to`, or null when the weeks are too uneven to go by. */
export function steadyPace(runs: { date: ISODate; km: number }[], to: ISODate): number | null {
  const weeks = Array<number>(SHOE_PACE.weeks).fill(0);
  const from = addDays(to, -(SHOE_PACE.weeks * 7 - 1));
  for (const r of runs) {
    if (r.date < from || r.date > to) continue;
    const back = Math.floor((Date.parse(to) - Date.parse(r.date)) / 86400000 / 7);
    weeks[back] += r.km;
  }
  if (weeks.filter((km) => km > 0).length < SHOE_PACE.minWeeks) return null;
  const mean = weeks.reduce((s, x) => s + x, 0) / weeks.length;
  const sd = Math.sqrt(weeks.reduce((s, x) => s + (x - mean) ** 2, 0) / weeks.length);
  const perDay = mean / 7;
  if (sd / mean > SHOE_PACE.maxCv || perDay < SHOE_PACE.minKmPerDay) return null;
  return Math.round(perDay * 100) / 100;
}

/**
 * The shoe card's facts: active pairs only, the most used ones, the most worn of them and, when the pair has the
 * runner's own limit and the pace is steady, the days left at that pace. Null without an active pair.
 */
export function shoesOf(pairs: ShoeIn[], kmPerDay: number | null): WrappedShoes | null {
  const active = pairs.filter((p) => !p.retired).map((p): WrappedShoe => {
    const km = Math.round(p.distanceM / 100) / 10;
    const limitKm = p.limitM && p.limitM > 0 ? Math.round(p.limitM / 1000) : SHOE_DEFAULT_LIMIT_KM;
    return { name: p.name, model: p.model, km, limitKm, ownLimit: !!p.limitM && p.limitM > 0, share: km / limitKm };
  });
  if (!active.length) return null;
  const byKm = [...active].sort((a, b) => b.km - a.km);
  const mostWorn = [...active].sort((a, b) => b.share - a.share || b.km - a.km)[0];
  const shown = byKm.slice(0, SHOE_PAIRS_SHOWN);
  if (!shown.includes(mostWorn)) shown[shown.length - 1] = mostWorn;
  shown.sort((a, b) => b.km - a.km);
  const left = mostWorn.limitKm - mostWorn.km;
  const countdown = mostWorn.ownLimit && kmPerDay && left > 0 ? { days: Math.max(1, Math.ceil(left / kmPerDay)), kmPerDay } : null;
  return { pairs: shown, worn: shown.indexOf(mostWorn), tired: mostWorn.share >= SHOE_WORN_SHARE, countdown };
}

/**
 * Consistency, the look-backs' classic: the longest run of weeks with running (whole weeks only, as in `weeks`), days
 * with a run, the longest run of days in a row and km per month. The card shows from CONSISTENCY.minRuns runs, and
 * leads with the weeks in a row from CONSISTENCY.minWeeks, else with the best month.
 */
export const CONSISTENCY = { minRuns: 10, minWeeks: 4 };
export interface Consistency {
  activeDays: number;
  weekStreak: { weeks: number; from: ISODate; to: ISODate } | null;
  dayStreak: { days: number; from: ISODate } | null;
  /** True when every whole week from the first run on had running. */
  everyWeek: boolean;
  /** Run km by month, January first. */
  months: number[];
}

export function consistencyOf(runs: { date: ISODate; km: number }[], weeks: WrappedWeek[]): Consistency {
  const months = Array<number>(12).fill(0);
  for (const r of runs) months[Number(r.date.slice(5, 7)) - 1] += r.km;
  const days = [...new Set(runs.map((r) => r.date))].sort();
  let dayStreak: Consistency["dayStreak"] = null;
  for (let i = 0, start = 0; i < days.length; i++) {
    if (i > 0 && addDays(days[i - 1], 1) !== days[i]) start = i;
    const n = i - start + 1;
    if (!dayStreak || n > dayStreak.days) dayStreak = { days: n, from: days[start] };
  }
  let weekStreak: Consistency["weekStreak"] = null;
  for (let i = 0, start = -1; i < weeks.length; i++) {
    if (weeks[i].km <= 0) { start = -1; continue; }
    if (start < 0) start = i;
    const n = i - start + 1;
    if (!weekStreak || n > weekStreak.weeks) weekStreak = { weeks: n, from: weeks[start].weekStart, to: weeks[i].weekStart };
  }
  const first = weeks.findIndex((w) => w.km > 0);
  const everyWeek = first >= 0 && weeks.length - first >= CONSISTENCY.minWeeks && weeks.slice(first).every((w) => w.km > 0);
  return { activeDays: days.length, weekStreak, dayStreak, everyWeek, months: months.map((km) => Math.round(km * 10) / 10) };
}

/**
 * The year's fastest times (docs/decisions/fartlek-wrapped.md), from the stored fastest time per distance and run. 400 and 800 m
 * only from 1 s data: from the ~5 s stream it is too coarse. A personal best beats every earlier run at that distance;
 * otherwise last year's best is given for a comparison the card shows only when this year was faster. The GAP time is
 * the year's best grade-adjusted one, shown when it is RECORDS.gapShare faster than the real time (the hills cost time).
 */
export const RECORDS = { gapShare: 0.02, shortM: 1000 };
export interface RecordIn { distanceM: number; timeS: number; gapTimeS: number | null; fine: boolean; date: ISODate }
export interface WrappedRecord { distanceM: number; timeS: number; date: ISODate; pb: boolean; prevYearS: number | null; gapTimeS: number | null }

export function recordsOf(efforts: RecordIn[], from: ISODate, to: ISODate): WrappedRecord[] {
  const year = Number(from.slice(0, 4));
  const out: WrappedRecord[] = [];
  const distances = [...new Set(efforts.map((e) => e.distanceM))].sort((a, b) => a - b);
  for (const d of distances) {
    const rows = efforts.filter((e) => e.distanceM === d && (d >= RECORDS.shortM || e.fine));
    const inYear = rows.filter((e) => e.date >= from && e.date <= to);
    if (!inYear.length) continue;
    const best = inYear.reduce((a, b) => (b.timeS < a.timeS ? b : a));
    const before = rows.filter((e) => e.date < from);
    const prev = rows.filter((e) => e.date >= `${year - 1}-01-01` && e.date < from);
    const gaps = inYear.flatMap((e) => (e.gapTimeS != null ? [e.gapTimeS] : []));
    const gap = gaps.length ? Math.min(...gaps) : null;
    out.push({
      distanceM: d, timeS: best.timeS, date: best.date,
      pb: before.length > 0 && before.every((e) => e.timeS > best.timeS),
      prevYearS: prev.length ? Math.min(...prev.map((e) => e.timeS)) : null,
      gapTimeS: gap != null && gap <= best.timeS * (1 - RECORDS.gapShare) ? gap : null,
    });
  }
  return out;
}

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
  /** `kcalAssumedKg`: the weight the kcal were estimated from when the runner has no weigh-in (`ASSUMED_KG`), else null. */
  fun: { elevationM: number; kcal: number | null; kcalAssumedKg?: number | null; heartbeats: number };
  clock: ClockFacts;
  weather: WeatherFacts | null;
  gym: { sessions: number; kg: number; months: number[]; biggestKg: number } | null;
  /** The runner's shoes as they stand now, from synced gear; only for the running year. */
  shoes: WrappedShoes | null;
  consistency: Consistency;
  /** The year's fastest time per distance, shortest first. */
  records: WrappedRecord[];
  persona: Persona;
}
