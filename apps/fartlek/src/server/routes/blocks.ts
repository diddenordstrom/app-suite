import { and, eq, gt, gte, lte, sql } from "drizzle-orm";
import { segmentSums } from "../../shared/swimrun";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { injuryNow, phaseRace } from "../racephase";
import { ctxFor, loadOf, swimrunLoadOf, loadSeries, openToday, planRefsOn, weekSummariesWithHistory, type Ctx } from "../analysis";
import { addDays, daysBetween, weekStartOf, type ISODate } from "../../shared/dates";
import { COACH } from "../../shared/coach";
import { plannedKmOf, type WeekSummary } from "../../shared/compliance";
import { sportOf } from "../../shared/load";
import { blockEnd, checkEdges, raceHints, summarizeBlock, type Push } from "../../shared/blocks";
import { RECOVERY, recoveryRoles, recoveryRow, type RecoveryRace } from "../../shared/blockplan";
import { NEXT } from "../../shared/nextweek";
import { RACE_PLAN } from "../../shared/raceplan";
import { mixedWeek } from "../../shared/sports";
import { goalMinutes, summarizeBlockTime } from "../../shared/blocktime";
import { activityRow } from "../../shared/sportweek";
import { styleById } from "../../shared/style";
import { TRI_SPORTS, type Discipline, BLOCK_KINDS, type Block } from "../../shared/types";
import { body, date, idParam, num, oneOf, optNum, optStr, router, BadRequest } from "./util";

const MAX_WEEKS = 52;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function weekStartParam(ctx: Ctx, v: unknown, name = "startWeek") {
  const d = date(v, name);
  if (weekStartOf(d, ctx.settings.weekStart) !== d) throw new BadRequest(`${name} must be the first day of a week`);
  return d;
}

/** Mean minutes a week of other sports over the last `COACH.cross.historyWeeks` weeks, to the nearest 5 (the week and block plans count it). */
export function crossHabit(ctx: Ctx): number {
  const days = COACH.cross.historyWeeks * 7;
  const secs = repo.listActivities(ctx.db, ctx.userId, { from: addDays(ctx.today, -(days - 1)), to: ctx.today })
    .filter((a) => !a.isRun && sportOf(a.typeKey) !== "walk" && sportOf(a.typeKey) !== "mobility").reduce((s, a) => s + a.durationS, 0);
  return Math.round(secs / 60 / COACH.cross.historyWeeks / 5) * 5;
}

/** Which km count: `planned: false` = only activities up to today (proven load, docs/decisions/fartlek-race-plan-skeleton.md). */
export interface KmOptions { planned?: boolean }

/** Run km per day: actual up to today, planned (not dropped) after, and today's sessions not run yet. */
export function kmByDay(ctx: Ctx, from: ISODate, to: ISODate, o: KmOptions = {}): Map<ISODate, number> {
  const m = new Map<ISODate, number>();
  const add = (d: ISODate, km: number) => m.set(d, (m.get(d) ?? 0) + km);
  for (const a of repo.listActivities(ctx.db, ctx.userId, { from, to: to < ctx.today ? to : ctx.today })) {
    if (a.isRun) add(a.date, a.distanceM / 1000);
    // A swimrun's run legs were run.
    else if (a.segments) add(a.date, segmentSums(a.segments).runM / 1000);
  }
  if (o.planned === false) return m;
  if (from <= ctx.today && ctx.today <= to) for (const w of openToday(ctx)) if (w.type !== "cross" || w.split) add(w.date, plannedKmOf(w));
  if (to > ctx.today) {
    for (const w of repo.listWorkouts(ctx.db, ctx.userId, addDays(ctx.today, 1), to)) {
      if (w.status !== "dropped" && w.date >= from && (w.type !== "cross" || w.split) && w.type !== "rest") add(w.date, plannedKmOf(w));
    }
  }
  return m;
}

/** Run km per week for the `weeks` weeks before `weekStart`, oldest first. */
export function weeksBefore(ctx: Ctx, weekStart: ISODate, weeks: number, o: KmOptions = {}) {
  const from = addDays(weekStart, -7 * weeks);
  const km = kmByDay(ctx, from, addDays(weekStart, -1), o);
  return Array.from({ length: weeks }, (_, i) => {
    const ws = addDays(from, i * 7);
    let sum = 0;
    for (let d = 0; d < 7; d++) sum += km.get(addDays(ws, d)) ?? 0;
    return { weekStart: ws, km: Math.round(sum * 10) / 10 };
  });
}

/**
 * The longest single run in [from, to]: runs done, and runs planned from today on (not skipped or dropped).
 * `skip`: days that don't count (a race, so the ladder doesn't step from it; docs/decisions/fartlek-post-race-recovery.md).
 */
/**
 * Where the spike rule's 30 days before `weekStart` begin (`NEXT.spikeDays`): earlier by the days in stretches of more than
 * `RACE_PLAN.back.absorbDays` without a run inside them, when those come to `NEXT.spikeBreakDays` or fewer; a longer stop is a
 * real break and moves nothing (docs/decisions/fartlek-edge-life.md).
 * A day counts as run when a run was logged on it, or, after today, is planned on it.
 */
export function spikeFrom(ctx: Ctx, weekStart: ISODate): ISODate {
  const from = addDays(weekStart, -NEXT.spikeDays), end = addDays(weekStart, -1);
  // Looked at from further back, so a stop that began before the 30 days is measured whole.
  const scan = addDays(from, -NEXT.spikeBreakDays - 1);
  const ran = new Set(repo.listActivities(ctx.db, ctx.userId, { from: scan, to: end < ctx.today ? end : ctx.today }).filter((a) => a.isRun).map((a) => a.date));
  if (end > ctx.today) for (const w of repo.listWorkouts(ctx.db, ctx.userId, addDays(ctx.today, 1), end)) {
    if (w.status !== "dropped" && w.status !== "skipped" && w.type !== "cross" && w.type !== "rest" && w.type !== "strength" && plannedKmOf(w) > 0) ran.add(w.date);
  }
  // Stops of more than `absorbDays` that reach into the 30 days, each its whole length.
  let off = 0, longest = 0, streak = 0;
  const close = (last: ISODate) => {
    if (streak > RACE_PLAN.back.absorbDays && last >= from) { off += streak; longest = Math.max(longest, streak); }
    streak = 0;
  };
  for (let d = scan; d <= end; d = addDays(d, 1)) { if (ran.has(d)) close(addDays(d, -1)); else streak++; }
  close(end);
  // A stop longer than `spikeBreakDays` is a real break: the long run starts again from what was run since.
  return longest > NEXT.spikeBreakDays ? from : addDays(from, -Math.min(off, NEXT.spikeBreakDays));
}

export function longestRun(ctx: Ctx, from: ISODate, to: ISODate, skip: ISODate[] = [], o: KmOptions = {}): number {
  let best = 0;
  const counts = (d: ISODate) => !skip.includes(d);
  for (const a of repo.listActivities(ctx.db, ctx.userId, { from, to: to < ctx.today ? to : ctx.today })) if (a.isRun && counts(a.date)) best = Math.max(best, a.distanceM / 1000);
  if (o.planned === false) return Math.round(best * 10) / 10;
  if (from <= ctx.today && ctx.today <= to) for (const w of openToday(ctx)) if (w.type !== "cross" && counts(w.date)) best = Math.max(best, plannedKmOf(w));
  if (to > ctx.today) {
    for (const w of repo.listWorkouts(ctx.db, ctx.userId, addDays(ctx.today, 1), to)) {
      if (w.status === "planned" && w.date >= from && w.type !== "cross" && w.type !== "rest" && counts(w.date)) best = Math.max(best, plannedKmOf(w));
    }
  }
  return Math.round(best * 10) / 10;
}

/**
 * Days in a row without a run activity, ending yesterday (or the day before `startWeek` when that is earlier), looking back at
 * most 35 days; 0 when the runner ran on that day. A planned session is not a run (docs/decisions/fartlek-race-plan-skeleton.md),
 * but a block that starts after a whole week of planned runs (after this week) is 0: the weeks before it are the way back.
 */
export function breakBefore(ctx: Ctx, startWeek: ISODate): number {
  // A block after a whole planned week: the weeks planned before it are its way back (a planned week is run as planned, as the
  // road assumes), so a break now already caps the block that starts after it, not every block planned ahead.
  const thisWeekEnd = addDays(weekStartOf(ctx.today, ctx.settings.weekStart), 6);
  const before = addDays(startWeek, -1);
  if (before > thisWeekEnd && repo.listWorkouts(ctx.db, ctx.userId, addDays(thisWeekEnd, 1), before)
    .some((w) => w.status !== "dropped" && w.status !== "skipped" && w.type !== "cross" && w.type !== "rest" && w.type !== "strength" && plannedKmOf(w) > 0)) return 0;
  const yesterday = addDays(ctx.today, -1);
  const end = before < yesterday ? before : yesterday;
  const ran = new Set(repo.listActivities(ctx.db, ctx.userId, { from: addDays(end, -34), to: end }).filter((a) => a.isRun).map((a) => a.date));
  let days = 0;
  while (days < 35 && !ran.has(addDays(end, -days))) days++;
  return days;
}

/** The A or B race of 10 km+ whose recovery reaches into the weeks from `startWeek` (docs/decisions/fartlek-post-race-recovery.md). */
export function recoveryRaceFor(ctx: Ctx, startWeek: ISODate): (RecoveryRace & { name: string }) | null {
  const from = addDays(startWeek, -RECOVERY.lookbackDays);
  const before = startWeek > ctx.today ? startWeek : ctx.today;
  // A triathlon's distance is mostly not run, so it says nothing about the legs.
  const races = repo.listRunRaces(ctx.db, ctx.userId);
  const listed = races.filter((r) => (r.priority === "A" || r.priority === "B") && r.distanceKm >= RECOVERY.minKm && r.date >= from && r.date < before)
    .map((r) => ({ name: r.name, date: r.date, distanceKm: r.distanceKm, priority: r.priority as "A" | "B" }));
  // A race session that isn't on the race list counts as B (the race list is where A is set); a dropped one was not run.
  const onList = new Set(races.map((r) => r.date));
  const sessions = repo.listWorkouts(ctx.db, ctx.userId, from, addDays(before, -1))
    .filter((w) => w.type === "race" && w.status !== "dropped" && (w.distanceKm ?? 0) >= RECOVERY.minKm && !onList.has(w.date))
    .map((w) => ({ name: w.notes ?? "", date: w.date, distanceKm: w.distanceKm ?? 0, priority: "B" as const }));
  const last = addDays(startWeek, 6);
  const open = [...listed, ...sessions].flatMap((r) => {
    const row = recoveryRow(r);
    if (!row) return [];
    const reaches = recoveryRoles(r, startWeek, 1)[0] === "recovery" || daysBetween(r.date, last) < row.intervals;
    return reaches ? [{ r, ends: addDays(r.date, row.intervals) }] : [];
  });
  if (!open.length) return null;
  // Of several, the one whose gates close last.
  const { r } = open.reduce((a, b) => (b.ends > a.ends ? b : a));
  const peakKm = Math.max(0, ...weeksBefore(ctx, weekStartOf(r.date, ctx.settings.weekStart), 6).map((w) => w.km)) || null;
  return { ...r, peakKm };
}

/** Push blocks on (later) with their sessions and weekly targets, last first so nothing collides. */
function runPushes(tx: Tx, userId: number, blocks: Block[], pushes: Push[]) {
  for (const p of [...pushes].reverse()) {
    const b = blocks.find((x) => x.id === p.id)!;
    const from = b.startWeek, to = blockEnd(b), days = p.weeks * 7;
    tx.update(t.workouts).set({ date: sql`date(${t.workouts.date}, ${`+${days} days`})` })
      .where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, from), lte(t.workouts.date, to))).run();
    const targets = tx.select().from(t.weekTargets).where(and(eq(t.weekTargets.userId, userId), gte(t.weekTargets.weekStart, from), lte(t.weekTargets.weekStart, to))).all();
    tx.delete(t.weekTargets).where(and(eq(t.weekTargets.userId, userId), gte(t.weekTargets.weekStart, from), lte(t.weekTargets.weekStart, to))).run();
    for (const tg of targets) {
      const ws = addDays(tg.weekStart, days);
      tx.insert(t.weekTargets).values({ ...tg, weekStart: ws })
        .onConflictDoUpdate({ target: [t.weekTargets.userId, t.weekTargets.weekStart], set: { km: tg.km, minutes: tg.minutes, note: tg.note } }).run();
    }
    tx.update(t.blocks).set({ startWeek: addDays(from, days) }).where(and(eq(t.blocks.userId, userId), eq(t.blocks.id, b.id))).run();
  }
}

/** Refuse a save that runs into another block, unless the user agreed to push the next one(s) on. */
function edgeResponse(plan: { conflict: { reason: "overlap" | "started"; block: Block } | null; pushes: Push[] }, pushNext: boolean) {
  if (plan.conflict) return { error: plan.conflict.reason === "started" ? "the next block has already started" : "overlaps another block", conflict: plan.conflict.reason, block: plan.conflict.block };
  if (plan.pushes.length && !pushNext) return { error: "would run into the next block", conflict: "push" as const, pushes: plan.pushes };
  return null;
}

/**
 * Whether a block is shown in time: a sport is turned on, and the goal is in time or there is none and a week holds a ride or a swim.
 * A block with a goal in run km is a run block whatever else its weeks hold.
 */
const inTime = (ctx: Ctx, b: Block, weeks: WeekSummary[]) => ctx.settings.sports.length > 0 && b.goalKm == null
  && (goalMinutes(b) != null || weeks.some((w) => w.weekStart >= b.startWeek && w.weekStart <= blockEnd(b) && mixedWeek(ctx.settings.sports, w)));

/** Build weeks before a lighter one, as "Skapa block" starts from: the style's, and 2:1 for a careful runner. */
const buildWeeksOf = (ctx: Ctx) => {
  const n = styleById(ctx.settings.style).rhythm.buildWeeks;
  return n && ctx.settings.approach !== "normal" ? Math.min(n, 2) : n;
};

/** Minutes trained a week over the last four whole weeks, every sport and gym; a walk or stretching is not in it, as in the week's time. */
function recentMin(ctx: Ctx): number {
  const end = addDays(weekStartOf(ctx.today, ctx.settings.weekStart), -1);
  const secs = repo.listActivities(ctx.db, ctx.userId, { from: addDays(end, -27), to: end })
    .filter((a) => !["walk", "mobility"].includes(sportOf(a.typeKey))).reduce((s, a) => s + a.durationS, 0);
  return Math.round(secs / 60 / 4);
}

/** The runner's own minutes for some of a block's weeks, from the body; null takes a week's away. */
function weekMinutes(b: Record<string, unknown>, block: Pick<Block, "startWeek" | "weeks">): [ISODate, number | null][] {
  if (b.weekMinutes == null) return [];
  if (typeof b.weekMinutes !== "object" || Array.isArray(b.weekMinutes)) throw new BadRequest("weekMinutes must be minutes per week");
  return Object.entries(b.weekMinutes).map(([ws, v]) => {
    const at = daysBetween(block.startWeek, date(ws, "weekMinutes"));
    if (at < 0 || at % 7 || at >= block.weeks * 7) throw new BadRequest("weekMinutes has a week outside the block");
    const min = optNum(v, `weekMinutes.${ws}`, 0, 10_000);
    return [ws, min == null ? null : Math.round(min)];
  });
}

/** More than anyone trains in the longest block there is (minutes). */
const MAX_GOAL_MIN = 100_000;
const GOALS = ["goalKm", "goalMin", "goalSports"] as const;

/**
 * A block's goal from the body: km run, minutes in all, or minutes per sport. A block has one kind, so setting one takes the others
 * away; all left out changes nothing, and null (or an empty `goalSports`) takes that goal away.
 */
function goalFields(b: Record<string, unknown>): Partial<Pick<typeof t.blocks.$inferInsert, "goalKm" | "goalMin" | "goalSports">> {
  if (GOALS.every((k) => b[k] === undefined)) return {};
  const goalKm = optNum(b.goalKm, "goalKm", 0.1, 20_000), goalMin = optNum(b.goalMin, "goalMin", 1, MAX_GOAL_MIN);
  let sports: Partial<Record<Discipline, number>> | null = null;
  if (b.goalSports != null) {
    if (typeof b.goalSports !== "object" || Array.isArray(b.goalSports)) throw new BadRequest("goalSports must be minutes per sport");
    sports = {};
    for (const [k, v] of Object.entries(b.goalSports)) {
      const sport = oneOf(k, ["run", ...TRI_SPORTS] as const, "goalSports");
      const min = Math.round(optNum(v, `goalSports.${sport}`, 0, MAX_GOAL_MIN) ?? 0);
      if (min) sports[sport] = min;
    }
    if (!Object.keys(sports).length) sports = null;
  }
  const set = [goalKm, goalMin, sports].filter((x) => x != null).length;
  if (set > 1) throw new BadRequest("a block has one kind of goal");
  if (set === 1) return { goalKm, goalMin: goalMin == null ? null : Math.round(goalMin), goalSports: sports ? JSON.stringify(sports) : null };
  return Object.fromEntries(GOALS.filter((k) => b[k] !== undefined).map((k) => [k, null]));
}

export function blockRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;
  const find = (ctx: Ctx, id: number) => repo.listBlocks(db, ctx.userId).find((b) => b.id === id) ?? null;

  const fields = (b: Record<string, unknown>) => ({
    kind: oneOf(b.kind, BLOCK_KINDS, "kind"),
    name: optStr(b.name, "name", 60),
    note: optStr(b.note, "note", 200),
  });

  /**
   * Form (TSB: yesterday's fitness − fatigue) going into a block and coming out of it, or today while it runs;
   * null for a block that hasn't started. `pct` is form as a share of fitness, the scale the build band is judged on.
   */
  function blockForm(ctx: Ctx, from: ISODate) {
    if (from > ctx.today) return () => null;
    const at = new Map(loadSeries(ctx, daysBetween(from, ctx.today) + 1).map((p) => [p.date, p]));
    const point = (d: ISODate) => { const p = at.get(d); return p ? { value: Math.round(p.tsb * 10) / 10, pct: Math.round(p.formPct) } : null; };
    return (b: Block) => {
      if (b.startWeek > ctx.today) return null;
      const after = addDays(blockEnd(b), 1);
      const running = after > ctx.today;
      return { start: point(b.startWeek), end: point(running ? ctx.today : after), running };
    };
  }

  /** All blocks with their summaries, plus races for the season strip. */
  r.get("/blocks", (c) => {
    const ctx = ctxFor(db, uid(c));
    const blocks = repo.listBlocks(db, ctx.userId);
    const races = repo.listRaces(db, ctx.userId);
    // Real injury while an A race's phase is on: the client offers a lighter re-plan (the runner chooses).
    const injury = phaseRace(ctx, weekStartOf(ctx.today, ctx.settings.weekStart)) ? injuryNow(ctx) : null;
    const recent = ctx.settings.sports.length ? { recentMin: recentMin(ctx) } : {};
    if (!blocks.length) return c.json({ today: ctx.today, blocks: [], races, injury, ...recent });
    const from = blocks[0].startWeek, to = blocks.map(blockEnd).sort().at(-1)!;
    const s = weekSummariesWithHistory(ctx, from, to);
    const formOf = blockForm(ctx, from);
    const targets = ctx.settings.sports.length ? repo.getTargets(db, ctx.userId, from, to) : null;
    const timeOf = (b: Block) => (targets && inTime(ctx, b, s.weeks) ? { time: summarizeBlockTime(b, s.weeks, ctx.today, {
      refsOn: (d) => planRefsOn(ctx, d), buildWeeks: buildWeeksOf(ctx), minutesOf: (ws) => targets.get(ws)?.minutes ?? null,
      loadOf: (a) => {
        if (!a.segments) return { sport: activityRow(a), load: loadOf(ctx, a).load };
        const parts = swimrunLoadOf(ctx, a);
        return [{ sport: "run", load: parts.run }, { sport: "swim", load: parts.swim }];
      },
    }) } : {});
    return c.json({
      today: ctx.today,
      races, injury, ...recent,
      blocks: blocks.map((b) => ({ ...b, summary: { ...summarizeBlock(b, s.weeks, ctx.today, { zonesOf: s.zonesOf, history: s.history }), ...timeOf(b) }, form: formOf(b) })),
    });
  });

  /** Upcoming races with a taper suggestion (A races) and volume / long-run hints for halves and marathons. */
  r.get("/races/hints", (c) => {
    const ctx = ctxFor(db, uid(c));
    const races = repo.listRunRaces(db, ctx.userId).filter((x) => x.date >= ctx.today && x.date <= addDays(ctx.today, 366));
    if (!races.length) return c.json({ today: ctx.today, hints: {} });
    const s = weekSummariesWithHistory(ctx, addDays(races[0].date, -7 * 7), races.at(-1)!.date);
    const ws = (d: string) => weekStartOf(d, ctx.settings.weekStart);
    return c.json({ today: ctx.today, hints: Object.fromEntries(races.map((x) => [x.id, raceHints(x, s.weeks, ws)])) });
  });

  /** A block the runner plans by hand: its weeks and an optional goal, no sessions. Skapa block writes its own (blockplan.ts). */
  r.post("/blocks", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const f = { ...fields(b), ...goalFields(b) };
    const startWeek = weekStartParam(ctx, b.startWeek);
    const weeks = num(b.weeks, "weeks", 1, MAX_WEEKS);
    if (!Number.isInteger(weeks)) throw new BadRequest("weeks must be a whole number");
    const blocks = repo.listBlocks(db, ctx.userId);
    const edge = checkEdges({ startWeek, weeks }, blocks, ctx.today);
    const refused = edgeResponse(edge.ok ? { conflict: null, pushes: edge.pushes } : { conflict: { reason: edge.reason, block: edge.block }, pushes: [] }, !!b.pushNext);
    if (refused) return c.json(refused, 409);
    const id = db.transaction((tx) => {
      if (edge.ok) runPushes(tx, ctx.userId, blocks, edge.pushes);
      return tx.insert(t.blocks).values({ userId: ctx.userId, ...f, startWeek, weeks }).returning({ id: t.blocks.id }).get().id;
    });
    return c.json({ id }, 201);
  });

  /** Change name, kind, note, goal, start or length, and the runner's own minutes for its weeks. Sessions stay where they are (they belong by date). */
  r.patch("/blocks/:id", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const existing = find(ctx, idParam(c.req.param("id")));
    if (!existing) return c.json({ error: "not found" }, 404);
    const f = fields({ kind: existing.kind, name: existing.name, note: existing.note, ...b }), goal = goalFields(b);
    const startWeek = b.startWeek === undefined ? existing.startWeek : weekStartParam(ctx, b.startWeek);
    const weeks = b.weeks === undefined ? existing.weeks : num(b.weeks, "weeks", 1, MAX_WEEKS);
    if (!Number.isInteger(weeks)) throw new BadRequest("weeks must be a whole number");
    const minutes = weekMinutes(b, { startWeek, weeks });
    const blocks = repo.listBlocks(db, ctx.userId);
    const edge = checkEdges({ id: existing.id, startWeek, weeks }, blocks, ctx.today);
    const refused = edgeResponse(edge.ok ? { conflict: null, pushes: edge.pushes } : { conflict: { reason: edge.reason, block: edge.block }, pushes: [] }, !!b.pushNext);
    if (refused) return c.json(refused, 409);
    db.transaction((tx) => {
      if (edge.ok) runPushes(tx, ctx.userId, blocks, edge.pushes);
      tx.update(t.blocks).set({ ...f, ...goal, startWeek, weeks }).where(and(eq(t.blocks.userId, ctx.userId), eq(t.blocks.id, existing.id))).run();
      // Only the minutes: a week's km and note stay as they are.
      for (const [weekStart, min] of minutes) {
        const own = and(eq(t.weekTargets.userId, ctx.userId), eq(t.weekTargets.weekStart, weekStart));
        const was = tx.select().from(t.weekTargets).where(own).get();
        if (was && min == null && was.km == null && !was.note) tx.delete(t.weekTargets).where(own).run();
        else if (was) tx.update(t.weekTargets).set({ minutes: min }).where(own).run();
        else if (min != null) tx.insert(t.weekTargets).values({ userId: ctx.userId, weekStart, minutes: min }).run();
      }
    });
    return c.json({ ok: true });
  });

  /**
   * Delete a block. Its sessions stay as "no block" unless `workouts=1`: then planned sessions not yet done
   * (from today on, no run linked) go too, and so do the weekly targets of its weeks not yet started. A
   * suggested block wrote those targets, and a target left behind would size the next "Föreslå veckan".
   */
  r.delete("/blocks/:id", (c) => {
    const ctx = ctxFor(db, uid(c));
    const existing = find(ctx, idParam(c.req.param("id")));
    if (!existing) return c.json({ error: "not found" }, 404);
    let deleted = 0, targets = 0;
    const doomed = c.req.query("workouts") === "1"
      ? weekSummariesWithHistory(ctx, existing.startWeek, blockEnd(existing)).weeks.flatMap((w) => w.sessions)
        .filter((s) => s.workout.status === "planned" && !s.activity && s.workout.date >= ctx.today).map((s) => s.workout.id)
      : [];
    db.transaction((tx) => {
      for (const id of doomed) deleted += tx.delete(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, id))).run().changes;
      if (c.req.query("workouts") === "1") {
        targets = tx.delete(t.weekTargets).where(and(eq(t.weekTargets.userId, ctx.userId),
          gt(t.weekTargets.weekStart, ctx.today), gte(t.weekTargets.weekStart, existing.startWeek), lte(t.weekTargets.weekStart, blockEnd(existing)))).run().changes;
      }
      tx.delete(t.blocks).where(and(eq(t.blocks.userId, ctx.userId), eq(t.blocks.id, existing.id))).run();
    });
    return c.json({ deleted, targets });
  });

  return r;
}

