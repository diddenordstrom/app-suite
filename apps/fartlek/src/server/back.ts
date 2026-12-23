import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { stepRefs, type Ctx } from "./analysis";
import { BACK, backAfter, backFields, easeBack, type BackAnswer, type BackFields, type BackItem } from "../shared/backweek";
import { addDays, weekStartOf, type ISODate } from "../shared/dates";
import { r1 } from "../shared/num";
import { workoutDiscipline } from "../shared/sports";
import type { Workout } from "../shared/types";

/*
 * The first week back after a pause at 70 % (docs/decisions/fartlek-sick-mode.md), as Idag offers it: before → after, written only
 * on a yes, and undone with what the pause itself remembers.
 */

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export interface BackView {
  id: number;
  state: "offer" | "eased";
  /** The last day of the week back. */
  to: ISODate;
  sessions: (Workout & { was: BackFields })[];
  /** Run km of the week's sessions still to do, before and after; null when none is in km. */
  km: { from: number; to: number } | null;
  stamp: string;
}

const same = (a: BackFields, b: BackFields) => JSON.stringify(a) === JSON.stringify(b);
const runKm = (w: Pick<Workout, "type" | "sport">, f: BackFields) => (workoutDiscipline({ ...w, type: f.type }) === "run" ? f.distanceKm ?? 0 : 0);

const answerOf = (db: Db | Tx, userId: number, id: number): BackAnswer | null => {
  const raw = db.select({ back: t.awayPeriods.back }).from(t.awayPeriods).where(and(eq(t.awayPeriods.userId, userId), eq(t.awayPeriods.id, id))).get()?.back;
  return raw ? (JSON.parse(raw) as BackAnswer) : null;
};
const setAnswer = (db: Db | Tx, userId: number, id: number, a: BackAnswer | null) =>
  db.update(t.awayPeriods).set({ back: a && JSON.stringify(a) }).where(and(eq(t.awayPeriods.userId, userId), eq(t.awayPeriods.id, id))).run();

const write = (tx: Tx, userId: number, id: number, f: BackFields) =>
  tx.update(t.workouts).set({ ...f, focus: f.focus ?? null, treadmill: !!f.treadmill, effort: f.effort ?? null, steps: f.steps ? JSON.stringify(f.steps) : null })
    .where(and(eq(t.workouts.userId, userId), eq(t.workouts.id, id))).run();

/** A planned session that can still change: not run yet, today's included. */
function openIn(ctx: Ctx, to: ISODate): (w: Workout) => boolean {
  const ran = new Set(repo.listActivities(ctx.db, ctx.userId, { from: ctx.today, to }).map((a) => `${a.date} ${a.isRun}`));
  return (w) => w.status === "planned" && !w.manualActivityId && w.type !== "rest" && !ran.has(`${w.date} ${workoutDiscipline(w) === "run"}`);
}

/** The offer, or the eased week while it lasts; null when there is nothing to say (no pause just over, a race in the week, a "no"). */
export function backView(ctx: Ctx): BackView | null {
  const { db, userId, today } = ctx;
  const p = backAfter(repo.listAway(db, userId), today);
  if (!p) return null;
  const firstDay = addDays(p.to, 1), to = addDays(p.to, BACK.days);
  const answer = answerOf(db, userId, p.id!);
  if (answer?.answer === "kept") return null;
  const all = repo.listWorkouts(db, userId, today, to);
  if (all.some((w) => w.type === "race") || repo.listRaces(db, userId).some((r) => r.date >= today && r.date <= to)) return null;
  const week = all.filter(openIn(ctx, to));
  const items = answer ? answer.items : easeBack(week, firstDay, { units: ctx.settings.units, longCapKm: null, steps: (d) => stepRefs(ctx, today, d) });
  const byId = new Map(items.map((x) => [x.id, x]));
  // An eased session changed by hand since is the runner's own: it is no longer shown as eased, nor undone.
  const sessions = week.flatMap((w) => {
    const x = byId.get(w.id);
    return x && (!answer || same(backFields(w), x.to)) ? [{ ...w, ...x.to, was: x.from }] : [];
  });
  if (!sessions.length) return null;
  const eased = new Map(sessions.map((s) => [s.id, s]));
  const km = (of: "from" | "to") => r1(week.reduce((s, w) => s + runKm(w, eased.has(w.id) ? byId.get(w.id)![of] : backFields(w)), 0));
  const from = km("from");
  return {
    id: p.id!, state: answer ? "eased" : "offer", to, sessions, km: from > 0 ? { from, to: km("to") } : null,
    stamp: createHash("sha256").update(JSON.stringify(items)).digest("hex").slice(0, 16),
  };
}

/** Write the offer that was shown. False when the plan has changed since (`stamp`). */
export function easeWeek(ctx: Ctx, stamp: unknown): boolean {
  const v = backView(ctx);
  if (!v || v.state !== "offer" || v.stamp !== stamp) return false;
  const items: BackItem[] = v.sessions.map((s) => ({ id: s.id, from: s.was, to: backFields(s) }));
  // A week's km target follows its sessions, so an eased week isn't read as one that fell short.
  const less = new Map<ISODate, number>();
  for (const s of v.sessions) {
    const ws = weekStartOf(s.date, ctx.settings.weekStart);
    less.set(ws, (less.get(ws) ?? 0) + runKm(s, s.was) - runKm(s, backFields(s)));
  }
  const starts = [...less.keys()].sort();
  const now = repo.getTargets(ctx.db, ctx.userId, starts[0], starts.at(-1)!);
  const targets = starts.flatMap((weekStart) => {
    const km = now.get(weekStart)?.km;
    return km != null && less.get(weekStart)! > 0 ? [{ weekStart, from: km, to: Math.max(0, r1(km - less.get(weekStart)!)) }] : [];
  });
  ctx.db.transaction((tx) => {
    for (const x of items) write(tx, ctx.userId, x.id, x.to);
    for (const x of targets) setKm(tx, ctx.userId, x.weekStart, x.to);
    setAnswer(tx, ctx.userId, v.id, { answer: "eased", items, targets });
  });
  return true;
}

/** "Behåll planen": the offer goes for this pause. */
export function keepWeek(ctx: Ctx): void {
  const v = backView(ctx);
  if (v?.state === "offer") setAnswer(ctx.db, ctx.userId, v.id, { answer: "kept" });
}

/**
 * Put back what the latest easing changed, from today on: what was edited since, or already run, stays. Without `answer` the offer
 * comes back; a new pause closes it instead, so the next week back is worked out from the plan's own sizes.
 */
export function undoEase(tx: Tx, ctx: Ctx, answer: BackAnswer | null = null): void {
  const p = backAfter(repo.listAway(ctx.db, ctx.userId), ctx.today);
  const a = p && answerOf(tx, ctx.userId, p.id!);
  if (!p || a?.answer !== "eased") return;
  const to = addDays(p.to, BACK.days), open = openIn(ctx, to);
  const now = new Map(repo.listWorkouts(ctx.db, ctx.userId, ctx.today, to).filter(open).map((w) => [w.id, w]));
  const back = new Map<ISODate, number>();
  for (const x of a.items) {
    const w = now.get(x.id);
    if (!w || !same(backFields(w), x.to)) continue;
    write(tx, ctx.userId, x.id, x.from);
    const ws = weekStartOf(w.date, ctx.settings.weekStart);
    back.set(ws, (back.get(ws) ?? 0) + runKm(w, x.from) - runKm(w, x.to));
  }
  for (const x of a.targets) {
    const km = repo.getTargets(ctx.db, ctx.userId, x.weekStart, x.weekStart).get(x.weekStart)?.km;
    if (km === x.to && back.get(x.weekStart)) setKm(tx, ctx.userId, x.weekStart, Math.min(x.from, r1(km + back.get(x.weekStart)!)));
  }
  setAnswer(tx, ctx.userId, p.id!, answer);
}

const setKm = (tx: Tx, userId: number, weekStart: ISODate, km: number) =>
  tx.update(t.weekTargets).set({ km }).where(and(eq(t.weekTargets.userId, userId), eq(t.weekTargets.weekStart, weekStart))).run();
