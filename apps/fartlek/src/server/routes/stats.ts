import type { Db } from "../db";
import * as repo from "../repo";
import { cpOn, ctxFor, loadSeries, weekSummaries, type Ctx } from "../analysis";
import { backfillUserBands, ensureBands, rowsOf, toBands, toZoneTimes, type ZoneTimes } from "../bands";
import { easyShareOf, paceBand, sumBands, targetRace } from "../../shared/bands";
import { addDays, addMonths, daysBetween, monthEnd, monthStart, weekNumber, weekStartOf, type ISODate } from "../../shared/dates";
import { blockEnd, blockOn } from "../../shared/blocks";
import { plannedKmOf } from "../../shared/compliance";
import { thresholdOn } from "../../shared/threshold";
import { paceZonesIn } from "../../shared/pacezones";
import { powerZonesIn } from "../../shared/power";
import type { ZoneSecs } from "../../shared/zones";
import { KEY_TYPES, RUN_WORKOUT_TYPES, type Activity } from "../../shared/types";
import { AHEAD_WEEKS, MIN_WEEKS, isDue, overCap, type BandSecs, type Period, type PeriodTotals, type RunRow, type StatsResponse, type StatsWeek } from "../../shared/periodstats";
import { BadRequest, isDate, router } from "./util";
import { r1, r2 } from "../../shared/num";
import { BLOCK, engineWeekCap } from "../../shared/blockplan";
import { buildPhaseFrom, planRaceFor } from "../raceplan";
import { kmByDay } from "./blocks";

/** Longest period accepted, in days. */
export const MAX_PERIOD_DAYS = 400;
/** The longest span the two periods may cover together. */
export const MAX_TIMELINE_DAYS = 3 * 366;


/** This month from day 1 to today, against the same day numbers of last month. */
export function defaultPeriods(today: ISODate): { a: Period; b: Period } {
  const prevStart = addMonths(today, -1);
  const day = Number(today.slice(8, 10));
  const prevEnd = addDays(prevStart, Math.min(day, Number(monthEnd(prevStart).slice(8, 10))) - 1);
  return { a: { from: monthStart(today), to: today }, b: { from: prevStart, to: prevEnd } };
}

function period(from: unknown, to: unknown, name: string): Period {
  if (!isDate(from) || !isDate(to)) throw new BadRequest(`${name} needs two dates as YYYY-MM-DD`);
  if (from > to) throw new BadRequest(`${name} ends before it starts`);
  if (daysBetween(from, to) + 1 > MAX_PERIOD_DAYS) throw new BadRequest(`${name} is longer than ${MAX_PERIOD_DAYS} days`);
  return { from, to };
}

const present = (...vs: (string | undefined)[]) => vs.some((v) => v !== undefined && v !== "");

/** A and B from the query; A alone is compared with the same number of days just before it. */
export function parsePeriods(q: { from?: string; to?: string; cmpFrom?: string; cmpTo?: string }, today: ISODate): { a: Period; b: Period } {
  const def = defaultPeriods(today);
  const a = present(q.from, q.to) ? period(q.from, q.to, "from/to") : def.a;
  let b: Period;
  if (present(q.cmpFrom, q.cmpTo)) b = period(q.cmpFrom, q.cmpTo, "cmpFrom/cmpTo");
  else if (present(q.from, q.to)) {
    const len = daysBetween(a.from, a.to) + 1;
    b = { from: addDays(a.from, -len), to: addDays(a.from, -1) };
  } else b = def.b;
  const lo = a.from < b.from ? a.from : b.from, hi = a.to > b.to ? a.to : b.to;
  if (daysBetween(lo, hi) + 1 > MAX_TIMELINE_DAYS) throw new BadRequest(`the two periods lie more than ${MAX_TIMELINE_DAYS} days apart`);
  return { a, b };
}

const within = (p: Period) => (d: ISODate) => d >= p.from && d <= p.to;

/** Planned against done in a period: the run sessions dated in it, matched to runs as the plan pairs them. */
function planOf(ctx: Ctx, p: Period): { plan: PeriodTotals["plan"]; kinds: Map<string, string> } {
  const kinds = new Map<string, string>();
  const plan = { km: 0, doneKm: 0, sessions: 0, doneSessions: 0, key: 0, doneKey: 0, long: 0, doneLong: 0 };
  const soFar = { km: 0, sessions: 0, key: 0, long: 0 };
  for (const w of weekSummaries(ctx, p.from, p.to)) {
    for (const s of w.sessions) {
      if (s.activity) kinds.set(s.activity.id, s.workout.type);
      const wo = s.workout;
      if (wo.date < p.from || wo.date > p.to || !RUN_WORKOUT_TYPES.includes(wo.type) || wo.status === "dropped") continue;
      const done = s.outcome === "done" || s.outcome === "short";
      const km = plannedKmOf(wo), due = isDue(wo.date, ctx.today, done);
      plan.km += km;
      plan.sessions++;
      if (due) { soFar.km += km; soFar.sessions++; if (KEY_TYPES.includes(wo.type)) soFar.key++; if (wo.type === "long") soFar.long++; }
      if (done) { plan.doneSessions++; plan.doneKm += (s.activity?.isRun ? s.activity.distanceM : 0) / 1000; }
      if (KEY_TYPES.includes(wo.type)) { plan.key++; if (done) plan.doneKey++; }
      if (wo.type === "long") { plan.long++; if (done) plan.doneLong++; }
    }
  }
  return { plan: { ...plan, km: r1(plan.km), doneKm: r1(plan.doneKm), soFar: { ...soFar, km: r1(soFar.km) } }, kinds };
}

/**
 * The weeks of the "Km per vecka" chart (docs/decisions/fartlek-period-stats.md): from A's first week,
 * padded back to MIN_WEEKS bars; when A reaches this week, planned weeks ahead (to the end of the ongoing
 * block with `ahead=block`, else AHEAD_WEEKS), dropping those at the end that have no plan.
 */
export function weekWindow(ctx: Ctx, a: Period, ahead: "block" | "weeks", blocks: { startWeek: ISODate; weeks: number }[]): { first: ISODate; last: ISODate } {
  const ws = (d: ISODate) => weekStartOf(d, ctx.settings.weekStart);
  const thisWeek = ws(ctx.today);
  let last = ws(a.to);
  if (last >= thisWeek) {
    const blk = ahead === "block" ? blockOn(ctx.today, blocks) : null;
    last = blk ? ws(blockEnd(blk)) : addDays(thisWeek, 7 * AHEAD_WEEKS);
    if (last > thisWeek) {
      // Weeks ahead only as far as there is a plan.
      const ahead = weekSummaries(ctx, addDays(thisWeek, 7), addDays(last, 6));
      last = ahead.findLast((w) => w.targetKm != null)?.weekStart ?? thisWeek;
    }
  }
  let first = ws(a.from);
  const minFirst = addDays(last, -7 * (MIN_WEEKS - 1));
  if (minFirst < first) first = minFirst;
  return { first, last };
}

/**
 * The engine's cap (`engineWeekCap`) on each week from `from` to `last`, read as the engine reads the weeks before one: run km up to
 * today, planned km after; in an A marathon plan's build and specific weeks the marathon's cap.
 */
function engineCaps(ctx: Ctx, from: ISODate, last: ISODate, blocks: { startWeek: ISODate; weeks: number }[]): Map<ISODate, number | null> {
  const caps = new Map<ISODate, number | null>();
  if (from > last) return caps;
  const L = BLOCK.tolerance.lookbackWeeks, start = addDays(from, -7 * L);
  const km = kmByDay(ctx, start, addDays(last, -1));
  const weeks = Array.from({ length: daysBetween(start, last) / 7 }, (_, i) => {
    const ws = addDays(start, 7 * i);
    let sum = 0;
    for (let d = 0; d < 7; d++) sum += km.get(addDays(ws, d)) ?? 0;
    return { weekStart: ws, km: r1(sum) };
  });
  for (let ws = from; ws <= last; ws = addDays(ws, 7)) {
    const j = daysBetween(start, ws) / 7;
    const pr = planRaceFor(ctx, ws);
    const buildFrom = pr?.kind === "marathon" ? buildPhaseFrom(ctx, pr, blockOn(ws, blocks)?.startWeek ?? ws) : null;
    caps.set(ws, engineWeekCap(weeks.slice(j - L, j), buildFrom != null && ws >= buildFrom));
  }
  return caps;
}

const NO_ZONES: ZoneSecs = [0, 0, 0, 0, 0];

/** Sums of runs' zone times: pace always, power only when a run had power (null when none did). */
export function sumZoneTimes(list: ZoneTimes[]): ZoneTimes {
  const pace: ZoneSecs = [0, 0, 0, 0, 0];
  let power: ZoneSecs | null = null;
  for (const z of list) {
    z.pace.forEach((v, i) => { pace[i] += v; });
    if (z.power) { power ??= [0, 0, 0, 0, 0]; z.power.forEach((v, i) => { power![i] += v; }); }
  }
  const round = (z: ZoneSecs): ZoneSecs => z.map(Math.round) as ZoneSecs;
  return { pace: round(pace), power: power && round(power) };
}

function weeksOf(ctx: Ctx, a: Period, ahead: "block" | "weeks", bandsOf: (x: Activity) => BandSecs, zoneTimesOf: (x: Activity) => ZoneTimes): StatsWeek[] {
  const blocks = repo.listBlocks(ctx.db, ctx.userId);
  const { first, last } = weekWindow(ctx, a, ahead, blocks);
  const sums = weekSummaries(ctx, first, addDays(last, 6));
  const runs = repo.listActivities(ctx.db, ctx.userId, { from: first, to: addDays(last, 6) }).filter((x) => x.isRun);
  const thisWeek = weekStartOf(ctx.today, ctx.settings.weekStart);
  // A planned week is flagged past the engine's own cap, so the ▲ never marks a week the engine would plan.
  const caps = engineCaps(ctx, first > thisWeek ? first : thisWeek, last, blocks);
  return sums.flatMap((w) => {
    if (w.weekStart < first || w.weekStart > last) return [];
    const end = addDays(w.weekStart, 6);
    const inWeek = runs.filter((x) => x.date >= w.weekStart && x.date <= end);
    const intensity = { low: 0, mid: 0, high: 0 };
    for (const x of inWeek) {
      const z = bandsOf(x).zones;
      intensity.low += z[0] + z[1]; intensity.mid += z[2]; intensity.high += z[3] + z[4];
    }
    const future = w.weekStart > thisWeek, current = w.weekStart === thisWeek;
    const zt = sumZoneTimes(inWeek.map(zoneTimesOf));
    return [{
      paceZoneSecs: zt.pace, powerZoneSecs: zt.power,
      weekStart: w.weekStart, week: weekNumber(w.weekStart),
      km: future ? 0 : r1(w.actualKm), plannedKm: w.targetKm != null ? r1(w.targetKm) : null, current, future,
      longestKm: r1(Math.max(0, ...inWeek.map((x) => x.distanceM)) / 1000),
      intensity: { low: Math.round(intensity.low), mid: Math.round(intensity.mid), high: Math.round(intensity.high) },
      overCap: future || current ? overCap(w.targetKm, caps.get(w.weekStart) ?? null) : null,
    }];
  });
}

export function statsFor(db: Db, userId: number, q: Parameters<typeof parsePeriods>[0] & { ahead?: string }): StatsResponse {
  const ctx = ctxFor(db, userId);
  const { a, b } = parsePeriods(q, ctx.today);
  const inA = within(a), inB = within(b);
  const { pendingFirst, pending: allPending } = ensureBands(db, userId, 1500, (d) => inA(d) || inB(d));
  // What the budget left goes on in the background, so a reload finds it done.
  if (allPending > 0) void backfillUserBands(db, userId).catch((e) => console.warn(`bands ${userId}: ${(e as Error).message}`));
  const rows = rowsOf(db, userId);
  const bandsOf = (x: Activity): BandSecs => {
    const r = rows.get(x.id);
    return r ? toBands(r) : { totalS: x.durationS, zones: x.zoneSecs ?? [0, 0, 0, 0, 0], belowS: 0, atS: 0, overS: 0, targetS: 0 };
  };
  const zoneTimesOf = (x: Activity): ZoneTimes => { const r = rows.get(x.id); return r ? toZoneTimes(r) : { pace: NO_ZONES, power: null }; };

  // Fitness and form on each period's last day (today while it runs).
  const earliest = a.from < b.from ? a.from : b.from;
  const pmc = loadSeries(ctx, Math.max(1, daysBetween(earliest, ctx.today) + 1));
  const formOn = (p: Period): PeriodTotals["form"] => {
    const end = p.to > ctx.today ? ctx.today : p.to;
    const pt = pmc.findLast((x) => x.date <= end);
    return pt && pt.ctl > 0 ? { date: pt.date, ctl: r1(pt.ctl), atl: r1(pt.atl), tsb: r1(pt.tsb), formPct: Math.round(pt.formPct) } : null;
  };

  const side = (p: Period) => {
    const runs = repo.listActivities(db, userId, { from: p.from, to: p.to }).filter((x) => x.isRun)
      .sort((x, y) => y.startTimeLocal.localeCompare(x.startTimeLocal));
    const { plan, kinds } = planOf(ctx, p);
    const list: RunRow[] = runs.map((x) => ({
      id: x.id, date: x.date, name: x.name, distanceKm: r2(x.distanceM / 1000), durationS: x.durationS, kind: kinds.get(x.id) ?? null, bands: bandsOf(x),
      paceZoneSecs: zoneTimesOf(x).pace, powerZoneSecs: zoneTimesOf(x).power,
    }));
    const sum = sumBands(list.map((r) => r.bands));
    const zt = sumZoneTimes(runs.map(zoneTimesOf));
    const totals: PeriodTotals = {
      ...sum, paceZoneSecs: zt.pace, powerZoneSecs: zt.power, period: p, runs: runs.length,
      durationS: Math.round(runs.reduce((s, x) => s + x.durationS, 0)),
      distanceKm: r1(runs.reduce((s, x) => s + x.distanceM, 0) / 1000),
      longestKm: r1(Math.max(0, ...runs.map((x) => x.distanceM)) / 1000),
      easyShare: easyShareOf(sum), plan, form: formOn(p),
    };
    return { totals, list };
  };
  const A = side(a), B = side(b);

  const weeks = weeksOf(ctx, a, q.ahead === "block" ? "block" : "weeks", bandsOf, zoneTimesOf);
  const firstWeek = weeks[0]?.weekStart ?? a.from, end = addDays(weeks.at(-1)?.weekStart ?? a.to, 6);
  const blocks = repo.listBlocks(db, userId)
    .filter((bl) => bl.startWeek <= end && addDays(bl.startWeek, bl.weeks * 7 - 1) >= firstWeek)
    .sort((x, y) => x.startWeek.localeCompare(y.startWeek))
    .map((bl) => ({ id: bl.id, name: bl.name ?? bl.kind, startWeek: bl.startWeek, weeks: bl.weeks }));

  const thr = thresholdOn(ctx.thresholds, ctx.today)?.paceSecPerKm ?? null;
  const tgt = targetRace(repo.listRunRaces(db, userId), ctx.today);
  const pz = paceZonesIn(ctx.settings.paceZones, thr);
  const cp = cpOn(ctx)(ctx.today);
  const wz = powerZonesIn(ctx.settings.power.zones, cp?.cp ?? null);
  return {
    zoneBounds: { pace: pz, power: wz && { ...wz, cp: cp?.cp ?? null } },
    a: A.totals, b: B.totals,
    threshold: thr ? paceBand(thr) : null,
    target: tgt ? { ...paceBand(tgt.pace), raceName: tgt.race.name, distanceKm: tgt.race.distanceKm, goalSeconds: tgt.race.goalSeconds } : null,
    runs: A.list, runsB: B.list, weeks, blocks, pending: pendingFirst,
  };
}

export function statsRoutes(db: Db) {
  const r = router();
  r.get("/stats", (c) => c.json(statsFor(db, c.get("user").id, c.req.query())));
  return r;
}
