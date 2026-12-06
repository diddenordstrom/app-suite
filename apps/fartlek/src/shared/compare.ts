import { addDays, type ISODate } from "./dates";
import type { AwayPeriod } from "./away";
import { TRAINING_WEEKS } from "./bestefforts";
import { MARATHON_M, TANDA_VALID_S, tandaMarathon, vickersMarathon } from "./racemodels";

/*
 * The scenario comparison (docs/decisions/fartlek-scenarios.md): the runner's own simulator input plus one change per
 * column, and what each simulated road comes to. Pure: the server builds the input from the user and runs the simulator.
 */

/** What a column changes in the runner's input. Every field is optional, so one column can combine several. */
export interface ScenarioChange {
  /** Shown as the column's name; never read by the engine. */
  label?: string;
  runDays?: number[];
  longRunDay?: number;
  /** Start the plan this many weeks later, the race where it is: the weeks in between run like the last four. */
  startLater?: number;
  /** The peak-week cap in km; null = no cap. */
  peakKm?: number | null;
  /** The rhythm where no race decides it. */
  rhythm?: "1:1" | "2:1" | "3:1";
  gymDays?: number[];
  doubles?: "off" | "gym" | "all";
  /** Absence periods added to the runner's own. */
  awayAdd?: AwayPeriod[];
  /** The ids of the runner's absence periods left out. */
  awayRemove?: number[];
}

/** The part of the simulator's input (`SimInput` in server/simulate.ts) a change touches. */
export interface ScenarioInput {
  history: number[];
  runDays?: number[];
  longRunDay?: number;
  gymDays?: number[];
  doubles?: "off" | "gym" | "all";
  rhythm?: "1:1" | "2:1" | "3:1";
  start?: ISODate;
  race?: { inWeeks: number; peakKm?: number };
  away?: AwayPeriod[];
}

export const COMPARE = {
  /** Changes in one comparison; the baseline is column 0 on top of them. */
  maxChanges: 4,
  /** The weeks a later start is filled with run like the mean of this many last weeks. */
  laterFromWeeks: 4,
  /** Runs counted as long ones in the summary, in km. */
  longKm: 30,
} as const;

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The input with the change applied. A long-run day that is no longer a run day moves to Sunday, else to the last run day
 * of the week (Monday first). A later start fills the weeks in between with the mean of the last weeks and moves the race
 * that many weeks closer; `race.inWeeks` under 1 is left for the input check to refuse.
 */
export function applyChange<T extends ScenarioInput>(input: T, change: ScenarioChange): T {
  const out: T = { ...input, history: [...input.history], ...(input.race ? { race: { ...input.race } } : {}), ...(input.away ? { away: [...input.away] } : {}) };
  if (change.runDays) {
    out.runDays = [...new Set(change.runDays)].sort((a, b) => a - b);
    const long = change.longRunDay ?? out.longRunDay ?? 0;
    out.longRunDay = out.runDays.includes(long) ? long : out.runDays.includes(0) ? 0 : [...out.runDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).at(-1)!;
  } else if (change.longRunDay !== undefined) out.longRunDay = change.longRunDay;
  if (change.gymDays) out.gymDays = [...new Set(change.gymDays)].sort((a, b) => a - b);
  if (change.doubles) out.doubles = change.doubles;
  if (change.rhythm) out.rhythm = change.rhythm;
  if (change.peakKm !== undefined && out.race) {
    if (change.peakKm == null) delete out.race.peakKm;
    else out.race.peakKm = change.peakKm;
  }
  if (change.startLater) {
    const n = change.startLater;
    const last = input.history.slice(-COMPARE.laterFromWeeks);
    const mean = last.length ? r1(last.reduce((a, x) => a + x, 0) / last.length) : 0;
    out.history = [...input.history, ...Array.from({ length: n }, () => mean)].slice(-26);
    if (out.start) out.start = addDays(out.start, 7 * n);
    if (out.race) out.race.inWeeks -= n;
  }
  if (change.awayRemove?.length || change.awayAdd?.length) {
    const gone = new Set(change.awayRemove ?? []);
    out.away = [...(out.away ?? []).filter((p) => p.id == null || !gone.has(p.id)), ...(change.awayAdd ?? [])];
  }
  return out;
}

/** A simulated week, as the summary reads it (`SimWeek` in server/simulate.ts). */
export interface ScenarioWeek {
  weekStart: ISODate; role: string; km: number; longKm: number | null; runSecs: number;
  /** The sessions as short codes (`SimWeek.sessions`): T8.6[3x8] is a threshold or undertröskel session. */
  sessions?: string;
}
/** A simulated road, as the summary reads it (`SimResult`). */
export interface ScenarioSim {
  weeks: ScenarioWeek[];
  race: { date: ISODate; distanceKm: number } | null;
  raceForm: number | null;
  notes: string[];
  road: { trackShort: { wip: number; target: number; reached: number }[] } | null;
}

/** The volume-based race prediction (Tanda; Vickers where there is a Riegel time), named as such in the view. */
export interface ScenarioPrediction {
  /** Mean weekly km and mean planned pace (s/km) over the `TRAINING_WEEKS` weeks before the race week. */
  weeklyKm: number;
  meanPaceSecPerKm: number | null;
  tanda: { seconds: number; outsideValidated: boolean } | null;
  vickers: number | null;
  /** The fastest and slowest of the estimates. */
  low: number;
  high: number;
  goalSeconds: number | null;
}

export interface ScenarioSummary {
  weeks: number;
  totalKm: number;
  peakWeekKm: number;
  longestRunKm: number;
  /** Long runs of `COMPARE.longKm` km or more. */
  longRuns30: number;
  /** The marathon long-run track's targets the road falls short of (`RaceRoad.trackShort`). */
  trackShort: { wip: number; target: number; reached: number }[];
  lighterWeeks: number;
  /** Weeks with two or more threshold or undertröskel sessions (five run days and up give a second one, docs/decisions/fartlek-second-threshold.md): what a volume row can't show. */
  twoQualityWeeks: number;
  raceForm: number | null;
  notes: string[];
  kmPerWeek: number[];
  prediction: ScenarioPrediction | null;
}

/** Within this share of the marathon the marathon models apply, scaled by distance (as `predictRace` does). */
const MARATHON_BAND = 0.02;

/**
 * The volume-based prediction for a marathon: Tanda from the mean weekly km and mean planned pace of the 8 weeks before
 * the race week, Vickers from the same km and the runner's Riegel marathon time (from their real best efforts: the
 * simulation never changes it). Weeks before the plan's start come from `history` (km only); null for other distances,
 * or with no simulated week before the race.
 */
export function scenarioPrediction(sim: ScenarioSim, history: number[], o: { goalSeconds?: number | null; riegelMarathonS?: number | null } = {}): ScenarioPrediction | null {
  if (!sim.race || Math.abs(sim.race.distanceKm * 1000 - MARATHON_M) / MARATHON_M > MARATHON_BAND) return null;
  const raceDate = sim.race.date;
  const before = sim.weeks.filter((w) => addDays(w.weekStart, 6) < raceDate).slice(-TRAINING_WEEKS);
  if (!before.length) return null;
  const need = TRAINING_WEEKS - before.length;
  const km = [...(need > 0 ? history.slice(-need) : []), ...before.map((w) => w.km)];
  const weeklyKm = r1(km.reduce((a, x) => a + x, 0) / km.length);
  const simKm = before.reduce((a, w) => a + w.km, 0), secs = before.reduce((a, w) => a + w.runSecs, 0);
  const meanPace = simKm > 0 && secs > 0 ? Math.round(secs / simKm) : null;
  const scale = (sim.race.distanceKm * 1000) / MARATHON_M;
  let tanda: ScenarioPrediction["tanda"] = null;
  if (meanPace != null) {
    const s = tandaMarathon(weeklyKm, meanPace);
    tanda = { seconds: Math.round(s * scale), outsideValidated: s < TANDA_VALID_S[0] || s > TANDA_VALID_S[1] };
  }
  const vickers = o.riegelMarathonS ? Math.round(vickersMarathon(o.riegelMarathonS, weeklyKm) * scale) : null;
  const est = [tanda?.seconds, vickers].filter((x): x is number => x != null);
  if (!est.length) return null;
  return { weeklyKm, meanPaceSecPerKm: meanPace, tanda, vickers, low: Math.min(...est), high: Math.max(...est), goalSeconds: o.goalSeconds ?? null };
}

/** What a simulated road comes to, as one column of the comparison. */
export function summarizeScenario(sim: ScenarioSim, history: number[], o: { goalSeconds?: number | null; riegelMarathonS?: number | null } = {}): ScenarioSummary {
  const longs = sim.weeks.map((w) => w.longKm ?? 0);
  return {
    weeks: sim.weeks.length,
    totalKm: r1(sim.weeks.reduce((a, w) => a + w.km, 0)),
    peakWeekKm: Math.max(0, ...sim.weeks.map((w) => w.km)),
    longestRunKm: Math.max(0, ...longs),
    longRuns30: longs.filter((k) => k >= COMPARE.longKm).length,
    trackShort: sim.road?.trackShort ?? [],
    lighterWeeks: sim.weeks.filter((w) => w.role === "lighter").length,
    twoQualityWeeks: sim.weeks.filter((w) => (w.sessions?.match(/(^| )T\d/g)?.length ?? 0) >= 2).length,
    raceForm: sim.raceForm,
    notes: sim.notes,
    kmPerWeek: sim.weeks.map((w) => w.km),
    prediction: scenarioPrediction(sim, history, o),
  };
}
