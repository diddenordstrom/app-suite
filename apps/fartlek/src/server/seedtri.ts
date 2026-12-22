import { and, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import type { DemoAthlete } from "./config";
import { addDays, weekStartOf, type ISODate } from "../shared/dates";
import { extractHrEfforts } from "../shared/hrcurve";
import { extractPowerEfforts, powerStats } from "../shared/power";
import { parseSteps, plannedFromSteps } from "../shared/steps";
import { disciplineOf } from "../shared/sports";
import { zonesFromLthr } from "../shared/zones";
import { createTriDemoProvider, isLighterWeek, TRI_BUILD_FROM, TRI_LAST_WEEK, TRI_WEEKS_BACK, triWeek } from "./providers/demotri";
import { DETAIL_VERSION, syncProvider, type SyncResult } from "./sync";
import type { RaceLegs, ThresholdTest } from "../shared/types";

const RUN_THRESHOLD = { pace: 287, hr: 169 };
const RUN_STEPS = parseSteps("2 km easy, 3x8 min @threshold / 2 min jog, 2.4 km easy", "metric").steps!;
const LEGS: RaceLegs = { swim: { m: 1500, goalS: 1770 }, bike: { m: 40_000, goalS: 4320 }, run: { m: 10_000, goalS: 3000 }, t1: 150, t2: 90, results: null };

/**
 * The demo triathlete's account (DEMO_ATHLETE, development only): settings, thresholds, history and the plan it was done against.
 * Fills an empty account; one that has a plan already only gets what the sync finds new.
 */
export async function loadTriDemo(db: Db, userId: number, today: ISODate, athlete: DemoAthlete): Promise<SyncResult> {
  const thisWeek = weekStartOf(today, "monday"), week = (w: number, day = 0) => addDays(thisWeek, w * 7 + day);
  const empty = !db.select({ id: t.workouts.id }).from(t.workouts).where(eq(t.workouts.userId, userId)).limit(1).get();
  if (empty) {
    // Before the sync: which sports are on says what it fetches the detail of.
    repo.saveSettings(db, userId, {
      ...repo.getSettings(db, userId), sports: ["bike", "swim"], runDays: [0, 3, 4, 6], longRunDay: 0, gymDays: [1], gymMin: 45, maxHr: 188, zones: zonesFromLthr(RUN_THRESHOLD.hr),
      crossDays: [{ day: 1, min: 45, sport: "swim" }, { day: 2, min: 75, sport: "bike" }, { day: 3, min: 55, sport: "swim" }, { day: 4, min: 60, sport: "bike" }, { day: 5, min: 35, sport: "swim" }, { day: 6, min: 180, sport: "bike" }],
    });
  }
  const provider = createTriDemoProvider(userId, today);
  const result = await syncProvider(db, userId, provider, { today, maxDetails: 500 });

  // Rides and swims whose detail the sync didn't fetch, and what is worked out from a ride's stream.
  const rows = db.select({ id: t.activities.id, typeKey: t.activities.typeKey, date: t.activities.date, status: t.activities.detailStatus }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, false))).all();
  for (const a of rows) {
    const sport = disciplineOf(a.typeKey);
    if (!sport) continue;
    if (a.status !== "done") repo.saveDetail(db, userId, a.id, await provider.detail(a.id), DETAIL_VERSION);
    if (sport !== "bike") continue;
    const stream = repo.getStream(db, userId, a.id), ps = powerStats(stream);
    db.transaction((tx) => {
      const of = { userId, activityId: a.id, date: a.date, sport };
      for (const e of extractPowerEfforts(stream)) tx.insert(t.powerEfforts).values({ ...of, ...e }).onConflictDoNothing().run();
      for (const e of extractHrEfforts(stream)) tx.insert(t.hrEfforts).values({ ...of, ...e }).onConflictDoNothing().run();
      tx.update(t.activities).set({ avgPower: ps?.avg ?? null, normPower: ps?.np ?? null }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
    });
  }
  const flagged = db.select({ id: t.activities.id }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true), eq(t.activities.name, "Tröskel 3 × 8 min"))).all().map((r) => r.id);
  if (flagged.length) db.update(t.activities).set({ thresholdFlag: true }).where(and(eq(t.activities.userId, userId), inArray(t.activities.id, flagged), ne(t.activities.thresholdFlag, true))).run();
  if (!empty) return result;

  db.transaction((tx) => {
    // The base block and the build block; before that there is history without a plan, and after it nothing is planned yet.
    for (let w = TRI_BUILD_FROM - 6; w <= TRI_LAST_WEEK; w++) {
      let ride: number | null = null; // the day's ride, for a brick right after it
      for (const s of triWeek(w)) {
        const row = { userId, date: week(w, s.day), slot: s.slot ?? null, notes: s.notes ?? null };
        if (s.sport === "gym") { tx.insert(t.workouts).values({ ...row, type: "strength", durationMin: s.min }).run(); continue; }
        if (s.sport === "run") {
          // The threshold run's km stay as planned, near what its steps come to.
          const steps = s.effort === "threshold" ? { steps: JSON.stringify(RUN_STEPS), durationMin: plannedFromSteps(RUN_STEPS, { thresholdPace: RUN_THRESHOLD.pace, thresholdHr: RUN_THRESHOLD.hr, zones: null, easyPace: 345 }).durationMin } : {};
          tx.insert(t.workouts).values({ ...row, type: s.effort, distanceKm: s.km, zone2: s.effort === "long", ...steps, brickOf: s.brick ? ride : null }).run();
          continue;
        }
        const id = tx.insert(t.workouts).values({ ...row, type: "cross", sport: s.sport, effort: s.effort, durationMin: s.min, distanceKm: s.m ? s.m / 1000 : null }).returning({ id: t.workouts.id }).get().id;
        if (s.sport === "bike") ride = id;
      }
      if (isLighterWeek(w)) tx.insert(t.weekTargets).values({ userId, weekStart: week(w), note: "backoff" }).onConflictDoNothing().run();
    }
    const block = (kind: string, name: string | null, from: number, weeks: number, goal: { goalMin?: number; goalSports?: string } = {}) => tx.insert(t.blocks).values({ userId, kind, name, startWeek: week(from), weeks, ...goal }).run();
    block("base", "Bas", TRI_BUILD_FROM - 6, 6, { goalMin: 48 * 60 });
    block("build", "Bygg, cykelfokus", TRI_BUILD_FROM, 8, { goalSports: JSON.stringify({ swim: 20 * 60, bike: 42 * 60, run: 28 * 60 }) });
    block("specific", null, TRI_BUILD_FROM + 8, 3);
    block("recovery", null, TRI_BUILD_FROM + 11, 1);
    const goalSeconds = LEGS.swim.goalS! + LEGS.bike.goalS! + LEGS.run.goalS! + LEGS.t1! + LEGS.t2!;
    tx.insert(t.races).values({ userId, name: "Olympisk triatlon", date: week(TRI_BUILD_FROM + 10, 6), distanceKm: 51.5, goalSeconds, priority: "A", kind: "tri", legs: JSON.stringify(LEGS) }).run();

    const test = (x: ThresholdTest) => JSON.stringify(x), first = week(-TRI_WEEKS_BACK);
    tx.insert(t.thresholds).values([
      { userId, sport: "run", effectiveDate: first, paceSecPerKm: 292, hr: 168 },
      { userId, sport: "run", effectiveDate: week(TRI_BUILD_FROM), paceSecPerKm: RUN_THRESHOLD.pace, hr: RUN_THRESHOLD.hr },
      { userId, sport: "bike", effectiveDate: first, ftp: 238, hr: 162 },
      { userId, sport: "bike", effectiveDate: week(TRI_BUILD_FROM + 1), ftp: 245, hr: 162, test: test({ kind: "ftp20", watts: 258 }) },
      ...(athlete === "tri-css" ? [{ userId, sport: "swim", effectiveDate: week(TRI_BUILD_FROM), css: 114, test: test({ kind: "css", t400: 432, t200: 204 }) }] : []),
    ]).run();
    for (const [w, kg] of [[-13, 74.1], [-7, 73.4], [-1, 72.9]]) tx.insert(t.bodyWeights).values({ userId, date: week(w), kg }).onConflictDoNothing().run();
    tx.insert(t.checkins).values({ userId, date: today, soreness: 2, note: null }).onConflictDoNothing().run();
  });
  return result;
}
