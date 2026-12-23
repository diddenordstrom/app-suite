import { liveBricks } from "../shared/brick";
import { readCourse } from "../shared/swimrun";
import { isSlot } from "../shared/slot";
import type { AwayKind, AwayPeriod } from "../shared/away";
import type { PauseReason } from "../shared/pause";
import zlib from "node:zlib";
import { and, asc, desc, eq, gte, like, lte, sql } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import {
  CROSS_SPORTS, DEFAULT_SETTINGS, EFFORTS, GYM_MINS, isTriSport, LEVELS, NO_SPORT_ZONES, parsePower, parseSportZones, SWIM_STROKES,
  type Level, type Activity, type CrossDay, type CrossSport, type Checkin, type Effort, type Lap, type LapTrigger, type PainEntry, type Block, type BlockKind, type Race, type RaceLegs,
  type BodyWeight, type PaceZoneBounds, type Settings, type SportThreshold, type StyleId, type Stream, type SwimDetail, type SwimStroke, type Threshold, type TriSport, type Wellness, type Workout, type WorkoutStatus, type WorkoutType, type ZoneBounds, isSwimrunType, withNeeds, SPORT_CHOICES, type Segment, type RaceCourse } from "../shared/types";
import type { WeekTarget } from "../shared/compliance";
import { addDays, localDate, type ISODate } from "../shared/dates";
import { EMPTY_LOG, type ActivityLog } from "../shared/activitylog";
import { sportOf } from "../shared/load";
import { disciplineOf, isRunRace, isSwimrun } from "../shared/sports";
import { readSteps } from "../shared/steps";
import { parseTuning, withTuning, type TuningOverrides } from "../shared/tuning";
import { styleById, withStyle } from "../shared/style";
import { withProfile } from "../shared/guards";
import { profileOf } from "../shared/profile";

/* Row ↔ shared type mapping and small queries, all scoped by user. */

/** A stored JSON column; null when empty or broken, so one bad value never takes a page down. */
function readJson<T>(json: string | null): T | null {
  if (!json) return null;
  try { return JSON.parse(json) as T; } catch { return null; }
}

/** "4:30,6:60:bike" → days with minutes; a day stored without a sport, as all were once, has none ("Annat"). */
export function readCrossDays(stored: string): CrossDay[] {
  if (!stored) return [];
  return stored.split(",").map((x) => {
    const [day, min, sport] = x.split(":");
    return { day: Number(day), min: Number(min), ...(isTriSport(sport) ? { sport } : {}) };
  });
}
export const writeCrossDays = (days: CrossDay[]) => days.map((c) => `${c.day}:${c.min}${c.sport ? `:${c.sport}` : ""}`).join(",");

export function getSettings(db: Db, userId: number): Settings {
  const r = db.select().from(t.userSettings).where(eq(t.userSettings.userId, userId)).get();
  if (!r) return DEFAULT_SETTINGS;
  return {
    units: r.units as Settings["units"],
    weekStart: r.weekStart as Settings["weekStart"],
    timezone: r.timezone,
    runDays: r.runDays ? r.runDays.split(",").map(Number) : [],
    longRunDay: r.longRunDay,
    qualityDay: r.qualityDay != null && r.qualityDay >= 0 && r.qualityDay <= 6 ? r.qualityDay : null,
    gymDays: r.gymDays ? r.gymDays.split(",").map(Number) : [],
    crossDays: readCrossDays(r.crossDays),
    gymMin: GYM_MINS.find((m) => m === r.gymMin) ?? DEFAULT_SETTINGS.gymMin,
    doubles: r.doubles === "gym" || r.doubles === "all" || r.doubles === "runs" ? r.doubles : "off",
    maxHr: r.maxHr,
    zones: r.zones ? (JSON.parse(r.zones) as ZoneBounds) : null,
    paceZones: r.paceZones ? (JSON.parse(r.paceZones) as PaceZoneBounds) : null,
    power: parsePower(r.power ? JSON.parse(r.power) : null) ?? DEFAULT_SETTINGS.power,
    level: (LEVELS as readonly string[]).includes(r.level ?? "") ? r.level as Level : null,
    approach: r.approach === "careful" || r.approach === "veryCareful" ? r.approach : "normal",
    repsByKm: r.repsByKm,
    style: styleById(r.style).id as StyleId,
    sports: withNeeds(SPORT_CHOICES.filter((s) => r.sports.split(",").includes(s))),
    sportZones: parseSportZones(readJson(r.sportZones)) ?? NO_SPORT_ZONES,
  };
}

export function saveSettings(db: Db, userId: number, s: Settings) {
  const row = { ...s, runDays: s.runDays.join(","), gymDays: s.gymDays.join(","), crossDays: writeCrossDays(s.crossDays), sports: s.sports.join(","), sportZones: Object.values(s.sportZones).some((z) => z) ? JSON.stringify(s.sportZones) : null, zones: s.zones ? JSON.stringify(s.zones) : null, paceZones: s.paceZones ? JSON.stringify(s.paceZones) : null, power: JSON.stringify(s.power) };
  db.insert(t.userSettings).values({ userId, ...row }).onConflictDoUpdate({ target: t.userSettings.userId, set: row }).run();
}

/** The runner's engine overrides, or null for the defaults (a stored value that no longer validates counts as none). */
export function getTuning(db: Db, userId: number): TuningOverrides | null {
  const r = db.select({ v: t.engineTuning.overrides }).from(t.engineTuning).where(eq(t.engineTuning.userId, userId)).get();
  if (!r) return null;
  try { return parseTuning(JSON.parse(r.v)); } catch { return null; }
}

export function saveTuning(db: Db, userId: number, values: TuningOverrides) {
  const row = { overrides: JSON.stringify(values), updatedAt: Date.now() };
  db.insert(t.engineTuning).values({ userId, ...row }).onConflictDoUpdate({ target: t.engineTuning.userId, set: row }).run();
}

export function clearTuning(db: Db, userId: number) {
  db.delete(t.engineTuning).where(eq(t.engineTuning.userId, userId)).run();
}

/**
 * Plans made inside `fn` (synchronously) follow this runner's training style, with its knobs under the runner's tuning, inside
 * the guards of the runner's profile (docs/decisions/fartlek-training-styles.md).
 */
export const tuned = <T>(db: Db, userId: number, fn: () => T): T => {
  const settings = getSettings(db, userId), style = styleById(settings.style);
  return withProfile(profileOf(settings), () => withStyle(style, () => withTuning(getTuning(db, userId), fn, style.knobs)));
};

type ActivityRow = typeof t.activities.$inferSelect;
/** `swimrun`: whether swimrun is picked. Only then are a swimrun's stretches handed out; without them it is counted as one whole, as before. */
export function toActivity(r: ActivityRow, swimrun = false): Activity {
  const z = [r.zone1, r.zone2, r.zone3, r.zone4, r.zone5];
  return {
    id: r.id, name: r.name, typeKey: r.typeKey, startTimeLocal: r.startTimeLocal, date: r.date,
    distanceM: r.distanceM, durationS: r.durationS, avgHr: r.avgHr, maxHr: r.maxHr, elevationGain: r.elevationGain,
    zoneSecs: z.every((v) => v == null) ? null : (z.map((v) => v ?? 0) as Activity["zoneSecs"]),
    isRun: r.isRun, thresholdFlag: r.thresholdFlag, hasDetail: r.detailStatus === "done", gapRatio: r.gapRatio,
    avgPower: r.avgPower, normPower: r.normPower,
    ...(r.swimS != null ? { swimS: r.swimS } : {}), ...(r.poolM != null ? { poolM: r.poolM } : {}),
    ...(swimrun && r.segments && isSwimrunType(r.typeKey) ? { segments: readJson<Segment[]>(r.segments) } : {}),
  };
}

const swimrunOn = (db: Db, userId: number) => getSettings(db, userId).sports.includes("swimrun");

/**
 * A source can list a swimrun both whole and leg by leg. The legs that lie inside the whole are left out, so nothing is counted
 * twice; a whole whose own file couldn't be parted takes its stretches from them.
 */
function dropParts(list: Activity[]): Activity[] {
  const wholes = list.filter((a) => isSwimrunType(a.typeKey));
  if (!wholes.length) return list;
  const at = (a: Activity) => Date.parse(`${a.startTimeLocal.replace(" ", "T")}Z`) / 1000;
  const gone = new Set<string>(), filled = new Map<string, Segment[]>();
  for (const w of wholes) {
    const from = at(w) - PART_SLACK_S, to = at(w) + w.durationS + PART_SLACK_S;
    const parts = list.filter((a) => { const d = disciplineOf(a.typeKey); return (d === "run" || d === "swim") && !isManualId(a.id) && !gone.has(a.id) && at(a) >= from && at(a) + a.durationS <= to; })
      .sort((a, b) => at(a) - at(b));
    const both = parts.some((a) => a.isRun) && parts.some((a) => !a.isRun);
    // Without the file's stretches and without both kinds listed, what lies inside may be something else: it stays.
    if (!w.segments && !both) continue;
    for (const a of parts) gone.add(a.id);
    if (!w.segments) filled.set(w.id, parts.map((a) => ({ sport: a.isRun ? "run" : "swim", startS: Math.max(0, Math.round(at(a) - at(w))), durationS: a.durationS, distanceM: a.distanceM, avgHr: a.avgHr })));
  }
  return gone.size ? list.filter((a) => !gone.has(a.id)).map((a) => (filled.has(a.id) ? { ...a, segments: filled.get(a.id) } : a)) : list;
}
/** Clocks of the whole and its legs can be a little apart. */
const PART_SLACK_S = 120;

export function listActivities(db: Db, userId: number, opts: { from?: string; to?: string; limit?: number } = {}): Activity[] {
  const conds = [eq(t.activities.userId, userId)];
  if (opts.from) conds.push(gte(t.activities.date, opts.from));
  if (opts.to) conds.push(lte(t.activities.date, opts.to));
  let q = db.select().from(t.activities).where(and(...conds)).orderBy(desc(t.activities.startTimeLocal)).$dynamic();
  const on = swimrunOn(db, userId);
  // With swimrun picked, rows drop out after the read, so the limit is taken from what is left.
  if (opts.limit && !on) q = q.limit(opts.limit);
  const list = q.all().map((r) => toActivity(r, on));
  return on ? dropParts(list).slice(0, opts.limit || undefined) : list;
}

/** The first activity's date, for "is there enough history" checks; null before any sync. */
export function firstActivityDate(db: Db, userId: number): string | null {
  return db.select({ date: t.activities.date }).from(t.activities).where(eq(t.activities.userId, userId)).orderBy(asc(t.activities.date)).limit(1).get()?.date ?? null;
}

/** The first run's date; null before any. */
export function firstRunDate(db: Db, userId: number): string | null {
  return db.select({ date: t.activities.date }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true))).orderBy(asc(t.activities.date)).limit(1).get()?.date ?? null;
}

export function getActivity(db: Db, userId: number, id: string): Activity | null {
  const r = db.select().from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get();
  if (!r) return null;
  const on = swimrunOn(db, userId);
  // A whole swimrun is read with its day, which is where stretches listed apart are found.
  return (on && isSwimrunType(r.typeKey) ? listActivities(db, userId, { from: r.date, to: r.date }).find((a) => a.id === id) : null) ?? toActivity(r, on);
}

type LapRow = typeof t.laps.$inferSelect;
function toLap(l: LapRow): Lap {
  return {
    index: l.idx, distanceM: l.distanceM, durationS: l.durationS, avgHr: l.avgHr,
    startS: l.startS, trigger: l.trigger as LapTrigger | null, maxHr: l.maxHr, cadence: l.cadence, elevGain: l.elevGain, elevLoss: l.elevLoss,
    // A run's lap has none of these: left out, so it reads as it always did.
    ...(l.avgPower != null ? { avgPower: l.avgPower } : {}), ...(l.normPower != null ? { normPower: l.normPower } : {}), ...(l.maxPower != null ? { maxPower: l.maxPower } : {}),
    ...(l.swimS != null ? { swimS: l.swimS } : {}), ...(l.activeLengths != null ? { activeLengths: l.activeLengths } : {}),
    ...((SWIM_STROKES as readonly unknown[]).includes(l.stroke) ? { stroke: l.stroke as SwimStroke } : {}),
  };
}

export function getLaps(db: Db, userId: number, activityId: string): Lap[] {
  return db.select().from(t.laps).where(and(eq(t.laps.userId, userId), eq(t.laps.activityId, activityId))).orderBy(asc(t.laps.idx)).all().map(toLap);
}

export function lapsByActivity(db: Db, userId: number): Map<string, Lap[]> {
  const m = new Map<string, Lap[]>();
  for (const l of db.select().from(t.laps).where(eq(t.laps.userId, userId)).orderBy(asc(t.laps.idx)).all()) {
    const arr = m.get(l.activityId) ?? [];
    arr.push(toLap(l));
    m.set(l.activityId, arr);
  }
  return m;
}

export function encodeStream(s: Stream): Buffer {
  return zlib.gzipSync(JSON.stringify(s));
}

export function getStream(db: Db, userId: number, activityId: string): Stream | null {
  const r = db.select().from(t.streams).where(and(eq(t.streams.userId, userId), eq(t.streams.activityId, activityId))).get();
  return r ? (JSON.parse(zlib.gunzipSync(r.data).toString("utf8")) as Stream) : null;
}

/**
 * Replace an activity's laps and stream (and its kept FIT file, when given) in one transaction.
 * Only Garmin-derived rows are touched: the activity row itself, its threshold flag, log, pain
 * entries and workout links are keyed by the activity id and stay as they are.
 */
export function saveDetail(
  db: Db, userId: number, activityId: string,
  detail: { laps: Lap[]; stream: Stream | null; fit?: Uint8Array; swim?: SwimDetail | null; segments?: Segment[] | null }, version: number,
) {
  db.transaction((tx) => {
    tx.delete(t.laps).where(and(eq(t.laps.userId, userId), eq(t.laps.activityId, activityId))).run();
    for (const l of detail.laps) {
      tx.insert(t.laps).values({
        userId, activityId, idx: l.index, distanceM: l.distanceM, durationS: l.durationS, avgHr: l.avgHr,
        startS: l.startS ?? null, trigger: l.trigger ?? null, maxHr: l.maxHr ?? null, cadence: l.cadence ?? null, elevGain: l.elevGain ?? null, elevLoss: l.elevLoss ?? null,
        avgPower: l.avgPower ?? null, normPower: l.normPower ?? null, maxPower: l.maxPower ?? null, swimS: l.swimS ?? null, activeLengths: l.activeLengths ?? null, stroke: l.stroke ?? null,
      }).run();
    }
    tx.delete(t.streams).where(and(eq(t.streams.userId, userId), eq(t.streams.activityId, activityId))).run();
    if (detail.stream) tx.insert(t.streams).values({ userId, activityId, data: encodeStream(detail.stream) }).run();
    if (detail.fit) {
      const data = zlib.gzipSync(detail.fit);
      tx.insert(t.activityFiles).values({ userId, activityId, data, fetchedAt: Date.now() })
        .onConflictDoUpdate({ target: [t.activityFiles.userId, t.activityFiles.activityId], set: { data, fetchedAt: Date.now() } }).run();
    }
    tx.delete(t.activityLengths).where(and(eq(t.activityLengths.userId, userId), eq(t.activityLengths.activityId, activityId))).run();
    if (detail.swim) tx.insert(t.activityLengths).values({ userId, activityId, data: JSON.stringify(detail.swim) }).run();
    // Without lengths to go on, a time swum that came with the activity itself stays.
    const swim = detail.swim ? { poolM: detail.swim.poolM, ...(detail.swim.swimS != null ? { swimS: detail.swim.swimS } : {}) } : {};
    const segments = detail.segments === undefined ? {} : { segments: detail.segments && JSON.stringify(detail.segments) };
    tx.update(t.activities).set({ detailStatus: "done", detailError: null, detailVersion: version, effortsVersion: 0, ...swim, ...segments })
      .where(and(eq(t.activities.userId, userId), eq(t.activities.id, activityId))).run();
  });
}

/** A swim's pool, time swum and lengths; null for other sports and before its detail is fetched. */
export function getSwimDetail(db: Db, userId: number, activityId: string): SwimDetail | null {
  const r = db.select({ data: t.activityLengths.data }).from(t.activityLengths).where(and(eq(t.activityLengths.userId, userId), eq(t.activityLengths.activityId, activityId))).get();
  return readJson<SwimDetail>(r?.data ?? null);
}

export function getSplits(db: Db, userId: number, activityId: string): number[] {
  return db.select({ at: t.activitySplits.atS }).from(t.activitySplits)
    .where(and(eq(t.activitySplits.userId, userId), eq(t.activitySplits.activityId, activityId))).all().map((r) => r.at).sort((a, b) => a - b);
}
export function addSplit(db: Db, userId: number, activityId: string, atS: number) {
  db.insert(t.activitySplits).values({ userId, activityId, atS }).onConflictDoNothing().run();
}
export function replaceSplits(db: Db, userId: number, activityId: string, atS: number[]) {
  db.transaction((tx) => {
    tx.delete(t.activitySplits).where(and(eq(t.activitySplits.userId, userId), eq(t.activitySplits.activityId, activityId))).run();
    for (const at of new Set(atS)) tx.insert(t.activitySplits).values({ userId, activityId, atS: at }).onConflictDoNothing().run();
  });
}
export function clearSplits(db: Db, userId: number, activityId: string) {
  db.delete(t.activitySplits).where(and(eq(t.activitySplits.userId, userId), eq(t.activitySplits.activityId, activityId))).run();
}

/** The kept FIT file, or null when the activity was fetched before files were kept. */
export function getFit(db: Db, userId: number, activityId: string): Uint8Array | null {
  const r = db.select({ data: t.activityFiles.data }).from(t.activityFiles)
    .where(and(eq(t.activityFiles.userId, userId), eq(t.activityFiles.activityId, activityId))).get();
  return r ? new Uint8Array(zlib.gunzipSync(r.data)) : null;
}

type WorkoutRow = typeof t.workouts.$inferSelect;
export function toWorkout(r: WorkoutRow): Workout {
  return {
    id: r.id, date: r.date, type: r.type as WorkoutType, distanceKm: r.distanceKm, durationMin: r.durationMin, zone2: r.zone2,
    sport: r.type === "cross" && (CROSS_SPORTS as readonly string[]).includes(r.sport ?? "") ? r.sport as CrossSport : null,
    notes: r.notes, status: r.status as WorkoutStatus, skipReason: r.skipReason, manualActivityId: r.manualActivityId, manualUnlinked: r.manualUnlinked,
    steps: readSteps(r.steps), blueprint: r.blueprint, focus: ["tempo", "fartlek", "hills", "progressive", "fastFinish", "hilly"].includes(r.focus ?? "") ? r.focus as Workout["focus"] : null,
    ...(r.treadmill && r.focus === "hills" ? { treadmill: true } : {}),
    slot: isSlot(r.slot) ? r.slot : null,
    // Only a ride, a swim or a swimrun has an effort; both are left out when unset, so a runner's sessions read as they always did.
    ...(r.type === "cross" && (isTriSport(r.sport) || r.sport === "swimrun") && (EFFORTS as readonly unknown[]).includes(r.effort) ? { effort: r.effort as Effort } : {}),
    ...(r.type === "cross" && r.sport === "swimrun" && r.course ? { course: readCourse(readJson(r.course)) } : {}),
    ...(r.brickOf != null ? { brickOf: r.brickOf } : {}),
    // Only said when it can matter: the plan was made within the session's week.
    ...(r.plannedOn && r.plannedOn <= r.date && r.plannedOn > addDays(r.date, -7) ? { plannedOn: r.plannedOn } : {}),
  };
}

/** Planned sessions in [from, to]. A brick link that no longer holds is left out here, so nothing that reads the plan has to check it. */
export function listWorkouts(db: Db, userId: number, from: string, to: string): Workout[] {
  const list = db.select().from(t.workouts).where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, from), lte(t.workouts.date, to)))
    .orderBy(asc(t.workouts.date), asc(t.workouts.id)).all().map(toWorkout);
  const split = list.some(isSwimrun) && swimrunOn(db, userId);
  return liveBricks(split ? list.map((w) => (isSwimrun(w) ? { ...w, split: true as const } : w)) : list);
}

export function getTargets(db: Db, userId: number, from: string, to: string): Map<string, WeekTarget> {
  const rows = db.select().from(t.weekTargets).where(and(eq(t.weekTargets.userId, userId), gte(t.weekTargets.weekStart, from), lte(t.weekTargets.weekStart, to))).all();
  return new Map(rows.map((r) => [r.weekStart, { km: r.km, minutes: r.minutes, note: r.note }]));
}

const thresholdRows = (db: Db, userId: number, sport: "run" | TriSport) =>
  db.select().from(t.thresholds).where(and(eq(t.thresholds.userId, userId), eq(t.thresholds.sport, sport))).orderBy(asc(t.thresholds.effectiveDate)).all();

/** Running's thresholds, oldest first. The table holds every sport's, so there is no function that returns them all: a bike's heart rate must never set a run's load. */
export function listRunThresholds(db: Db, userId: number): Threshold[] {
  return thresholdRows(db, userId, "run").map((r) => ({ id: r.id, effectiveDate: r.effectiveDate, paceSecPerKm: r.paceSecPerKm, hr: r.hr }));
}

/** The bike's or the pool's thresholds, oldest first. */
export function listSportThresholds(db: Db, userId: number, sport: TriSport): SportThreshold[] {
  return thresholdRows(db, userId, sport).map((r) => ({ id: r.id, sport, effectiveDate: r.effectiveDate, ftp: r.ftp, css: r.css, hr: r.hr, test: readJson(r.test) }));
}

export function listWeights(db: Db, userId: number): BodyWeight[] {
  return db.select({ date: t.bodyWeights.date, kg: t.bodyWeights.kg }).from(t.bodyWeights).where(eq(t.bodyWeights.userId, userId)).orderBy(asc(t.bodyWeights.date)).all();
}

export function listRaces(db: Db, userId: number): Race[] {
  return db.select().from(t.races).where(eq(t.races.userId, userId)).orderBy(asc(t.races.date)).all()
    .map((r) => ({ id: r.id, name: r.name, date: r.date, distanceKm: r.distanceKm, goalSeconds: r.goalSeconds, priority: r.priority as Race["priority"], resultSeconds: r.resultSeconds, activityId: r.activityId,
      mpSec: r.mpSec, hmpSec: r.hmpSec, paceSource: r.paceSource, paceLockedOn: r.paceLockedOn, peakKm: r.peakKm,
      ...(r.kind === "tri" ? { kind: "tri" as const, legs: readJson<RaceLegs>(r.legs) } : {}),
      ...(r.kind === "swimrun" ? { kind: "swimrun" as const, course: readJson<RaceCourse>(r.legs) } : {}) }));
}

/** The races everything about running reads: a triathlon or a swimrun is on the list, never in the engine. */
export const listRunRaces = (db: Db, userId: number): Race[] => listRaces(db, userId).filter(isRunRace);

export function listBlocks(db: Db, userId: number): Block[] {
  return db.select().from(t.blocks).where(eq(t.blocks.userId, userId)).orderBy(asc(t.blocks.startWeek)).all()
    .map((r) => ({ id: r.id, kind: r.kind as BlockKind, name: r.name, startWeek: r.startWeek, weeks: r.weeks, note: r.note, goalKm: r.goalKm,
      ...(r.goalMin != null ? { goalMin: r.goalMin } : {}), ...(r.goalSports ? { goalSports: readJson<NonNullable<Block["goalSports"]>>(r.goalSports) } : {}) }));
}

/** Date of the last planned (not dropped) workout, or null. */
export function lastPlannedDate(db: Db, userId: number): string | null {
  return db.select({ d: sql<string | null>`max(${t.workouts.date})` }).from(t.workouts)
    .where(and(eq(t.workouts.userId, userId), sql`${t.workouts.status} != 'dropped'`, sql`${t.workouts.type} != 'rest'`)).get()?.d ?? null;
}

export function listPain(db: Db, userId: number, from?: string): PainEntry[] {
  const conds = [eq(t.painEntries.userId, userId)];
  if (from) conds.push(gte(t.painEntries.date, from));
  return db.select().from(t.painEntries).where(and(...conds)).orderBy(asc(t.painEntries.date)).all()
    .map((r) => ({ id: r.id, date: r.date, activityId: r.activityId, area: r.area, level: r.level, note: r.note }));
}

export function listCheckins(db: Db, userId: number, from: string): Checkin[] {
  return db.select().from(t.checkins).where(and(eq(t.checkins.userId, userId), gte(t.checkins.date, from))).orderBy(asc(t.checkins.date)).all()
    .map((r) => ({ date: r.date, soreness: r.soreness, feel: (r.feel as Checkin["feel"]) ?? null, note: r.note }));
}

export function listWellness(db: Db, userId: number, from: string): Wellness[] {
  return db.select().from(t.wellness).where(and(eq(t.wellness.userId, userId), gte(t.wellness.date, from))).orderBy(asc(t.wellness.date)).all()
    .map((r) => ({ date: r.date, hrvWeeklyAvg: r.hrvWeeklyAvg, hrvLastNight: r.hrvLastNight, hrvBaselineLow: r.hrvBaselineLow, restingHr: r.restingHr, bodyBatteryMax: r.bodyBatteryMax, sleepScore: r.sleepScore, sleepS: r.sleepS }));
}

export interface CsTestRow { id: number; date: string; kind: "trials" | "three_min"; inputs: unknown; csMps: number; dPrimeM: number; paceSecPerKm: number }

export function listCsTests(db: Db, userId: number): CsTestRow[] {
  return db.select().from(t.csTests).where(eq(t.csTests.userId, userId)).orderBy(asc(t.csTests.date), asc(t.csTests.id)).all()
    .map((r) => ({ id: r.id, date: r.date, kind: r.kind as CsTestRow["kind"], inputs: JSON.parse(r.inputs), csMps: r.csMps, dPrimeM: r.dPrimeM, paceSecPerKm: Math.round(1000 / r.csMps) }));
}

export interface CpTestRow { id: number; date: string; kind: "trials" | "three_min"; inputs: unknown; cp: number; wPrimeJ: number }

export function listCpTests(db: Db, userId: number): CpTestRow[] {
  return db.select().from(t.cpTests).where(eq(t.cpTests.userId, userId)).orderBy(asc(t.cpTests.date), asc(t.cpTests.id)).all()
    .map((r) => ({ id: r.id, date: r.date, kind: r.kind as CpTestRow["kind"], inputs: JSON.parse(r.inputs), cp: r.cp, wPrimeJ: r.wPrimeJ }));
}

const toLog = (r: typeof t.activityLogs.$inferSelect): ActivityLog => ({
  note: r.note, rpe: r.rpe, carbsG: r.carbsG, nausea: r.nausea, bloating: r.bloating, cramps: r.cramps, feel: r.feel,
});

export function getLog(db: Db, userId: number, activityId: string): ActivityLog {
  const r = db.select().from(t.activityLogs).where(and(eq(t.activityLogs.userId, userId), eq(t.activityLogs.activityId, activityId))).get();
  return r ? toLog(r) : { ...EMPTY_LOG };
}

/** Logs by activity id, for the given ids only. */
export function logsFor(db: Db, userId: number, activityIds: string[]): Map<string, ActivityLog> {
  const ids = new Set(activityIds);
  const out = new Map<string, ActivityLog>();
  for (const r of db.select().from(t.activityLogs).where(eq(t.activityLogs.userId, userId)).all()) {
    if (ids.has(r.activityId)) out.set(r.activityId, toLog(r));
  }
  return out;
}

/** Session RPE by activity id, for every activity that has one. */
export function rpes(db: Db, userId: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of db.select({ id: t.activityLogs.activityId, rpe: t.activityLogs.rpe }).from(t.activityLogs).where(eq(t.activityLogs.userId, userId)).all()) {
    if (r.rpe != null) out.set(r.id, r.rpe);
  }
  return out;
}

/** An all-empty log is removed instead of stored. */
export function saveLog(db: Db, userId: number, activityId: string, log: ActivityLog) {
  const where = and(eq(t.activityLogs.userId, userId), eq(t.activityLogs.activityId, activityId));
  if (Object.values(log).every((v) => v == null)) {
    db.delete(t.activityLogs).where(where).run();
    return;
  }
  db.insert(t.activityLogs).values({ userId, activityId, ...log })
    .onConflictDoUpdate({ target: [t.activityLogs.userId, t.activityLogs.activityId], set: log }).run();
}

/** Every per-user table that holds training data (not the account, settings or Garmin connection). */
export const TRAINING_TABLES = [
  t.laps, t.streams, t.activityLengths, t.activityFiles, t.activitySplits, t.activityLogs, t.csTests, t.cpTests, t.bestEfforts, t.powerEfforts, t.hrEfforts, t.distanceEfforts, t.activityBands, t.activityWeather, t.vo2max, t.activityShoes, t.shoes, t.activities, t.workouts,
  t.weekTargets, t.races, t.blocks, t.thresholds, t.painEntries, t.checkins, t.bodyWeights, t.wellness, t.sessionTemplates, t.raceChecks,
  t.gymSets, t.gymSessions, t.gymRoutines, t.gymExercises, t.racePlanWeeks, t.awayPeriods, t.injuryOffers,
];

/** Deletes training data but keeps the account, settings and Garmin connection. */
export function deleteTrainingData(db: Db, userId: number) {
  db.transaction((tx) => {
    for (const tbl of TRAINING_TABLES) {
      tx.delete(tbl).where(eq(tbl.userId, userId)).run();
    }
  });
}

export function countActivities(db: Db, userId: number): number {
  return db.select({ n: sql<number>`count(*)` }).from(t.activities).where(eq(t.activities.userId, userId)).get()?.n ?? 0;
}

export function listVo2max(db: Db, userId: number, from: string): { date: string; value: number }[] {
  return db.select({ date: t.vo2max.date, value: t.vo2max.value }).from(t.vo2max).where(and(eq(t.vo2max.userId, userId), gte(t.vo2max.date, from))).orderBy(asc(t.vo2max.date)).all();
}

/** A stored race plan week (docs/decisions/fartlek-race-plan-skeleton.md). */
export interface PlanWeekRow { userId: number; weekStart: ISODate; raceId: number; phase: string; role: string; km: number | null; longKm: number | null; computedOn: ISODate }

/** The user's race plan weeks in [from, to], oldest first. */
export function listPlanWeeks(db: Db, userId: number, from: ISODate, to: ISODate): PlanWeekRow[] {
  return db.select().from(t.racePlanWeeks).where(and(eq(t.racePlanWeeks.userId, userId), gte(t.racePlanWeeks.weekStart, from), lte(t.racePlanWeeks.weekStart, to)))
    .orderBy(asc(t.racePlanWeeks.weekStart)).all();
}

/** Every stored week of the plan for one race, oldest first. */
export function planWeeksOf(db: Db, userId: number, raceId: number): PlanWeekRow[] {
  return db.select().from(t.racePlanWeeks).where(and(eq(t.racePlanWeeks.userId, userId), eq(t.racePlanWeeks.raceId, raceId)))
    .orderBy(asc(t.racePlanWeeks.weekStart)).all();
}

/** Known absence (docs/decisions/fartlek-life-calendar.md), oldest first. */
export function listAway(db: Db, userId: number): AwayPeriod[] {
  return db.select().from(t.awayPeriods).where(eq(t.awayPeriods.userId, userId)).orderBy(asc(t.awayPeriods.fromDate)).all()
    .map((r) => ({ id: r.id, from: r.fromDate, to: r.toDate, kind: r.kind as AwayKind, runs: r.runs, label: r.label, reason: (r.reason as PauseReason | null) ?? null }));
}

/** Two activities this close at the start are the same one (an upload and the synced copy). */
export const SAME_START_S = 120;

/** Seconds between two Garmin-style local timestamps (`2026-11-01 07:00:00`). */
export function secsBetween(a: string, b: string): number {
  const ms = (s: string) => Date.parse(`${s.replace(" ", "T")}Z`);
  return Math.abs(ms(a) - ms(b)) / 1000;
}

/** An activity of the user's that starts within SAME_START_S of `startTimeLocal`, optionally only ids with a prefix. */
export function sameStart(db: Db, userId: number, startTimeLocal: string, idPrefix?: string) {
  const rows = db.select().from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.date, localDate(startTimeLocal)), idPrefix ? like(t.activities.id, `${idPrefix}%`) : undefined)).all();
  return rows.find((r) => secsBetween(r.startTimeLocal, startTimeLocal) <= SAME_START_S) ?? null;
}

/** Id prefix of an activity the runner logged by hand (docs/decisions/fartlek-light-mode.md). */
export const MANUAL_PREFIX = "manual:";
export const isManualId = (id: string) => id.startsWith(MANUAL_PREFIX);

/** Whether any activity came from a watch (synced or uploaded), i.e. is not logged by hand. */
export function hasWatchData(db: Db, userId: number): boolean {
  return !!db.select({ id: t.activities.id }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), sql`${t.activities.id} not like ${`${MANUAL_PREFIX}%`}`)).limit(1).get();
}

/**
 * A hand-logged activity on `date` of the same sport (a swim only takes over a swim, a ride a ride), which a synced or uploaded one takes over: the
 * watch wins, and the log, plan link and notes move to it (`renameActivity`). The earliest one when
 * there are several, so a second run logged by hand on a double day stays.
 */
export function manualTwin(db: Db, userId: number, date: ISODate, typeKey: string, isRun: boolean) {
  // Swimming has a discipline of its own once a sport is on: under `sportOf` it shares "other" with rowing and the like.
  const apart = getSettings(db, userId).sports.length > 0;
  const of = (key: string, run: boolean) => (run ? "run" : isSwimrunType(key) ? "swimrun" : (apart ? disciplineOf(key) : null) ?? sportOf(key));
  return db.select().from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.date, date), like(t.activities.id, `${MANUAL_PREFIX}%`)))
    .orderBy(asc(t.activities.startTimeLocal)).all()
    .find((r) => of(r.typeKey, r.isRun) === of(typeKey, isRun)) ?? null;
}

/** Remove an activity logged by hand with what hangs off it; a planned session it ticked off is open again. */
export function deleteManual(db: Db, userId: number, id: string) {
  db.transaction((tx) => {
    tx.delete(t.activityLogs).where(and(eq(t.activityLogs.userId, userId), eq(t.activityLogs.activityId, id))).run();
    tx.delete(t.activityLengths).where(and(eq(t.activityLengths.userId, userId), eq(t.activityLengths.activityId, id))).run();
    tx.delete(t.activityShoes).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, id))).run();
    tx.update(t.painEntries).set({ activityId: null }).where(and(eq(t.painEntries.userId, userId), eq(t.painEntries.activityId, id))).run();
    tx.update(t.races).set({ activityId: null }).where(and(eq(t.races.userId, userId), eq(t.races.activityId, id))).run();
    tx.update(t.workouts).set({ manualActivityId: null }).where(and(eq(t.workouts.userId, userId), eq(t.workouts.manualActivityId, id))).run();
    tx.delete(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
  });
}

/**
 * Give an activity a new id, with everything written about it (laps, files, notes, pain, races, splits).
 * The sync uses it to turn an uploaded run into the synced one instead of adding it twice.
 */
export function renameActivity(db: Db, userId: number, from: string, to: string) {
  db.transaction((tx) => {
    const set = { activityId: to };
    tx.update(t.laps).set(set).where(and(eq(t.laps.userId, userId), eq(t.laps.activityId, from))).run();
    tx.update(t.streams).set(set).where(and(eq(t.streams.userId, userId), eq(t.streams.activityId, from))).run();
    tx.update(t.activityLengths).set(set).where(and(eq(t.activityLengths.userId, userId), eq(t.activityLengths.activityId, from))).run();
    tx.update(t.activityFiles).set(set).where(and(eq(t.activityFiles.userId, userId), eq(t.activityFiles.activityId, from))).run();
    tx.update(t.bestEfforts).set(set).where(and(eq(t.bestEfforts.userId, userId), eq(t.bestEfforts.activityId, from))).run();
    tx.update(t.powerEfforts).set(set).where(and(eq(t.powerEfforts.userId, userId), eq(t.powerEfforts.activityId, from))).run();
    tx.update(t.hrEfforts).set(set).where(and(eq(t.hrEfforts.userId, userId), eq(t.hrEfforts.activityId, from))).run();
    tx.update(t.distanceEfforts).set(set).where(and(eq(t.distanceEfforts.userId, userId), eq(t.distanceEfforts.activityId, from))).run();
    tx.update(t.activityBands).set(set).where(and(eq(t.activityBands.userId, userId), eq(t.activityBands.activityId, from))).run();
    tx.delete(t.activityWeather).where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.activityId, to))).run();
    tx.update(t.activityWeather).set(set).where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.activityId, from))).run();
    tx.update(t.activitySplits).set(set).where(and(eq(t.activitySplits.userId, userId), eq(t.activitySplits.activityId, from))).run();
    tx.update(t.activityLogs).set(set).where(and(eq(t.activityLogs.userId, userId), eq(t.activityLogs.activityId, from))).run();
    tx.delete(t.activityShoes).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, to))).run();
    tx.update(t.activityShoes).set(set).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, from))).run();
    tx.update(t.painEntries).set(set).where(and(eq(t.painEntries.userId, userId), eq(t.painEntries.activityId, from))).run();
    tx.update(t.races).set(set).where(and(eq(t.races.userId, userId), eq(t.races.activityId, from))).run();
    tx.update(t.workouts).set({ manualActivityId: to }).where(and(eq(t.workouts.userId, userId), eq(t.workouts.manualActivityId, from))).run();
    tx.update(t.activities).set({ id: to }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, from))).run();
  });
}
