import { and, asc, desc, eq, lt, ne } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { parseFit } from "./providers/fit";
import { fitHintOf } from "./fithint";
import { extractDistanceEfforts, extractEfforts, type DatedDistanceEffort, type DatedEffort, type DistanceEffort, type RunEfforts, type RunSummary } from "../shared/bestefforts";
import { longRunDecoupling } from "../shared/racemodels";
import { gapRatio } from "../shared/gap";
import { extractPowerEfforts, MAX_BIKE_POWER, powerStats, type DatedPowerEffort, type PowerEffort, type PowerStats } from "../shared/power";
import { extractHrEfforts, type DatedHrEffort, type HrEffort } from "../shared/hrcurve";
import { disciplineOf } from "../shared/sports";
import type { Discipline, Stream } from "../shared/types";

/**
 * Bump when extraction changes; runs stored with an older version are extracted again from what is
 * already kept (FIT file or stream), never from Garmin.
 * 1: moving-time windows, GAP from the kept FIT file at 1 s, raw speed from the stored stream otherwise.
 * 2: also the long run's heart-rate-to-speed decoupling.
 * 3: also the run's grade-adjusted ratio (`gapRatio`), which rTSS is judged on; bumping it recomputes every run's load.
 * 4: also the fastest time per distance, real and grade-adjusted (`distance_efforts`).
 * 5: also the run's running power, read from the kept FIT file: best power per duration (`power_efforts`), average and normalized power.
 * 6: also the highest average heart rate per duration (`hr_efforts`).
 */
export const EFFORTS_VERSION = 6;

/**
 * The same for rides, in the same column. Negative, so the two never meet: an activity whose type changes at the source from
 * ride to run, or back, is always extracted again as what it is now.
 * -1: best watts and heart rate per duration, average and normalized power.
 */
export const BIKE_EFFORTS_VERSION = -1;

/** The run's best stream: the kept FIT file at 1 s with grade-adjusted speed, else the stored ~5 s stream. */
export function streamOf(db: Db, userId: number, activityId: string): Stream | null {
  const fit = repo.getFit(db, userId, activityId);
  if (fit) {
    try {
      const s = parseFit(fit, 1, { gap: true, hint: fitHintOf(db, userId, activityId) }).stream;
      if (s) return s;
    } catch { /* a broken file: the stored stream will do */ }
  }
  return repo.getStream(db, userId, activityId);
}

/** Efforts, long-run decoupling and grade-adjusted ratio of one run, from one read of its stream. */
export function effortsOf(db: Db, userId: number, activityId: string): RunEfforts & { distances: DistanceEffort[]; decoupling: number | null; gapRatio: number | null; power: PowerEffort[]; powerStats: PowerStats | null; hr: HrEffort[] } {
  const s = streamOf(db, userId, activityId);
  return { ...extractEfforts(s), distances: extractDistanceEfforts(s), decoupling: longRunDecoupling(s), gapRatio: s ? gapRatio(s) : null, power: extractPowerEfforts(s), powerStats: powerStats(s), hr: extractHrEfforts(s) };
}

/** Extract and store one run's efforts, replacing what it had. */
export function saveEfforts(db: Db, userId: number, activityId: string, date: string) {
  const { efforts, distances, gap, decoupling, gapRatio, power, powerStats: ps, hr } = effortsOf(db, userId, activityId);
  db.transaction((tx) => {
    tx.delete(t.bestEfforts).where(and(eq(t.bestEfforts.userId, userId), eq(t.bestEfforts.activityId, activityId))).run();
    for (const e of efforts) tx.insert(t.bestEfforts).values({ userId, activityId, date, durationS: e.durationS, distanceM: e.distanceM, startS: e.startS, gap }).run();
    tx.delete(t.distanceEfforts).where(and(eq(t.distanceEfforts.userId, userId), eq(t.distanceEfforts.activityId, activityId))).run();
    for (const e of distances) tx.insert(t.distanceEfforts).values({ userId, activityId, date, ...e }).run();
    tx.delete(t.powerEfforts).where(and(eq(t.powerEfforts.userId, userId), eq(t.powerEfforts.activityId, activityId))).run();
    for (const e of power) tx.insert(t.powerEfforts).values({ userId, activityId, date, ...e }).run();
    tx.delete(t.hrEfforts).where(and(eq(t.hrEfforts.userId, userId), eq(t.hrEfforts.activityId, activityId))).run();
    for (const e of hr) tx.insert(t.hrEfforts).values({ userId, activityId, date, ...e }).run();
    tx.update(t.activities).set({ effortsVersion: EFFORTS_VERSION, decoupling, gapRatio, avgPower: ps?.avg ?? null, normPower: ps?.np ?? null }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, activityId))).run();
  });
}

function pending(db: Db, userId: number) {
  return db.select({ id: t.activities.id, date: t.activities.date }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true), eq(t.activities.detailStatus, "done"), lt(t.activities.effortsVersion, EFFORTS_VERSION)))
    .orderBy(desc(t.activities.startTimeLocal)).all();
}

/**
 * Extract efforts for runs that lack them, newest first, until `budgetMs` is spent. Called on the
 * pages that show efforts, so a visit right after a sync or a release is never empty for long.
 * Returns how many runs are still waiting.
 */
export function ensureEfforts(db: Db, userId: number, budgetMs = 1500): number {
  const list = pending(db, userId);
  const start = Date.now();
  let done = 0;
  for (const a of list) {
    if (Date.now() - start > budgetMs) break;
    try { saveEfforts(db, userId, a.id, a.date); } catch (e) { console.warn(`efforts ${a.id}: ${(e as Error).message}`); markDone(db, userId, a.id); }
    done++;
  }
  return list.length - done;
}

function markDone(db: Db, userId: number, activityId: string) {
  db.update(t.activities).set({ effortsVersion: EFFORTS_VERSION }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, activityId))).run();
}

/**
 * One ride's best watts and heart rate per duration and its average and normalized power. Rides have no best times: speed on a bike
 * says more about wind and hills. Rows left from when it was typed as a run go.
 */
export function saveBikeEfforts(db: Db, userId: number, activityId: string, date: string) {
  const s = streamOf(db, userId, activityId);
  const ps = powerStats(s, MAX_BIKE_POWER) ?? watchPower(db, userId, activityId);
  const of = { userId, activityId, date, sport: "bike" };
  db.transaction((tx) => {
    for (const tbl of [t.bestEfforts, t.distanceEfforts, t.powerEfforts, t.hrEfforts]) tx.delete(tbl).where(and(eq(tbl.userId, userId), eq(tbl.activityId, activityId))).run();
    for (const e of extractPowerEfforts(s, undefined, MAX_BIKE_POWER)) tx.insert(t.powerEfforts).values({ ...of, ...e }).run();
    for (const e of extractHrEfforts(s)) tx.insert(t.hrEfforts).values({ ...of, ...e }).run();
    tx.update(t.activities).set({ effortsVersion: BIKE_EFFORTS_VERSION, decoupling: null, gapRatio: null, avgPower: ps?.avg ?? null, normPower: ps?.np ?? null })
      .where(and(eq(t.activities.userId, userId), eq(t.activities.id, activityId))).run();
  });
}

/** The watch's own totals of a ride whose samples have no watts. */
function watchPower(db: Db, userId: number, activityId: string): { avg: number; np: number | null } | null {
  const fit = repo.getFit(db, userId, activityId);
  try { return fit ? parseFit(fit, 5, { hint: fitHintOf(db, userId, activityId) }).power ?? null : null; } catch { return null; }
}

/**
 * `ensureEfforts` for rides: a pass of its own, so a backlog of rides never keeps a run's efforts waiting. Only while cycling is on;
 * turned on later, it takes what is stored. `first` is the ride being looked at. Returns how many rides are still waiting.
 */
export function ensureBikeEfforts(db: Db, userId: number, budgetMs = 1500, first?: string): number {
  if (!repo.getSettings(db, userId).sports.includes("bike")) return 0;
  const list = db.select({ id: t.activities.id, date: t.activities.date, typeKey: t.activities.typeKey }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, false), eq(t.activities.detailStatus, "done"), ne(t.activities.effortsVersion, BIKE_EFFORTS_VERSION)))
    .orderBy(desc(t.activities.startTimeLocal)).all().filter((a) => disciplineOf(a.typeKey) === "bike")
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
  const start = Date.now();
  let done = 0;
  for (const a of list) {
    if (Date.now() - start > budgetMs) break;
    try { saveBikeEfforts(db, userId, a.id, a.date); } catch (e) {
      console.warn(`ride efforts ${a.id}: ${(e as Error).message}`);
      db.update(t.activities).set({ effortsVersion: BIKE_EFFORTS_VERSION }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
    }
    done++;
  }
  return list.length - done;
}

/** Every user's backlog, a run at a time with a yield between, so the server stays responsive after a release. */
export async function backfillEfforts(db: Db) {
  const users = db.select({ id: t.users.id }).from(t.users).all();
  for (const u of users) {
    while (ensureEfforts(db, u.id, 200) > 0) await new Promise((r) => setImmediate(r));
    while (ensureBikeEfforts(db, u.id, 200) > 0) await new Promise((r) => setImmediate(r));
  }
}

export function listEfforts(db: Db, userId: number): DatedEffort[] {
  return db.select().from(t.bestEfforts).where(eq(t.bestEfforts.userId, userId)).orderBy(asc(t.bestEfforts.date)).all()
    .map((r) => ({ activityId: r.activityId, date: r.date, durationS: r.durationS, distanceM: r.distanceM, startS: r.startS, gap: r.gap }));
}

/** The best power per duration of every activity of one sport, oldest first. The sport has to be said: a ride's watts would lift a runner's critical power. */
export function listPowerEfforts(db: Db, userId: number, sport: Discipline): DatedPowerEffort[] {
  return db.select().from(t.powerEfforts).where(and(eq(t.powerEfforts.userId, userId), eq(t.powerEfforts.sport, sport))).orderBy(asc(t.powerEfforts.date)).all()
    .map((r) => ({ activityId: r.activityId, date: r.date, durationS: r.durationS, watts: r.watts, startS: r.startS }));
}

/** The highest average heart rate per duration of every activity of one sport, oldest first. */
export function listHrEfforts(db: Db, userId: number, sport: Discipline): DatedHrEffort[] {
  return db.select().from(t.hrEfforts).where(and(eq(t.hrEfforts.userId, userId), eq(t.hrEfforts.sport, sport))).orderBy(asc(t.hrEfforts.date)).all()
    .map((r) => ({ activityId: r.activityId, date: r.date, durationS: r.durationS, bpm: r.bpm, startS: r.startS }));
}

/** Runs with distance, moving time and decoupling, for the marathon models' training context. */
export function listRunSummaries(db: Db, userId: number): RunSummary[] {
  return db.select({ date: t.activities.date, distanceM: t.activities.distanceM, durationS: t.activities.durationS, decoupling: t.activities.decoupling })
    .from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true))).orderBy(asc(t.activities.date)).all();
}

/** One run's stored efforts, so the activity page can mark where on its curves a best effort was run. */
export function effortsOfRun(db: Db, userId: number, activityId: string) {
  return {
    distances: db.select().from(t.distanceEfforts).where(and(eq(t.distanceEfforts.userId, userId), eq(t.distanceEfforts.activityId, activityId))).all()
      .map((r) => ({ distanceM: r.distanceM, timeS: r.timeS, startS: r.startS, gapTimeS: r.gapTimeS, fine: r.fine })),
    durations: db.select().from(t.bestEfforts).where(and(eq(t.bestEfforts.userId, userId), eq(t.bestEfforts.activityId, activityId))).all()
      .map((r) => ({ durationS: r.durationS, distanceM: r.distanceM, startS: r.startS })),
  };
}

/** Every run's fastest time per distance, oldest first. */
export function listDistanceEfforts(db: Db, userId: number): DatedDistanceEffort[] {
  return db.select().from(t.distanceEfforts).where(eq(t.distanceEfforts.userId, userId)).orderBy(asc(t.distanceEfforts.date)).all()
    .map((r) => ({ activityId: r.activityId, date: r.date, distanceM: r.distanceM, timeS: r.timeS, startS: r.startS, gapTimeS: r.gapTimeS, fine: r.fine }));
}
