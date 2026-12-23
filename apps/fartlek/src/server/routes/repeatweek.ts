import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { ctxFor, planRefsOn, stepRefs, type Ctx } from "../analysis";
import { longestRun, spikeFrom } from "./blocks";
import { effortFor, restoreRows, runUndo } from "./nextweek";
import { addDays, weekStartOf, type ISODate } from "../../shared/dates";
import { spikeMax } from "../../shared/nextweek";
import { baseWeek, REPEAT, REPEAT_PICKS, repeatItems, type PastWeekInfo, type RepeatOption, type RepeatPick, type RepeatWeekRes } from "../../shared/repeatweek";
import { mixedWeek, workoutDiscipline } from "../../shared/sports";
import { sportWeek } from "../../shared/sportweek";
import type { SessionView } from "../../shared/compliance";
import type { Workout } from "../../shared/types";
import { body, date, oneOf, router, BadRequest } from "./util";

/*
 * "Kopiera veckan" (docs/decisions/fartlek-repeat-week.md). GET works out the three weeks to choose from; POST works them out
 * again and writes the chosen one, refused when it is no longer the week the runner was shown (`stamp`), in place of what was
 * planned (only what was shown). It returns what it replaced, so undo can put the week and its target back as they were.
 */

/** Weeks a block or an earlier copy made easier on purpose. */
const EASIER = /backoff|taper|recovery/i;

export function repeatWeekRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  /** The first day of a week that hasn't started, or starts today: a copy is always a whole week. */
  const weekParam = (ctx: Ctx, v: unknown): ISODate => {
    const ws = date(v, "weekStart");
    if (weekStartOf(ws, ctx.settings.weekStart) !== ws) throw new BadRequest("weekStart must be the first day of a week");
    if (ws < ctx.today) throw new BadRequest("weekStart must be a week that hasn't started");
    return ws;
  };
  const raceIn = (ctx: Ctx, ws: ISODate, workouts: Workout[]) => {
    const end = addDays(ws, 6);
    return workouts.some((w) => w.type === "race") || repo.listRaces(db, ctx.userId).some((x) => x.date >= ws && x.date <= end);
  };
  const sessionsOf = (ctx: Ctx, ws: ISODate) => repo.listWorkouts(db, ctx.userId, ws, addDays(ws, 6)).filter((w) => w.status !== "dropped");
  const replacedIn = (ctx: Ctx, ws: ISODate) => repo.listWorkouts(db, ctx.userId, ws, addDays(ws, 6)).filter((w) => w.status === "planned");

  const view = (ctx: Ctx, weekStart: ISODate): RepeatWeekRes => {
    if (raceIn(ctx, weekStart, repo.listWorkouts(db, ctx.userId, weekStart, addDays(weekStart, 6)))) return { weekStart, ok: false, reason: "race" };
    const starts = Array.from({ length: REPEAT.lookBack }, (_, i) => addDays(weekStart, -7 * (i + 1)));
    const targets = repo.getTargets(db, ctx.userId, starts.at(-1)!, starts[0]);
    // A race is run once: it is never part of a copy.
    const past = new Map(starts.map((ws) => [ws, sessionsOf(ctx, ws)]));
    const copied = (ws: ISODate) => past.get(ws)!.filter((w) => w.type !== "race");
    if (!copied(starts[0]).length) return { weekStart, ok: false, reason: "empty" };
    const info = starts.map((ws): PastWeekInfo => ({ weekStart: ws, sessions: copied(ws).length, light: EASIER.test(targets.get(ws)?.note ?? ""), race: raceIn(ctx, ws, past.get(ws)!) }));
    const base = baseWeek(info);

    const longest = longestRun(ctx, spikeFrom(ctx, weekStart), addDays(weekStart, -1));
    const longCapKm = longest > 0 ? repo.tuned(db, ctx.userId, () => spikeMax(longest)) : null;
    const refs = { units: ctx.settings.units, longCapKm, steps: (d: Parameters<typeof stepRefs>[2]) => stepRefs(ctx, weekStart, d) };
    const planRefs = planRefsOn(ctx, ctx.today);
    const planned = (ws: Workout[]): SessionView[] => ws.map((workout) => ({ workout, outcome: "upcoming", match: null, activity: null }));
    // Counted as a week ahead, so before and after are both the plan and never what was done.
    const sums = (items: Workout[]) => sportWeek({ weekStart, sessions: planned(items), extras: [] }, planRefs, addDays(weekStart, -1));

    const option = (pick: RepeatPick): RepeatOption => {
      const source = pick === "same" ? starts[0] : base.source;
      const items = repeatItems(copied(source), source, weekStart, pick, refs);
      const stamp = createHash("sha256").update(JSON.stringify([source, items])).digest("hex").slice(0, 16);
      return { pick, source, items, before: sums(items.map((x) => ({ ...x, ...x.from }))), after: sums(items), stamp };
    };
    const options = { same: option("same"), build: option("build"), light: option("light") };
    return {
      weekStart, ok: true, options, passed: base.passed, longCapKm, replaces: replacedIn(ctx, weekStart),
      mixed: REPEAT_PICKS.some((p) => mixedWeek(ctx.settings.sports, { sessions: planned(options[p].items), extras: [] })),
    };
  };

  r.get("/plan/repeat-week", (c) => {
    const ctx = ctxFor(db, uid(c));
    return c.json(view(ctx, weekParam(ctx, c.req.query("weekStart"))));
  });

  r.post("/plan/repeat-week", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const weekStart = weekParam(ctx, b.weekStart), pick = oneOf(b.pick, REPEAT_PICKS, "pick");
    const v = view(ctx, weekStart);
    if (!v.ok) return c.json({ error: v.reason === "race" ? "the week has a race" : "the week before is empty", conflict: v.reason }, 409);
    const { items, source, stamp } = v.options[pick];
    const shown = new Set(Array.isArray(b.replace) ? b.replace.map((x: unknown) => Number(x)) : []);
    if (stamp !== b.stamp || v.replaces.length !== shown.size || v.replaces.some((w) => !shown.has(w.id))) {
      return c.json({ error: "the week changed since it was shown", conflict: "changed" }, 409);
    }
    const all = repo.getTargets(db, ctx.userId, source, weekStart);
    const before = all.get(weekStart) ?? null, from = all.get(source) ?? null;
    const runKm = Math.round(items.reduce((s, w) => s + (workoutDiscipline(w) === "run" ? w.distanceKm ?? 0 : 0), 0) * 10) / 10;
    // A lighter week says so (the next build then passes it by); a km target follows the copy when either week has one.
    const light = pick === "light" || (pick === "same" && EASIER.test(from?.note ?? ""));
    const target = {
      km: runKm > 0 && (before?.km != null || from?.km != null) ? runKm : before?.km ?? null, minutes: before?.minutes ?? null,
      note: light ? "backoff" : EASIER.test(before?.note ?? "") ? null : before?.note ?? null,
    };
    const ids: number[] = [];
    db.transaction((tx) => {
      for (const w of v.replaces) tx.delete(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, w.id))).run();
      const copyOf = new Map<number, number>();
      for (const w of items) {
        const id = tx.insert(t.workouts).values({
          userId: ctx.userId, date: w.date, type: w.type, distanceKm: w.distanceKm, durationMin: w.durationMin, zone2: w.zone2, sport: w.sport,
          effort: effortFor(ctx.settings, w.type, w.sport, w.effort ?? null), course: w.course ? JSON.stringify(w.course) : null, notes: w.notes,
          steps: w.steps ? JSON.stringify(w.steps) : null, blueprint: w.blueprint, focus: w.focus ?? null, treadmill: !!w.treadmill, slot: w.slot ?? null,
        }).returning({ id: t.workouts.id }).get().id;
        copyOf.set(w.id, id);
        ids.push(id);
      }
      for (const w of items) {
        const first = w.brickOf != null ? copyOf.get(w.brickOf) : null;
        if (first) tx.update(t.workouts).set({ brickOf: first }).where(eq(t.workouts.id, copyOf.get(w.id)!)).run();
      }
      setTarget(tx, ctx.userId, weekStart, target);
    });
    return c.json({ ids, removed: v.replaces, targetBefore: before });
  });

  /** Undo: the copy goes, and the sessions and the target it replaced come back. */
  r.post("/plan/repeat-week/undo", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const weekStart = date(b.weekStart, "weekStart"), end = addDays(weekStart, 6);
    if (weekStartOf(weekStart, ctx.settings.weekStart) !== weekStart) throw new BadRequest("weekStart must be the first day of a week");
    const ids = Array.isArray(b.ids) ? b.ids.map((x: unknown) => Number(x)).filter(Number.isInteger) : [];
    if (ids.length > 120) throw new BadRequest("too many sessions");
    const rows = restoreRows(ctx, b.restore, weekStart, end);
    const tg = (b.targetBefore ?? {}) as Record<string, unknown>;
    db.transaction((tx) => {
      runUndo(tx, ctx, ids, rows, weekStart, end);
      setTarget(tx, ctx.userId, weekStart, {
        km: typeof tg.km === "number" ? tg.km : null, minutes: typeof tg.minutes === "number" ? tg.minutes : null, note: typeof tg.note === "string" ? tg.note.slice(0, 200) : null,
      });
    });
    return c.json({ ok: true });
  });

  return r;
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
function setTarget(tx: Tx, userId: number, weekStart: ISODate, v: { km: number | null; minutes: number | null; note: string | null }) {
  tx.delete(t.weekTargets).where(and(eq(t.weekTargets.userId, userId), eq(t.weekTargets.weekStart, weekStart))).run();
  if (v.km != null || v.minutes != null || v.note) tx.insert(t.weekTargets).values({ userId, weekStart, ...v }).run();
}
