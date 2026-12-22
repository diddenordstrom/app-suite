import * as repo from "./repo";
import { cpOn, type Ctx } from "./analysis";
import { ensureEfforts, listDistanceEfforts, listEfforts, listHrEfforts, listRunSummaries } from "./efforts";
import { addDays, weekStartOf, type ISODate } from "../shared/dates";
import { blockEnd } from "../shared/blocks";
import {
  AUTO_WINDOW_DAYS, LOW_D_PRIME_M, autoCriticalSpeed, bestCurve, chooseCs, comparePeriods, distanceBests, predictRace, predictionHistory, rollingPeriods, trainingContext,
  type ComparePeriods, type CsTestLike, type CurvePoint, type DatedEffort, type Estimate, type RunSummary, type TrainingContext,
} from "../shared/bestefforts";
import { trendPerStep } from "../shared/racemodels";
import { RACE_DISTANCES } from "../shared/fromrace";
import { bestHrCurve } from "../shared/hrcurve";
import { hasPower } from "../shared/power";
import { LOW_W_PRIME_J, runReserve, type Reserve, type ReserveLimit } from "../shared/reserve";
import { thresholdOn } from "../shared/threshold";
import type { Activity, Race, Stream } from "../shared/types";

/** How many weeks back the prediction line goes. */
export const PREDICTION_WEEKS = 26;

export interface PerfData { efforts: DatedEffort[]; tests: CsTestLike[]; runs: RunSummary[]; pending: number }

/** Efforts (extracting any that are waiting, within a time budget) and CS tests, loaded once per request. */
export function perfData(ctx: Ctx): PerfData {
  const pending = ensureEfforts(ctx.db, ctx.userId);
  return { efforts: listEfforts(ctx.db, ctx.userId), tests: repo.listCsTests(ctx.db, ctx.userId), runs: listRunSummaries(ctx.db, ctx.userId), pending };
}

const curves = (p: ComparePeriods, efforts: DatedEffort[]) => ({
  ...p,
  currentCurve: bestCurve(efforts, p.current.from, p.current.to),
  previousCurve: bestCurve(efforts, p.previous.from, p.previous.to),
});

/** Best-pace curve with both comparisons, and critical speed chosen as today. */
export function bestEffortsView(ctx: Ctx, d: PerfData) {
  const blocks = repo.listBlocks(ctx.db, ctx.userId).map((b) => ({ from: b.startWeek, to: blockEnd(b), name: b.name, kind: b.kind })).sort((a, b) => a.from.localeCompare(b.from));
  const byBlock = comparePeriods(ctx.today, blocks);
  const rolling = curves(rollingPeriods(ctx.today), d.efforts);
  const recent = d.efforts.filter((e) => e.date >= addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)));
  const auto = autoCriticalSpeed(d.efforts, ctx.today);
  const chosen = chooseCs(auto, d.tests, ctx.today);
  // The estimate at the end of the comparison's previous period, for "−6 s/km since then".
  const prevEnd = (byBlock.kind === "block" ? byBlock : rolling).previous.to;
  const before = chooseCs(autoCriticalSpeed(d.efforts, prevEnd), d.tests, prevEnd);
  return {
    pending: d.pending,
    allTime: bestCurve(d.efforts, null, ctx.today),
    /** Fastest time per distance in the compared period (the block, else the last 6 weeks) and ever, real and grade-adjusted. */
    distances: distanceBests(listDistanceEfforts(ctx.db, ctx.userId), (byBlock.kind === "block" ? byBlock : rolling).current),
    block: byBlock.kind === "block" ? curves(byBlock, d.efforts) : null,
    rolling,
    /** Share of the last 84 days' runs measured with grade-adjusted speed. */
    gapShare: recent.length ? Math.round((new Set(recent.filter((e) => e.gap).map((e) => e.activityId)).size / new Set(recent.map((e) => e.activityId)).size) * 100) / 100 : null,
    cs: chosen && {
      source: chosen.source,
      csMps: chosen.cs.csMps, dPrimeM: chosen.cs.dPrimeM, paceSecPerKm: chosen.cs.paceSecPerKm, r2: chosen.cs.r2,
      testDate: chosen.source === "test" ? chosen.date : null,
      auto: auto && { csMps: auto.csMps, dPrimeM: auto.dPrimeM, paceSecPerKm: auto.paceSecPerKm, r2: auto.r2, efforts: auto.efforts, newest: auto.newest },
      before: before ? { paceSecPerKm: before.cs.paceSecPerKm, date: prevEnd } : null,
    },
    /** The newest test that lost to the automatic estimate, so the card can say why it isn't used. */
    olderTest: chosen?.source === "auto" ? d.tests.filter((x) => x.date <= ctx.today).at(-1) ?? null : null,
  };
}

/** The heart-rate curve for Utveckling: the last 84 days and all time, beside the threshold and max heart rate it can be checked against. */
export function hrCurveView(ctx: Ctx) {
  const efforts = listHrEfforts(ctx.db, ctx.userId, "run");
  return {
    recent: bestHrCurve(efforts, addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)), ctx.today),
    allTime: bestHrCurve(efforts, null, ctx.today),
    thresholdHr: thresholdOn(ctx.thresholds, ctx.today)?.hr ?? null,
    maxHr: ctx.settings.maxHr,
  };
}

/** A fit this loose doesn't carry a reserve (the same line as critical speed as a key figure). */
const MIN_FIT_R2 = 0.9;

/**
 * What a run's reserve is measured against (shared/reserve.ts), as it stood on the run's date: critical power for a runner who counts
 * load on power, else critical speed. Null while the estimate can't be trusted, so no line is better than a wrong one.
 */
function reserveLimit(ctx: Ctx, a: Activity, power: boolean): ReserveLimit | null {
  if (power) {
    const cp = cpOn(ctx)(a.date);
    if (!cp?.wPrimeJ || (cp.source === "auto" && (cp.wPrimeJ < LOW_W_PRIME_J || (cp.r2 ?? 0) < MIN_FIT_R2))) return null;
    return { kind: "power", critical: cp.cp, full: cp.wPrimeJ };
  }
  const c = chooseCs(autoCriticalSpeed(listEfforts(ctx.db, ctx.userId), a.date), repo.listCsTests(ctx.db, ctx.userId), a.date);
  if (!c?.cs.dPrimeM || (c.source === "auto" && (c.cs.dPrimeM < LOW_D_PRIME_M || (c.cs.r2 ?? 0) < MIN_FIT_R2))) return null;
  return { kind: "speed", critical: c.cs.csMps, full: c.cs.dPrimeM };
}

/** How the reserve above critical speed (or power) was spent through a run; null when it was barely touched or can't be told. */
export function activityReserve(ctx: Ctx, a: Activity, stream: Stream | null): (ReserveLimit & Reserve) | null {
  if (!a.isRun || !stream) return null;
  const limit = reserveLimit(ctx, a, ctx.settings.power.loadBasis === "power" && hasPower(stream));
  const r = limit && runReserve(stream, limit);
  return limit && r ? { ...limit, ...r } : null;
}

/** Week ends from `weeks` weeks back up to today (today is the last point). */
export function weekEnds(ctx: Ctx, weeks = PREDICTION_WEEKS): ISODate[] {
  const out: ISODate[] = [];
  for (let w = weekStartOf(addDays(ctx.today, -weeks * 7), ctx.settings.weekStart); addDays(w, 6) < ctx.today; w = addDays(w, 7)) out.push(addDays(w, 6));
  out.push(ctx.today);
  return out;
}

export interface RacePredictionView {
  raceId: number;
  current: { seconds: number; model: "cs" | "riegel" | "marathon" | "between"; from: CurvePoint | null; estimates: Estimate[] | null } | null;
  /** Seconds per week, least squares over the last 8 weekly points; negative = getting faster. */
  trendPerWeek: number | null;
  history: { date: ISODate; seconds: number | null }[];
  training: TrainingContext;
}

/** The app's current prediction for each standard distance (km → seconds, null with nothing to go on), for the "From a race" calculator. */
export function standardPredictions(ctx: Ctx, d: PerfData): { km: number; seconds: number | null }[] {
  const chosen = chooseCs(autoCriticalSpeed(d.efforts, ctx.today), d.tests, ctx.today);
  const training = trainingContext(d.runs, ctx.today);
  const curve = bestCurve(d.efforts, addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)), ctx.today);
  return RACE_DISTANCES.map(({ km }) => ({ km, seconds: predictRace(km, chosen?.cs ?? null, curve, training)?.seconds ?? null }));
}

export function racePrediction(ctx: Ctx, race: Race, d: PerfData, ends = weekEnds(ctx)): RacePredictionView {
  const chosen = chooseCs(autoCriticalSpeed(d.efforts, ctx.today), d.tests, ctx.today);
  const training = trainingContext(d.runs, ctx.today);
  const p = predictRace(race.distanceKm, chosen?.cs ?? null, bestCurve(d.efforts, addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)), ctx.today), training);
  const hist = predictionHistory(race.distanceKm, d.efforts, d.tests, ends, d.runs);
  const trend = trendPerStep(hist.map((h) => h.seconds));
  return {
    raceId: race.id,
    current: p ? { seconds: p.seconds, model: p.model, from: p.from ?? null, estimates: p.estimates ?? null } : null,
    trendPerWeek: trend == null ? null : Math.round(trend),
    history: hist.map((h) => ({ date: h.date, seconds: h.seconds })),
    training,
  };
}

/** Predictions for the given races. */
export function racePredictions(ctx: Ctx, d: PerfData, races: Race[]): RacePredictionView[] {
  const ends = weekEnds(ctx);
  return races.map((r) => racePrediction(ctx, r, d, ends));
}

/** Garmin's running VO2max for Trends: a year of daily values and the change over the last 8 weeks. */
export function vo2maxView(ctx: Ctx) {
  const rows = repo.listVo2max(ctx.db, ctx.userId, addDays(ctx.today, -365));
  const latest = rows.at(-1) ?? null;
  const ref = addDays(ctx.today, -56);
  const before = [...rows].reverse().find((r) => r.date <= ref) ?? null;
  return { points: rows, latest, change8w: latest && before ? Math.round((latest.value - before.value) * 10) / 10 : null };
}
