/**
 * Fartlek Wrapped's numbers for one calendar year (docs/decisions/fartlek-wrapped.md), up to today in the running year.
 * Built on the period statistics (routes/stats.ts) for the year against the year before, plus the runs themselves for
 * the clock, the climb and the heartbeats, the weather add-on's temperatures and the gym log.
 */
import type { Db } from "./db";
import * as repo from "./repo";
import { statsFor } from "./routes/stats";
import { weatherTemps } from "./weather";
import { listSessions } from "./gym";
import { addDays, type ISODate } from "../shared/dates";
import { ctxFor } from "./analysis";
import { ensureEfforts, listDistanceEfforts } from "./efforts";
import { shoeIns } from "./shoes";
import { easyShareOf } from "../shared/bands";
import { runKcal, weightOn } from "../shared/kcal";
import { r1 } from "../shared/num";
import { RUN_WORKOUT_TYPES } from "../shared/types";
import { ASSUMED_KG, beforeAfter, clockOf, consistencyOf, recordsOf, distanceLine, personaOf, shoesOf, steadyPace, SHOE_PACE, weatherOf, type WrappedResponse, type WrappedWeek } from "../shared/wrapped";

/** Runs count toward "calmest run" from this distance. */
const CALM_MIN_KM = 5;
/** A threshold session needs this many seconds at threshold pace to be the year's best. */
const BEST_THRESHOLD_MIN_S = 300;

export function parseYear(raw: string | undefined, today: ISODate): number {
  const now = Number(today.slice(0, 4));
  const y = raw ? Number(raw) : now;
  return Number.isInteger(y) && y >= 2000 && y <= now ? y : now;
}

export function wrappedFor(db: Db, userId: number, rawYear?: string): WrappedResponse {
  const today = ctxFor(db, userId).today;
  // Runs synced since the last extraction get their fastest times first, within a time budget.
  ensureEfforts(db, userId);
  const year = parseYear(rawYear, today);
  const from = `${year}-01-01`, end = `${year}-12-31`;
  const to = end < today ? end : today;
  const md = to.slice(4) === "-02-29" ? "-02-28" : to.slice(4);
  const stats = statsFor(db, userId, { from, to, cmpFrom: `${year - 1}-01-01`, cmpTo: `${year - 1}${md}` });
  const a = stats.a;

  const runs = repo.listActivities(db, userId, { from, to }).filter((x) => x.isRun);
  const weeks: WrappedWeek[] = stats.weeks
    .filter((w) => !w.future && !w.current && w.weekStart <= to)
    .map((w) => ({ weekStart: w.weekStart, km: w.km, low: w.intensity.low, mid: w.intensity.mid, high: w.intensity.high, plannedKm: w.plannedKm }));

  // Where "with Fartlek" begins: the first block or the first planned run, whichever came first. Inside the year it
  // splits before from after; before the year, the whole year was with a plan.
  const planned = repo.listWorkouts(db, userId, "2000-01-01", to).filter((wo) => RUN_WORKOUT_TYPES.includes(wo.type) && wo.status !== "dropped");
  const firstBlock = repo.listBlocks(db, userId).map((b) => b.startWeek).filter((s) => s <= to).sort()[0] ?? null;
  const started = [firstBlock, planned[0]?.date ?? null].filter((d): d is ISODate => d != null).sort()[0] ?? null;
  const split = started && started > from ? started : null;
  const firstThisYear = planned.find((wo) => wo.date >= from)?.date ?? null;

  const longestRun = runs.reduce<(typeof runs)[number] | null>((best, x) => (!best || x.distanceM > best.distanceM ? x : best), null);
  const biggest = weeks.reduce<WrappedWeek | null>((best, w) => (!best || w.km > best.km ? w : best), null);
  const calm = stats.runs
    .filter((r) => r.distanceKm >= CALM_MIN_KM && r.bands.totalS > 0)
    .map((r) => ({ r, share: easyShareOf(r.bands) ?? 0 }))
    .sort((x, y) => y.share - x.share || y.r.distanceKm - x.r.distanceKm)[0];
  const best = stats.runs.filter((r) => r.bands.atS >= BEST_THRESHOLD_MIN_S).sort((x, y) => y.bands.atS - x.bands.atS)[0];

  const weights = repo.listWeights(db, userId);
  // Without a weigh-in the kcal are estimated from `ASSUMED_KG`, and the card says so and asks for the real weight.
  const kcalAssumedKg = weights.length ? null : ASSUMED_KG;
  const kcal = runs.reduce((s, x) => s + runKcal(x.distanceM, kcalAssumedKg ?? weightOn(weights, x.date) ?? 0), 0);

  const temps = weatherTemps(db, userId);
  const weather = weatherOf(runs.flatMap((x) => { const w = temps.get(x.id); return w ? [{ date: x.date, tempC: w.tempC }] : []; }));

  const sessions = listSessions(db, userId, { from, limit: 2000 }).filter((s) => s.date <= to);
  const months = Array<number>(12).fill(0);
  for (const s of sessions) months[Number(s.date.slice(5, 7)) - 1]++;
  const gym = sessions.length
    ? { sessions: sessions.length, kg: Math.round(sessions.reduce((s, x) => s + x.volume, 0)), months, biggestKg: Math.max(...sessions.map((s) => s.volume)) }
    : null;

  // Shoes are how they stand today, so only the running year shows them; the pace runs up to today across New Year.
  let shoes = null;
  if (to === today) {
    const pairs = shoeIns(db, userId);
    if (pairs.length) {
      const recent = repo.listActivities(db, userId, { from: addDays(today, -(SHOE_PACE.weeks * 7 - 1)), to: today }).filter((x) => x.isRun);
      shoes = shoesOf(pairs, steadyPace(recent.map((x) => ({ date: x.date, km: x.distanceM / 1000 })), today));
    }
  }

  const clock = clockOf(runs);
  const p = a.plan;
  const plan = p.sessions > 0 ? { since: split ?? firstThisYear ?? from, sessions: p.sessions, done: p.doneSessions, key: p.key, doneKey: p.doneKey, long: p.long, doneLong: p.doneLong, km: p.km, doneKm: p.doneKm } : null;
  const total = a.zones.reduce((s, z) => s + z, 0);
  const records = recordsOf(listDistanceEfforts(db, userId), from, to);
  const consistency = consistencyOf(runs.map((x) => ({ date: x.date, km: x.distanceM / 1000 })), weeks);

  return {
    year, from, to, empty: runs.length === 0,
    totals: {
      km: a.distanceKm, runs: a.runs, durationS: a.durationS,
      prevKm: stats.b.distanceKm > 0 ? stats.b.distanceKm : null,
      longest: longestRun ? { km: r1(longestRun.distanceM / 1000), date: longestRun.date } : null,
      biggestWeek: biggest && biggest.km > 0 ? { km: biggest.km, week: stats.weeks.find((w) => w.weekStart === biggest.weekStart)?.week ?? 0 } : null,
      fitness: a.form && stats.b.form ? { now: Math.round(a.form.ctl), before: Math.round(stats.b.form.ctl) } : null,
      thresholdPace: stats.threshold?.pace ?? null,
      calmest: calm ? { km: calm.r.distanceKm, date: calm.r.date } : null,
    },
    distance: distanceLine(a.distanceKm),
    weeks,
    beforeAfter: beforeAfter(weeks, split),
    zones: {
      secs: a.zones, atS: a.atS, overS: a.overS, targetS: a.targetS,
      band: stats.threshold ? { low: stats.threshold.low, high: stats.threshold.high } : null,
      targetPace: stats.target?.pace ?? null,
      bestThreshold: best ? { date: best.date, atS: best.bands.atS } : null,
    },
    plan,
    fun: {
      elevationM: Math.round(runs.reduce((s, x) => s + (x.elevationGain ?? 0), 0)),
      kcal,
      kcalAssumedKg,
      heartbeats: Math.round(runs.reduce((s, x) => s + (x.avgHr ? (x.avgHr * x.durationS) / 60 : 0), 0)),
    },
    clock, weather, gym, shoes,
    records,
    consistency,
    persona: personaOf({
      easyShare: easyShareOf(a), thresholdShare: total ? a.atS / total : 0, clock, plan: plan && { sessions: plan.sessions, done: plan.done },
      weeks, consistency, runs: runs.map((x) => ({ date: x.date, km: x.distanceM / 1000, elevationM: x.elevationGain ?? 0 })),
      prevKm: stats.b.distanceKm > 0 ? stats.b.distanceKm : null, weather, pbs: records.filter((r) => r.pb).length, gymSessions: sessions.length,
    }),
  };
}
