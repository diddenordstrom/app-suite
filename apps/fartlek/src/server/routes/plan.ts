import { and, eq, gte, lte } from "drizzle-orm";
import type { Race, RaceCourse, RaceLegs } from "../../shared/types";
import { courseLegs, courseTotals, readCourse } from "../../shared/swimrun";
import { triKm, triTotal, type TriLeg } from "../../shared/trirace";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { afterResult, raceChecks, resultSuggestions } from "../races";
import { lockRacePace, phaseRace, racePaceView } from "../racephase";
import { RACE_PHASE } from "../../shared/racephase";
import { refreshSkeleton } from "../raceplan";
import { offerFor, spiceable, SPICES } from "../spice";
import { ctxFor, loadsWithToday, stepMatchFor, planLoadOn, stepRefs, weekSummaries, withSportWeek, type Ctx } from "../analysis";
import { effortFor, habitLoads } from "./nextweek";
import { brickFits } from "../../shared/brick";
import { workoutDiscipline } from "../../shared/sports";
import { addLoad, NO_LOAD, pmc, type DayLoad } from "../../shared/load";
import { stepSummary } from "../../shared/stepmatch";
import { parseSteps, plannedFromSteps, readSteps, type WorkoutSteps } from "../../shared/steps";
import { SLOTS } from "../../shared/slot";
import { addDays, weekStartOf } from "../../shared/dates";
import { fromUserDist } from "../../shared/format";
import { CROSS_SPORTS, EFFORTS, SKIP_REASONS, TRI_SPORTS, WORKOUT_TYPES, type CrossSport, type Effort, type Workout, type WorkoutType } from "../../shared/types";
import { body, date, idParam, oneOf, optNum, optStr, router, BadRequest, isDate } from "./util";

export function planRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;
  const own = <T extends typeof t.workouts | typeof t.races>(tbl: T, userId: number, id: number) =>
    and(eq(tbl.userId, userId), eq(tbl.id, id));

  /** Everything the calendar needs for a date range. */
  r.get("/plan", (c) => {
    const ctx = ctxFor(db, uid(c));
    const from = isDate(c.req.query("from")) ? c.req.query("from")! : weekStartOf(ctx.today, ctx.settings.weekStart);
    const to = isDate(c.req.query("to")) ? c.req.query("to")! : addDays(from, 34);
    if (to < from || (Date.parse(to) - Date.parse(from)) / 864e5 > 200) throw new BadRequest("range too large");
    const weeks = weekSummaries(ctx, from, to).map((w) => ({
      ...withSportWeek(ctx, w),
      // Structured sessions that were run carry how their reps went, for the week chip.
      sessions: w.sessions.map((s) => (s.workout.steps && s.activity
        ? { ...s, stepSummary: stepSummary(stepMatchFor(ctx, s.activity, s.workout.steps, s.workout.date)) }
        : s)),
    }));
    // Form the day after each week, as a share of fitness: what was run, then the planned sessions from tomorrow on, with the
    // other-sports habit the engine adds (as seedFor and the block editor count it), so a week reads
    // the same word here and in the editor. The week's word reads it.
    const last = weeks.length ? addDays(weeks[weeks.length - 1].weekStart, 7) : to;
    const planLoad = planLoadOn(ctx, ctx.today);
    const future = new Map<string, DayLoad>();
    for (let d = addDays(ctx.today, 1); d <= last; d = addDays(d, 1)) future.set(d, NO_LOAD);
    for (const [d, l] of habitLoads(ctx, addDays(ctx.today, 1), last)) addLoad(future, d, l);
    for (const w of repo.listWorkouts(db, ctx.userId, addDays(ctx.today, 1), last)) if (w.status === "planned") addLoad(future, w.date, planLoad(w));
    const points = new Map(pmc(loadsWithToday(ctx), weeks[0]?.weekStart ?? from, ctx.today, future).map((p) => [p.date, p]));
    return c.json({
      today: ctx.today,
      weeks: weeks.map((w) => {
        const end = addDays(w.weekStart, 7);
        const p = points.get(end);
        // A week that is over has its status instead, and a week with nothing planned has no word.
        const open = addDays(w.weekStart, 6) >= ctx.today && w.sessions.some((x) => x.workout.status === "planned");
        return { ...w, formPct: p && open && p.ctl > 0 ? p.formPct : null };
      }),
      targets: Object.fromEntries(repo.getTargets(db, ctx.userId, weeks[0]?.weekStart ?? from, to)),
      races: repo.listRaces(db, ctx.userId),
      blocks: repo.listBlocks(db, ctx.userId),
      // The race plan's targets for weeks not in a block yet (docs/decisions/fartlek-race-plan-skeleton.md). Never read as a target.
      skeleton: Object.fromEntries(repo.listPlanWeeks(db, ctx.userId, weeks[0]?.weekStart ?? from, to).filter((w) => w.km != null)
        .map((w) => [w.weekStart, { phase: w.phase, km: w.km!, longKm: w.longKm }])),
    });
  });

  const workoutFields = (b: Record<string, unknown>, partial: boolean) => {
    const out: Partial<typeof t.workouts.$inferInsert> = {};
    if (!partial || b.date !== undefined) out.date = date(b.date);
    if (!partial || b.type !== undefined) out.type = oneOf(b.type, WORKOUT_TYPES, "type");
    if (b.distanceKm !== undefined) out.distanceKm = optNum(b.distanceKm, "distance", 0, 500);
    if (b.durationMin !== undefined) out.durationMin = optNum(b.durationMin, "duration", 0, 1440);
    if (b.zone2 !== undefined) out.zone2 = !!b.zone2;
    if (b.sport !== undefined) out.sport = b.sport === null ? null : oneOf(b.sport, CROSS_SPORTS, "sport");
    // Only a cross session has a sport (docs/decisions/fartlek-cross-sports.md).
    if (out.type !== undefined && out.type !== "cross") out.sport = null;
    // A swimrun's legs (docs/decisions/fartlek-swimrun.md).
    if (b.course !== undefined) {
      const course = b.course === null ? null : readCourse(b.course);
      if (b.course !== null && !course) throw new BadRequest("course must be legs of run and swim");
      out.course = course && JSON.stringify(course);
    }
    if (b.effort !== undefined) out.effort = b.effort === null ? null : oneOf(b.effort, EFFORTS, "effort");
    if (b.slot !== undefined) out.slot = b.slot === null ? null : oneOf(b.slot, SLOTS, "slot");
    if (b.notes !== undefined) out.notes = optStr(b.notes, "notes", 500);
    if (b.status !== undefined) out.status = oneOf(b.status, ["planned", "skipped", "dropped"] as const, "status");
    if (b.skipReason !== undefined) out.skipReason = b.skipReason === null ? null : oneOf(b.skipReason, SKIP_REASONS, "skipReason");
    if (b.manualActivityId !== undefined) out.manualActivityId = optStr(b.manualActivityId, "activity", 100);
    if (b.manualUnlinked !== undefined) out.manualUnlinked = !!b.manualUnlinked;
    return out;
  };

  /** A saved session as every other answer gives it. */
  const saved = (ctx: Ctx, w: { id: number; date: string }): Workout => repo.listWorkouts(db, ctx.userId, w.date, w.date).find((x) => x.id === w.id)!;
  /** Sessions stored as going straight after `id`, whether or not the link still holds. */
  const secondsOf = (ctx: Ctx, id: number) => db.select().from(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.brickOf, id))).all();
  const loosen = (ctx: Ctx, ids: number[]) => { for (const id of ids) db.update(t.workouts).set({ brickOf: null }).where(own(t.workouts, ctx.userId, id)).run(); };

  type Row = typeof t.workouts.$inferSelect;
  /** What a session is after the change, for the rules that need the whole of it. */
  const merged = (f: Partial<typeof t.workouts.$inferInsert>, current: Row | null) => {
    const type = (f.type ?? current!.type) as WorkoutType;
    return { id: current?.id ?? 0, date: f.date ?? current!.date, type, sport: type === "cross" ? ((f.sport !== undefined ? f.sport : current?.sport) ?? null) as CrossSport | null : null };
  };

  /** The effort the session is saved with; asking for one on anything but a ride or a swim is a mistake. */
  const applyEffort = (ctx: Ctx, f: Partial<typeof t.workouts.$inferInsert>, current: Row | null) => {
    const w = merged(f, current);
    const effort = effortFor(ctx.settings, w.type, w.sport, (f.effort !== undefined ? f.effort : current?.effort ?? null) as Effort | null);
    if (f.effort && !effort) throw new BadRequest("only a ride, a swim or a swimrun has an effort");
    f.effort = effort;
    // Legs go with the swimrun: a session turned into something else leaves them.
    if (w.sport !== "swimrun") {
      if (f.course) throw new BadRequest("only a swimrun has legs");
      f.course = null;
    } else if (f.course || current?.course) f.distanceKm = null;
  };

  /**
   * A brick (shared/brick.ts): the second session says which one it follows. Either half moved, or changed so both are the same
   * sport, breaks it, and what is left is two ordinary sessions; each half moves alone. The second has no time of day of its own.
   */
  const applyBrick = (ctx: Ctx, b: Record<string, unknown>, f: Partial<typeof t.workouts.$inferInsert>, current: Row | null) => {
    const w = merged(f, current);
    if (b.brickOf != null) {
      const first = Number.isInteger(b.brickOf) ? db.select().from(t.workouts).where(own(t.workouts, ctx.userId, b.brickOf as number)).get() : null;
      if (!first || !brickFits(repo.toWorkout(first), w)) throw new BadRequest("brickOf must be a session of another sport on the same day");
      const live = saved(ctx, first);
      if (live.status !== "planned") throw new BadRequest("brickOf must be a session that is still planned");
      const day = repo.listWorkouts(db, ctx.userId, first.date, first.date);
      if (live.brickOf != null || day.some((x) => x.id !== current?.id && x.brickOf === first.id) || (current && day.some((x) => x.brickOf === current.id))) throw new BadRequest("a brick is two sessions");
      // An old link that no longer holds would otherwise read as a chain.
      if (first.brickOf != null) loosen(ctx, [first.id]);
      f.brickOf = first.id;
    } else if (b.brickOf === null) f.brickOf = null;
    else if (current?.brickOf != null) {
      const first = db.select().from(t.workouts).where(own(t.workouts, ctx.userId, current.brickOf)).get();
      if (w.date !== current.date || !first || !brickFits(repo.toWorkout(first), w)) f.brickOf = null;
    }
    if (f.brickOf !== undefined ? f.brickOf != null : current?.brickOf != null) f.slot = null;
    if (current) loosen(ctx, secondsOf(ctx, current.id).filter((x) => w.date !== current.date || !brickFits(w, repo.toWorkout(x))).map((x) => x.id));
  };

  /**
   * Steps from the body's `stepsText` (any language the parser reads; empty = no steps), or the
   * workout's current ones. Only running, rides and swims can have steps, read as their own sport's; ones written for another
   * sport go when the session changes sport. When there are steps, the planned amount is derived from them for the workout's date.
   */
  const applySteps = (ctx: Ctx, b: Record<string, unknown>, f: Partial<typeof t.workouts.$inferInsert>, current: Row | null) => {
    const sport = workoutDiscipline(merged(f, current));
    let steps: WorkoutSteps | null = readSteps(current?.steps ?? null);
    if (current && workoutDiscipline(merged({}, current)) !== sport) steps = null;
    if (b.stepsText !== undefined) {
      if (b.stepsText !== null && typeof b.stepsText !== "string") throw new BadRequest("stepsText must be text");
      const parsed = parseSteps(String(b.stepsText ?? ""), ctx.settings.units, sport ?? "run");
      if (parsed.errors.length) throw new BadRequest(`steps: ${parsed.errors.map((e) => `${e.key} ${JSON.stringify(e.params ?? {})}`).join("; ")}`);
      steps = parsed.steps;
    }
    if (b.stepsText && !sport) throw new BadRequest("only runs, rides and swims can have steps");
    if (b.stepsText === undefined && !current?.steps) return;
    f.steps = steps ? JSON.stringify(steps) : null;
    if (steps) Object.assign(f, plannedFromSteps(steps, stepRefs(ctx, f.date ?? current!.date, sport!), sport!));
  };

  /** What step targets resolve against on a date, so the dialog can preview steps as they are typed. */
  r.get("/workouts/step-refs", (c) => {
    const ctx = ctxFor(db, uid(c));
    const d = c.req.query("date");
    const sport = c.req.query("sport") ? oneOf(c.req.query("sport"), ["run", ...TRI_SPORTS] as const, "sport") : "run";
    return c.json(stepRefs(ctx, isDate(d) ? d! : ctx.today, sport));
  });

  r.post("/workouts", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const f = workoutFields(b, false);
    applyEffort(ctx, f, null);
    applySteps(ctx, b, f, null);
    applyBrick(ctx, b, f, null);
    const row = db.insert(t.workouts).values({ userId: ctx.userId, ...f, date: f.date!, type: f.type! }).returning().get();
    return c.json(saved(ctx, row));
  });
  r.patch("/workouts/:id", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const where = own(t.workouts, ctx.userId, idParam(c.req.param("id")));
    const current = db.select().from(t.workouts).where(where).get();
    if (!current) return c.json({ error: "not found" }, 404);
    const f = workoutFields(b, true);
    if (f.manualActivityId) f.manualUnlinked = false;
    if (f.manualUnlinked) f.manualActivityId = null;
    if (f.status === "planned") f.skipReason = null;
    applyEffort(ctx, f, current);
    applySteps(ctx, b, f, current);
    applyBrick(ctx, b, f, current);
    const row = db.update(t.workouts).set(f).where(where).returning().get();
    return c.json(saved(ctx, row!));
  });
  /**
   * A long run's spice from Idag (docs/decisions/fartlek-phased-road.md, step 6): the chosen steps at marathon pace and the
   * choice in `focus`; null puts the easy long run back. The km stay the same.
   */
  r.post("/workouts/:id/spice", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const where = own(t.workouts, ctx.userId, idParam(c.req.param("id")));
    const row = db.select().from(t.workouts).where(where).get();
    if (!row) return c.json({ error: "not found" }, 404);
    const spice = b.spice == null ? null : oneOf(b.spice, SPICES, "spice");
    const w = repo.toWorkout(row);
    if (!spiceable(w, ctx.today)) throw new BadRequest("not an easy long run ahead");
    const offer = offerFor(ctx, w, weekStartOf(w.date, ctx.settings.weekStart));
    if (!offer) throw new BadRequest("no marathon pace to spice with");
    const steps = spice === "progressive" || spice === "fastFinish" ? offer.offers[spice] : null;
    const out = db.update(t.workouts).set({ steps: steps ? JSON.stringify(steps) : null, focus: spice }).where(where).returning().get();
    return c.json(repo.toWorkout(out!));
  });
  r.delete("/workouts/:id", (c) => {
    const ctx = ctxFor(db, uid(c)), id = idParam(c.req.param("id"));
    loosen(ctx, secondsOf(ctx, id).map((x) => x.id));
    db.delete(t.workouts).where(own(t.workouts, ctx.userId, id)).run();
    return c.json({ ok: true });
  });
  /** Delete planned sessions (and optionally weekly targets) in a date range. Activities, races and blocks stay. */
  r.post("/plan/clear", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const from = date(b.from, "from"), to = date(b.to, "to");
    if (to < from) throw new BadRequest("to must be on or after from");
    let deleted = 0, targets = 0;
    db.transaction((tx) => {
      deleted = tx.delete(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), gte(t.workouts.date, from), lte(t.workouts.date, to))).run().changes;
      if (b.targets) {
        targets = tx.delete(t.weekTargets).where(and(eq(t.weekTargets.userId, ctx.userId),
          gte(t.weekTargets.weekStart, weekStartOf(from, ctx.settings.weekStart)), lte(t.weekTargets.weekStart, to))).run().changes;
      }
    });
    return c.json({ deleted, targets });
  });

  /** One session copied to a day: an ordinary one, also when it was half of a brick. */
  r.post("/workouts/:id/copy", async (c) => {
    const to = date((await body(c)).date);
    const src = db.select().from(t.workouts).where(own(t.workouts, uid(c), idParam(c.req.param("id")))).get();
    if (!src) return c.json({ error: "not found" }, 404);
    const row = db.insert(t.workouts).values({ userId: src.userId, date: to, type: src.type, distanceKm: src.distanceKm, durationMin: src.durationMin, zone2: src.zone2, sport: src.sport, effort: src.effort, course: src.course, notes: src.notes, steps: src.steps, blueprint: src.blueprint, focus: src.focus, treadmill: src.treadmill, slot: src.slot }).returning().get();
    return c.json(repo.toWorkout(row));
  });

  /** Copy `count` weeks starting at `from` so they start at `to`. Copies are plain planned workouts; a brick is one in the copy too. */
  r.post("/weeks/copy", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const from = weekStartOf(date(b.from, "from"), ctx.settings.weekStart);
    const to = weekStartOf(date(b.to, "to"), ctx.settings.weekStart);
    const count = optNum(b.count, "count", 1, 12) ?? 1;
    const shift = (Date.parse(to) - Date.parse(from)) / 864e5;
    if (!shift) throw new BadRequest("pick a different week");
    const src = repo.listWorkouts(db, ctx.userId, from, addDays(from, count * 7 - 1));
    const targets = repo.getTargets(db, ctx.userId, from, addDays(from, count * 7 - 1));
    db.transaction((tx) => {
      const copyOf = new Map<number, number>();
      for (const w of src) {
        const copy = tx.insert(t.workouts).values({
          userId: ctx.userId, date: addDays(w.date, shift), type: w.type, distanceKm: w.distanceKm, durationMin: w.durationMin, zone2: w.zone2, sport: w.sport, effort: w.effort ?? null, course: w.course ? JSON.stringify(w.course) : null, notes: w.notes,
          steps: w.steps ? JSON.stringify(w.steps) : null, blueprint: w.blueprint, focus: w.focus ?? null, treadmill: !!w.treadmill, slot: w.slot ?? null,
        }).returning({ id: t.workouts.id }).get();
        copyOf.set(w.id, copy.id);
      }
      for (const w of src) if (w.brickOf != null) tx.update(t.workouts).set({ brickOf: copyOf.get(w.brickOf)! }).where(eq(t.workouts.id, copyOf.get(w.id)!)).run();
      for (const [ws, tg] of targets) {
        tx.insert(t.weekTargets).values({ userId: ctx.userId, weekStart: addDays(ws, shift), ...tg })
          .onConflictDoUpdate({ target: [t.weekTargets.userId, t.weekTargets.weekStart], set: tg }).run();
      }
    });
    return c.json({ copied: src.length });
  });

  r.put("/targets/:weekStart", async (c) => {
    const ws = date(c.req.param("weekStart"), "weekStart");
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    if (weekStartOf(ws, ctx.settings.weekStart) !== ws) throw new BadRequest("not a week start");
    const km = optNum(b.km, "km", 0, 1000);
    const vals = { km: km == null ? null : fromUserDist(km, ctx.settings.units), minutes: b.minutes === undefined ? repo.getTargets(db, ctx.userId, ws, ws).get(ws)?.minutes ?? null : optNum(b.minutes, "minutes", 0, 10000), note: optStr(b.note, "note", 200) };
    if (vals.km == null && vals.minutes == null && !vals.note) {
      db.delete(t.weekTargets).where(and(eq(t.weekTargets.userId, ctx.userId), eq(t.weekTargets.weekStart, ws))).run();
    } else {
      db.insert(t.weekTargets).values({ userId: ctx.userId, weekStart: ws, ...vals }).onConflictDoUpdate({ target: [t.weekTargets.userId, t.weekTargets.weekStart], set: vals }).run();
    }
    return c.json({ ok: true });
  });

  /** `before` is the stored race on an edit: a body without `kind` or `legs` (an older client) keeps them. */
  const raceFields = (b: Record<string, unknown>, before?: Race) => {
    const name = optStr(b.name, "name", 80);
    if (!name) throw new BadRequest("name is required");
    const kind = oneOf(b.kind ?? before?.kind ?? "run", ["run", "tri", "swimrun"] as const, "kind");
    const course = kind === "swimrun" ? raceCourse(b.course ?? before?.course) : null;
    const sums = course && courseTotals(course);
    const legs = kind === "tri" ? raceLegs(b.legs ?? before?.legs) : null;
    const goalSum = legs && triTotal({ swim: legs.swim.goalS, bike: legs.bike.goalS, run: legs.run.goalS }, legs.t1, legs.t2);
    const resultSum = legs?.results ? triTotal(legs.results, legs.results.t1, legs.results.t2) : null;
    return {
      name,
      date: date(b.date),
      kind,
      // A swimrun's legs are stored in the same column, in their own shape.
      legs: course || legs ? JSON.stringify(course ?? legs) : null,
      distanceKm: sums ? (sums.runM + sums.swimM) / 1000 : legs ? triKm(legs) : optNum(b.distanceKm, "distance", 0.1, 1000) ?? 42.195,
      goalSeconds: optNum(goalSum ?? b.goalSeconds, "goal", 60, 7 * 86400),
      priority: oneOf(b.priority ?? "A", ["A", "B", "C"] as const, "priority"),
      // Left out of an edit that doesn't send it, so changing the goal keeps the result.
      ...(resultSum != null ? { resultSeconds: optNum(resultSum, "result", 60, 7 * 86400) }
        : "resultSeconds" in b ? { resultSeconds: optNum(b.resultSeconds, "result", 60, 7 * 86400) } : {}),
      // The same for the peak-week cap (docs/decisions/fartlek-long-run-ceiling.md), in km.
      ...(legs || course ? { peakKm: null } : "peakKm" in b ? { peakKm: optNum(b.peakKm, "peakKm", 10, 400) } : {}),
    };
  };
  /** A swimrun race: its legs, and each one's result in the order they are done. */
  const raceCourse = (raw: unknown): RaceCourse => {
    const course = readCourse(raw);
    if (!course) throw new BadRequest("a swimrun needs its legs, run or swim in metres");
    const given = (raw as { results?: unknown }).results;
    if (given == null) return course;
    const n = courseLegs(course).length;
    if (!Array.isArray(given) || given.length > n) throw new BadRequest("one result per leg");
    const results = Array.from({ length: n }, (_, i) => optNum(given[i], `leg ${i + 1} result`, 1, 7 * 86400));
    return results.some((s) => s != null) ? { ...course, results } : course;
  };
  const raceLegs = (raw: unknown): RaceLegs => {
    const obj = (v: unknown, label: string) => {
      if (!v || typeof v !== "object") throw new BadRequest(`${label} is required`);
      return v as Record<string, unknown>;
    };
    const l = obj(raw, "legs");
    const leg = (k: TriLeg) => {
      const x = obj(l[k], `legs.${k}`), m = optNum(x.m, `${k} distance`, 1, 1_000_000);
      if (m == null) throw new BadRequest(`${k} distance is required`);
      return { m: Math.round(m), goalS: optNum(x.goalS, `${k} goal`, 1, 7 * 86400) };
    };
    const res = l.results == null ? null : obj(l.results, "legs.results");
    const split = (k: TriLeg | "t1" | "t2") => optNum(res![k], `${k} result`, 1, 7 * 86400);
    const results = res && { swim: split("swim"), bike: split("bike"), run: split("run"), t1: split("t1"), t2: split("t2") };
    return {
      swim: leg("swim"), bike: leg("bike"), run: leg("run"),
      t1: optNum(l.t1, "t1", 1, 7200), t2: optNum(l.t2, "t2", 1, 7200),
      ...(results && Object.values(results).some((v) => v != null) ? { results } : {}),
    };
  };
  r.get("/races", (c) => c.json(repo.listRaces(db, uid(c))));
  r.post("/races", async (c) => {
    const row = db.insert(t.races).values({ userId: uid(c), ...raceFields(await body(c)) }).returning({ id: t.races.id }).get();
    afterResult(ctxFor(db, uid(c)), row.id);
    return c.json(repo.listRaces(db, uid(c)));
  });
  /** A race's plan rows go when the race goes, or when its date, distance or priority changes (a new goal keeps them). */
  const dropPlan = (userId: number, raceId: number) =>
    db.delete(t.racePlanWeeks).where(and(eq(t.racePlanWeeks.userId, userId), eq(t.racePlanWeeks.raceId, raceId))).run();
  r.put("/races/:id", async (c) => {
    const id = idParam(c.req.param("id"));
    const before = repo.listRaces(db, uid(c)).find((x) => x.id === id);
    const fields = raceFields(await body(c), before);
    db.update(t.races).set(fields).where(own(t.races, uid(c), id)).run();
    // A race turned into a triathlon or a swimrun leaves what only a run race has: its run, locked paces and the logged prediction.
    if (before && fields.kind !== "run" && (before.kind ?? "run") === "run") {
      db.update(t.races).set({ activityId: null, mpSec: null, hmpSec: null, paceSource: null, paceLockedOn: null }).where(own(t.races, uid(c), id)).run();
      db.delete(t.raceChecks).where(and(eq(t.raceChecks.userId, uid(c)), eq(t.raceChecks.raceId, id))).run();
    }
    if (before && (before.date !== fields.date || before.distanceKm !== fields.distanceKm || before.priority !== fields.priority || (before.kind ?? "run") !== fields.kind)) dropPlan(uid(c), id);
    // A new cap re-projects the stored skeleton after the blocks, so no week keeps a target over it.
    else if (before && "peakKm" in fields && before.peakKm !== fields.peakKm) refreshSkeleton(ctxFor(db, uid(c)), id);
    afterResult(ctxFor(db, uid(c)), id);
    return c.json(repo.listRaces(db, uid(c)));
  });
  /**
   * The runner's answer to a pace question of the race phase: train for the "prediction" or the "goal", or "keep" the
   * paces already locked (a B race was run). Returns the phase's view after the answer.
   */
  r.post("/races/:id/race-pace", async (c) => {
    const ctx = ctxFor(db, uid(c));
    const race = repo.listRaces(db, ctx.userId).find((x) => x.id === idParam(c.req.param("id")));
    if (!race) return c.json({ error: "not found" }, 404);
    const choice = oneOf((await body(c)).choice, ["prediction", "goal", "keep"] as const, "choice");
    // Judged from the race's own phase, not today: the question comes up as soon as a plan reaches the phase's weeks,
    // which a block planned ahead does months before them (and its write waits on the answer).
    const today = weekStartOf(ctx.today, ctx.settings.weekStart);
    const first = weekStartOf(addDays(race.date, -7 * (RACE_PHASE.weeks - 1)), ctx.settings.weekStart);
    const ph = race.date >= ctx.today ? phaseRace(ctx, first > today ? first : today) : null;
    if (!ph || ph.race.id !== race.id) throw new BadRequest("the race has no race-specific phase");
    if (choice === "goal" && !race.goalSeconds) throw new BadRequest("the race has no goal time");
    if (choice === "keep" && race.paceLockedOn == null) throw new BadRequest("no paces are locked");
    lockRacePace(ctx, race, choice === "keep" ? "keep" : choice);
    return c.json(racePaceView(ctx, { ...ph, race: repo.listRaces(db, ctx.userId).find((x) => x.id === race.id)! }));
  });
  r.delete("/races/:id", (c) => {
    const id = idParam(c.req.param("id"));
    db.delete(t.races).where(own(t.races, uid(c), id)).run();
    db.delete(t.raceChecks).where(and(eq(t.raceChecks.userId, uid(c)), eq(t.raceChecks.raceId, id))).run();
    dropPlan(uid(c), id);
    return c.json(repo.listRaces(db, uid(c)));
  });
  /** Past races' answer key: what Fartlek said the day before against the result, and runs to suggest as results. */
  r.get("/races/results", (c) => {
    const ctx = ctxFor(db, uid(c));
    return c.json({ checks: raceChecks(ctx), suggestions: resultSuggestions(ctx) });
  });

  return r;
}
