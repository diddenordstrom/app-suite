import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { gymSessionForActivity } from "../gym";
import type { Config } from "../config";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { zoneTimesFor } from "../bands";
import { ctxFor, runMetrics, sessionForActivity, stepMatchWithStream, weekSummaries, type Ctx } from "../analysis";
import { addDays } from "../../shared/dates";
import { runKcal, weightOn } from "../../shared/kcal";
import { DETAIL_VERSION, garminProviderFor } from "../sync";
import { importFit, MAX_FIT_BYTES } from "../fitimport";
import { fitHintOf } from "../fithint";
import { importAppleDays, importAppleWorkouts, MAX_APPLE_BATCH, MAX_APPLE_DAYS } from "../appleimport";
import { ensureWeather, getWeather } from "../weather";
import { effortsOfRun, ensureBikeEfforts, listDistanceEfforts, listRunSummaries } from "../efforts";
import { activityReserve } from "../performance";
import { longestOf, pbsOf } from "../../shared/runchanges";
import * as gear from "../gear";
import { afterResult, raceCandidate } from "../races";
import { brickLink, sportDetail, sportOn, swimrunDetail, swimrunPicked } from "../sportactivity";
import { thresholdOn, intervalLaps, judgedPace, lapPace, rangeCheck, withGap } from "../../shared/threshold";
import { hrHistogram } from "../../shared/zones";
import { suggestThreshold } from "../../shared/matching";
import { PAIN_AREAS, type Activity, type BodyWeight, type Stream, type Workout } from "../../shared/types";
import { carbsPerHour, durability, EMPTY_LOG, giScore, srpeLoad, type ActivityLog } from "../../shared/activitylog";
import { MANUAL_SPORTS, MANUAL_TYPE_KEYS } from "../../shared/manual";
import { BadRequest, body, date, idParam, num, oneOf, optNum, optStr, router } from "./util";
import { FEELS, type Feel } from "../../shared/today";

/** Average cadence while moving (cadence above 100 spm, so standing still and walking breaks don't pull it down). */
export function avgCadence(stream: Stream | null): number | null {
  const xs = (stream?.cad ?? []).filter((c): c is number => c != null && c > 100);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/** Estimated kcal of a run from the weight on its day (shared/kcal.ts); null for other sports or without a weigh-in. */
function kcalOf(weights: BodyWeight[], a: Activity): number | null {
  const kg = a.isRun ? weightOn(weights, a.date) : null;
  return kg != null && a.distanceM > 0 ? runKcal(a.distanceM, kg) : null;
}

/** The workout this run, or a ride, swim or swimrun of a sport that is on, counts for and, when it has steps, how each step went. */
function plannedFor(ctx: Ctx, a: Activity) {
  const s = a.isRun || sportOn(ctx, a) || swimrunPicked(ctx, a) ? sessionForActivity(ctx, a) : null;
  if (!s) return null;
  if (!s.workout.steps) return { workout: s.workout, match: null, suggestion: null };
  return { workout: s.workout, ...stepMatchWithStream(ctx, a, s.workout.steps, s.workout.date) };
}

export function activityRoutes(db: Db, config: Config) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/activities", (c) => {
    const ctx = ctxFor(db, uid(c));
    const limit = Math.min(Number(c.req.query("limit")) || 30, 200);
    const offset = Math.max(Number(c.req.query("offset")) || 0, 0);
    const all = repo.listActivities(db, ctx.userId, { limit: limit + offset + 1 });
    const page = all.slice(offset, offset + limit);
    const pain = repo.listPain(db, ctx.userId, page.at(-1)?.date);
    // The planned session each activity filled, for its icon (docs/decisions/fartlek-cross-sports.md).
    const planned = new Map<string, Pick<Workout, "type" | "sport">>();
    if (page.length) {
      for (const w of weekSummaries(ctx, page.at(-1)!.date, page[0].date)) {
        for (const s of w.sessions) if (s.activity) planned.set(s.activity.id, { type: s.workout.type, sport: s.workout.sport });
      }
    }
    const weights = repo.listWeights(db, ctx.userId);
    // Rides and swims of a sport that is on say when their file is still to come.
    const own = page.filter((a) => !a.hasDetail && (sportOn(ctx, a) || swimrunPicked(ctx, a))).map((a) => a.id);
    const detail = new Map<string, "pending" | "failed">();
    if (own.length) {
      for (const x of db.select({ id: t.activities.id, s: t.activities.detailStatus }).from(t.activities).where(and(eq(t.activities.userId, ctx.userId), inArray(t.activities.id, own))).all()) {
        if (x.s === "none" || x.s === "failed") detail.set(x.id, x.s === "none" ? "pending" : "failed");
      }
    }
    return c.json({
      items: page.map((a) => {
        const m = runMetrics(ctx, a);
        return {
          ...a, kcal: kcalOf(weights, a), easyScore: m.easyScore, load: m.load, suggestedThreshold: suggestThreshold(a, m.easyScore), pain: pain.filter((p) => p.activityId === a.id),
          planned: planned.get(a.id) ?? null, ...(detail.has(a.id) ? { detail: detail.get(a.id) } : {}),
        };
      }),
      more: all.length > offset + limit,
    });
  });

  /**
   * One FIT file (raw, or the ZIP Garmin Connect exports) as the request body; `?file=` is its name and
   * `?name=` the activity's name. Off in the demo, like every other way data comes in from outside.
   */
  r.post("/activities/upload", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    if (Number(c.req.header("content-length") ?? 0) > MAX_FIT_BYTES) throw new BadRequest("The file is too large");
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (!bytes.length) throw new BadRequest("No file");
    if (bytes.length > MAX_FIT_BYTES) throw new BadRequest("The file is too large");
    try {
      const res = importFit(db, uid(c), bytes, { fileName: c.req.query("file") ?? "", name: c.req.query("name") });
      void ensureWeather(db, config, uid(c)).catch(() => {});
      return c.json(res);
    } catch (e) {
      throw new BadRequest(`Not a readable FIT file: ${(e as Error).message}`);
    }
  });

  /**
   * Apple Health workouts, read from the export on the device (shared/applehealth.ts): `{ workouts: [...] }`, at most
   * MAX_APPLE_BATCH a request. Each becomes a FIT file and goes through the FIT upload (docs/decisions/fartlek-apple-health.md).
   */
  r.post("/activities/apple", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    if (Number(c.req.header("content-length") ?? 0) > MAX_FIT_BYTES) throw new BadRequest("Too much at once");
    const b = await body(c);
    if (!Array.isArray(b.workouts) || b.workouts.length > MAX_APPLE_BATCH) throw new BadRequest(`workouts must be a list of at most ${MAX_APPLE_BATCH}`);
    const results = importAppleWorkouts(db, uid(c), b.workouts);
    if (results.some((x) => x.ok && x.status !== "exists")) void ensureWeather(db, config, uid(c)).catch(() => {});
    return c.json({ results });
  });

  /** Resting heart rate and time asleep per day from Apple Health's export: `{ days: [...] }`, at most MAX_APPLE_DAYS. */
  r.post("/wellness/apple", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const b = await body(c);
    if (!Array.isArray(b.days) || b.days.length > MAX_APPLE_DAYS) throw new BadRequest(`days must be a list of at most ${MAX_APPLE_DAYS}`);
    return c.json({ days: importAppleDays(db, uid(c), b.days) });
  });

  /**
   * A run or other session logged by hand, without a watch (docs/decisions/fartlek-light-mode.md). From a planned
   * session it is linked to it, so it is ticked off. A synced or uploaded one on the same day and sport takes it over.
   */
  r.post("/activities/manual", async (c) => {
    const userId = uid(c);
    const b = await body(c);
    const day = date(b.date);
    const sport = oneOf(b.sport, MANUAL_SPORTS, "sport");
    const time = b.time == null || b.time === "" ? "12:00" : String(b.time);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new BadRequest("time must be HH:MM");
    const durationMin = num(b.durationMin, "durationMin", 1, 24 * 60);
    const distanceKm = optNum(b.distanceKm, "distanceKm", 0, 500);
    const avgHr = optNum(b.avgHr, "avgHr", 30, 250);
    const rpe = optNum(b.rpe, "rpe", 0, 10);
    const note = optStr(b.note, "note", 1000);
    const workoutId = b.workoutId == null ? null : idParam(String(b.workoutId));
    const workout = workoutId == null ? null
      : db.select().from(t.workouts).where(and(eq(t.workouts.userId, userId), eq(t.workouts.id, workoutId))).get();
    if (workoutId != null && !workout) return c.json({ error: "workout not found" }, 404);

    const typeKey = MANUAL_TYPE_KEYS[sport];
    const id = `${repo.MANUAL_PREFIX}${randomUUID()}`;
    db.transaction((tx) => {
      tx.insert(t.activities).values({
        userId, id, name: (optStr(b.name, "name", 200) ?? sport).slice(0, 200), typeKey, startTimeLocal: `${day} ${time}:00`, date: day,
        distanceM: distanceKm == null ? 0 : Math.round(distanceKm * 1000), durationS: Math.round(durationMin * 60),
        avgHr: avgHr == null ? null : Math.round(avgHr), isRun: sport === "run", detailStatus: "na",
      }).run();
      if (workout) tx.update(t.workouts).set({ manualActivityId: id, manualUnlinked: false }).where(eq(t.workouts.id, workout.id)).run();
    });
    gear.applyDefaultGear(db, userId, id);
    if (rpe != null || note) repo.saveLog(db, userId, id, { ...EMPTY_LOG, rpe: rpe == null ? null : Math.round(rpe), note });
    return c.json({ id });
  });

  /** Only activities logged by hand can be deleted; synced ones come back with the next sync. */
  r.delete("/activities/:id", (c) => {
    const userId = uid(c);
    const id = c.req.param("id");
    if (!repo.isManualId(id)) return c.json({ error: "only activities logged by hand can be deleted" }, 400);
    if (!repo.getActivity(db, userId, id)) return c.json({ error: "not found" }, 404);
    repo.deleteManual(db, userId, id);
    return c.json({ ok: true });
  });

  // Before /activities/:id, which would take "latest-structured" for an id.
  /** The latest run that counts for a workout with steps (last eight weeks), for the "Show me" tour. */
  r.get("/activities/latest-structured", (c) => {
    const ctx = ctxFor(db, uid(c));
    const s = weekSummaries(ctx, addDays(ctx.today, -56), ctx.today).flatMap((w) => w.sessions)
      .filter((x) => x.workout.steps && x.activity).sort((a, b) => (a.activity!.date < b.activity!.date ? 1 : -1))[0];
    return c.json({ id: s?.activity?.id ?? null });
  });

  r.get("/activities/:id", (c) => {
    const ctx = ctxFor(db, uid(c));
    let a = repo.getActivity(db, ctx.userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    const sport = sportOn(ctx, a);
    // A ride's average and normalized power are worked out from its file the first time they are asked for.
    if (sport === "bike") { ensureBikeEfforts(db, ctx.userId, 800, a.id); a = repo.getActivity(db, ctx.userId, a.id)!; }
    const brick = brickLink(ctx, a);
    const m = runMetrics(ctx, a);
    const stream = a.hasDetail ? repo.getStream(db, ctx.userId, a.id) : null;
    // Threshold laps are judged on grade-adjusted pace when the stream has altitude, else on raw pace.
    const laps = withGap(repo.getLaps(db, ctx.userId, a.id), stream);
    const est = thresholdOn(ctx.thresholds, a.date);
    const ivIdx = new Set(intervalLaps(laps, est?.paceSecPerKm).map((l) => l.index));
    const log = repo.getLog(db, ctx.userId, a.id);
    const weights = repo.listWeights(db, ctx.userId);
    const reserve = activityReserve(ctx, a, stream);
    /** Watts jump from second to second, so a point is the mean of what it stands for. */
    const wattsAt = (i: number) => { const xs = (stream?.power ?? []).slice(i, i + step).filter((w): w is number => w != null); return xs.length ? Math.round(xs.reduce((x, y) => x + y, 0) / xs.length) : null; };
    const step = stream ? Math.max(1, Math.ceil(stream.t.length / 400)) : 1;
    const row = db.select({ s: t.activities.detailStatus, e: t.activities.detailError }).from(t.activities).where(and(eq(t.activities.userId, ctx.userId), eq(t.activities.id, a.id))).get();
    return c.json({
      activity: a,
      kcal: kcalOf(weights, a),
      kcalKg: a.isRun ? weightOn(weights, a.date) : null,
      metrics: m,
      /** Seconds in the pace zones and, with power, the power zones (shared/pacezones.ts, shared/power.ts); the run's own date decides the bounds. */
      zoneTimes: a.isRun && a.hasDetail ? zoneTimesFor(db, ctx.userId, a.id) : null,
      gymSession: gymSessionForActivity(db, ctx.userId, a),
      detailStatus: row?.s, detailError: row?.e,
      laps: laps.map((l) => {
        const isInterval = a.thresholdFlag && ivIdx.has(l.index);
        const gapPace = l.gapM != null && l.gapM > 0 ? judgedPace(l) : null;
        return { ...l, pace: l.distanceM > 0 ? lapPace(l) : null, gapPace, isInterval, range: isInterval && est?.paceSecPerKm ? rangeCheck(judgedPace(l), est.paceSecPerKm) : null };
      }),
      estimate: est,
      histogram: stream ? hrHistogram(stream) : [],
      series: stream ? stream.t.filter((_, i) => i % step === 0).map((tt, j) => {
        const i = j * step;
        return { t: tt, hr: stream.hr[i], pace: stream.speed[i] && stream.speed[i]! > 0.5 ? 1000 / stream.speed[i]! : null, alt: stream.alt[i], cad: stream.cad?.[i] ?? null, res: reserve?.pct[i] ?? null, ...(sport === "bike" && stream.power ? { w: wattsAt(i) } : {}) };
      }) : [],
      /** The reserve above critical speed or power (shared/reserve.ts): what it is measured against and its lowest point; `series[].res` is the curve. */
      reserve: reserve && { kind: reserve.kind, critical: reserve.critical, full: reserve.full, low: reserve.low, overdrawn: reserve.overdrawn },
      avgCadence: avgCadence(stream),
      pain: repo.listPain(db, ctx.userId).filter((p) => p.activityId === a.id),
      suggestedThreshold: suggestThreshold(a, m.easyScore),
      log,
      logMetrics: { srpe: srpeLoad(log.rpe, a.durationS), gPerH: carbsPerHour(log.carbsG, a.durationS), gi: giScore(log) },
      durability: a.isRun ? durability(stream) : null,
      weather: getWeather(db, ctx.userId, a.id),
      efforts: effortsOfRun(db, ctx.userId, a.id),
      changes: a.isRun ? { pbs: pbsOf(a.id, a.date, listDistanceEfforts(db, ctx.userId)), longest: longestOf(a, listRunSummaries(db, ctx.userId)) } : null,
      gear: gear.gearOfActivity(db, ctx.userId, a),
      planned: plannedFor(ctx, a),
      ...raceCandidate(ctx, a.id),
      ...(sport ? { sport: sportDetail(ctx, a, sport, stream, laps) } : {}),
      ...(swimrunPicked(ctx, a) ? { swimrun: swimrunDetail(ctx, a) } : {}),
      ...(brick ? { brick } : {}),
    });
  });

  /** Change what a session was done with: `add` a thing, `remove` one, or both to swap. */
  r.put("/activities/:id/gear", async (c) => {
    const ctx = ctxFor(db, uid(c));
    const a = repo.getActivity(db, ctx.userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    const b = await body(c);
    const change = { add: optStr(b.add, "add", 80), remove: optStr(b.remove, "remove", 80) };
    if (!gear.setActivityGear(db, ctx.userId, a, change)) throw new BadRequest("unknown equipment");
    return c.json({ ok: true });
  });

  /** "Yes, it was a race": the result goes on the race planned that day, or on a new past race. */
  r.post("/activities/:id/race", async (c) => {
    const ctx = ctxFor(db, uid(c));
    const a = repo.getActivity(db, ctx.userId, c.req.param("id"));
    if (!a || !a.isRun) return c.json({ error: "not found" }, 404);
    const b = await body(c);
    const name = optStr(b.name, "name", 80) || a.name;
    const distanceKm = optNum(b.distanceKm, "distance", 0.1, 1000) ?? Math.round(a.distanceM / 100) / 10;
    const resultSeconds = optNum(b.resultSeconds, "result", 60, 7 * 86400) ?? Math.round(a.durationS);
    const planned = repo.listRunRaces(db, ctx.userId).find((x) => x.date === a.date && (x.resultSeconds == null || x.activityId === a.id));
    let id: number;
    if (planned) {
      db.update(t.races).set({ name, distanceKm, resultSeconds, activityId: a.id }).where(and(eq(t.races.userId, ctx.userId), eq(t.races.id, planned.id))).run();
      id = planned.id;
    } else {
      id = db.insert(t.races).values({ userId: ctx.userId, name, date: a.date, distanceKm, resultSeconds, activityId: a.id, priority: "B" }).returning({ id: t.races.id }).get().id;
    }
    afterResult(ctx, id);
    return c.json(raceCandidate(ctx, a.id));
  });

  /** "No, an ordinary run": not asked again. */
  r.post("/activities/:id/not-race", (c) => {
    db.update(t.activities).set({ notRace: true }).where(and(eq(t.activities.userId, uid(c)), eq(t.activities.id, c.req.param("id")))).run();
    return c.json({ ok: true });
  });

  /**
   * Split a lap where a lap press was forgotten (`atS`, seconds from the start), or take the stream's
   * step changes as a whole (`all`); only step judging changes.
   */
  r.post("/activities/:id/splits", async (c) => {
    const ctx = ctxFor(db, uid(c));
    const a = repo.getActivity(db, ctx.userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    const b = await body(c);
    if (Array.isArray(b.all)) {
      // The stream's step changes taken as a whole: they replace any earlier splits.
      if (!b.all.length || b.all.length > 100) return c.json({ error: "all: 1–100 split times" }, 400);
      const all = b.all.map((x: unknown, i: number) => Math.round(num(x, `all[${i}]`, 1, a.durationS * 3)));
      repo.replaceSplits(db, ctx.userId, a.id, all);
    } else {
      repo.addSplit(db, ctx.userId, a.id, Math.round(num(b.atS, "atS", 1, a.durationS * 3)));
    }
    return c.json({ planned: plannedFor(ctx, a) });
  });
  r.delete("/activities/:id/splits", (c) => {
    const ctx = ctxFor(db, uid(c));
    const a = repo.getActivity(db, ctx.userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    repo.clearSplits(db, ctx.userId, a.id);
    return c.json({ planned: plannedFor(ctx, a) });
  });

  /** Threshold flag (old 3.10). Laps are needed, so a missing detail is fetched first; a failed fetch leaves the run unflagged. */
  r.post("/activities/:id/flag", async (c) => {
    const userId = uid(c);
    const flag = !!(await body(c)).flag;
    const a = repo.getActivity(db, userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    if (flag && !a.hasDetail && a.isRun) {
      const provider = a.id.startsWith("garmin:") ? garminProviderFor(db, config, userId) : null;
      if (provider) {
        try {
          const d = await provider.detail(a.id, fitHintOf(db, userId, a.id));
          repo.saveDetail(db, userId, a.id, d, DETAIL_VERSION);
        } catch (e) {
          return c.json({ error: `Could not download laps: ${(e as Error).message}` }, 424);
        }
      }
    }
    db.update(t.activities).set({ thresholdFlag: flag }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
    return c.json({ ok: true });
  });

  r.post("/activities/:id/detail", async (c) => {
    const userId = uid(c);
    const a = repo.getActivity(db, userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    const provider = garminProviderFor(db, config, userId);
    if (!provider || !a.id.startsWith("garmin:")) return c.json({ error: "No Garmin connection for this activity" }, 400);
    try {
      const d = await provider.detail(a.id, fitHintOf(db, userId, a.id));
      repo.saveDetail(db, userId, a.id, d, DETAIL_VERSION);
      ensureBikeEfforts(db, userId, 1000);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: (e as Error).message }, 424);
    }
  });

  /** What the runner writes per activity: note, sRPE, carbs and stomach. Replaces the whole log; an empty one deletes it. */
  r.put("/activities/:id/log", async (c) => {
    const userId = uid(c);
    const a = repo.getActivity(db, userId, c.req.param("id"));
    if (!a) return c.json({ error: "not found" }, 404);
    const b = await body(c);
    const scale = (v: unknown, n: string) => { const x = optNum(v, n, 0, 10); return x == null ? null : Math.round(x); };
    const carbs = optNum(b.carbsG, "carbsG", 0, 1500);
    const log: ActivityLog = {
      note: optStr(b.note, "note", 1000),
      rpe: scale(b.rpe, "rpe"),
      carbsG: carbs == null ? null : Math.round(carbs),
      nausea: scale(b.nausea, "nausea"),
      bloating: scale(b.bloating, "bloating"),
      cramps: scale(b.cramps, "cramps"),
      feel: scale(b.feel, "feel"),
    };
    repo.saveLog(db, userId, a.id, log);
    return c.json({ ok: true });
  });

  r.post("/pain", async (c) => {
    const b = await body(c);
    const userId = uid(c);
    const activityId = optStr(b.activityId, "activity", 100);
    if (activityId && !repo.getActivity(db, userId, activityId)) return c.json({ error: "activity not found" }, 400);
    db.insert(t.painEntries).values({
      userId, date: date(b.date), activityId, area: oneOf(b.area, PAIN_AREAS, "area"),
      level: Math.round(num(b.level, "level", 0, 10)), note: optStr(b.note, "note", 300),
    }).run();
    return c.json({ ok: true });
  });
  r.delete("/pain/:id", (c) => {
    db.delete(t.painEntries).where(and(eq(t.painEntries.userId, uid(c)), eq(t.painEntries.id, idParam(c.req.param("id"))))).run();
    return c.json({ ok: true });
  });

  r.put("/checkins/:date", async (c) => {
    const d = date(c.req.param("date"));
    const b = await body(c);
    const scale = (v: unknown, n: string) => { const x = optNum(v, n, 1, 5); return x == null ? null : Math.round(x); };
    const vals = { soreness: scale(b.soreness, "soreness"), note: optStr(b.note, "note", 300) };
    // Pain from the check-in: absent leaves the log alone, null clears the day's pain not tied to a run, an object replaces that area's.
    let pain: { area: (typeof PAIN_AREAS)[number]; level: number } | null | undefined;
    if (b.pain === null) pain = null;
    else if (b.pain !== undefined) {
      if (typeof b.pain !== "object" || Array.isArray(b.pain)) throw new BadRequest("pain");
      const p = b.pain as Record<string, unknown>;
      const level = num(p.level, "level", 1, 10);
      if (!Number.isInteger(level)) throw new BadRequest("level");
      pain = { area: oneOf(p.area, PAIN_AREAS, "area"), level };
    }
    const userId = uid(c);
    db.transaction((tx) => {
      tx.insert(t.checkins).values({ userId, date: d, ...vals }).onConflictDoUpdate({ target: [t.checkins.userId, t.checkins.date], set: vals }).run();
      if (pain !== undefined) {
        // A new answer replaces the day's entry for that area only (other areas may be logged elsewhere); "Nej" clears the day, so the last answer counts.
        const day = and(eq(t.painEntries.userId, userId), eq(t.painEntries.date, d), isNull(t.painEntries.activityId));
        tx.delete(t.painEntries).where(pain ? and(day, eq(t.painEntries.area, pain.area)) : day).run();
        if (pain) tx.insert(t.painEntries).values({ userId, date: d, activityId: null, area: pain.area, level: pain.level, note: null }).run();
      }
    });
    return c.json({ ok: true });
  });
  /** Only the feel answer, so the rest of the day's check-in stays as it is. */
  r.put("/checkins/:date/feel", async (c) => {
    const d = date(c.req.param("date"));
    const b = await body(c);
    if (b.feel !== null && !FEELS.includes(b.feel as Feel)) return c.json({ error: "feel" }, 400);
    const feel = (b.feel as Feel | null) ?? null;
    db.insert(t.checkins).values({ userId: uid(c), date: d, feel }).onConflictDoUpdate({ target: [t.checkins.userId, t.checkins.date], set: { feel } }).run();
    return c.json({ ok: true });
  });

  return r;
}
