import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { addDays, localTimeIn, weekStartOf, type ISODate } from "../shared/dates";
import { chooseTemplate, latestByExercise, volume, workSetCount, type GymDay, type GymEntry, type GymSessionFull, type GymSessionInput, type GymSummary, type JointFeel, type LastTime, type LayoutEntry, type SetAmount, type SetKind, type TemplateLayout } from "../shared/gymplan";
import type { Pattern, TemplateId } from "../shared/gym";
import type { ImportedSession } from "../shared/boltcsv";
import { linkGym, type GymLinks, type GymSessionRef } from "../shared/gymlink";
import { isStrengthType, type Activity } from "../shared/types";

/*
 * Storage for the gym module (docs/decisions/fartlek-gym-module.md): sessions and their sets, the latest
 * sets per exercise for "last time", and the day's suggested template from the run week.
 */

type SessionRow = typeof t.gymSessions.$inferSelect;
type SetRowDb = typeof t.gymSets.$inferSelect;

function entriesOf(sets: SetRowDb[]): GymEntry[] {
  const byPos = new Map<number, GymEntry>();
  for (const x of [...sets].sort((a, b) => a.position - b.position || a.setIndex - b.setIndex)) {
    let e = byPos.get(x.position);
    if (!e) { e = { exercise: x.exercise, slot: (x.slot as Pattern | null) ?? null, sets: [] }; byPos.set(x.position, e); }
    if (x.note) e.note = x.note;
    e.sets.push({ kind: x.kind as SetKind, kg: x.kg, reps: x.reps, seconds: x.seconds });
  }
  return [...byPos.values()];
}

const summary = (s: SessionRow, entries: GymEntry[]): GymSummary => ({
  id: s.id, date: s.date, template: (s.template as TemplateId | null) ?? null, name: s.name, source: s.source,
  exercises: entries.map((e) => e.exercise), sets: workSetCount(entries), volume: Math.round(volume(entries)),
});

function setsFor(db: Db, userId: number, sessionIds: number[]): SetRowDb[] {
  if (!sessionIds.length) return [];
  return db.select().from(t.gymSets).where(and(eq(t.gymSets.userId, userId), inArray(t.gymSets.sessionId, sessionIds))).all();
}

/** Latest work sets per exercise, from every session (optionally leaving one out). */
export function lastTimes(db: Db, userId: number, exceptSessionId?: number): Record<string, LastTime> {
  const rows = db.select({
    sessionId: t.gymSets.sessionId, exercise: t.gymSets.exercise, kind: t.gymSets.kind, kg: t.gymSets.kg, reps: t.gymSets.reps, seconds: t.gymSets.seconds, note: t.gymSets.note,
    date: t.gymSessions.date, startedAt: t.gymSessions.startedAt, position: t.gymSets.position, setIndex: t.gymSets.setIndex,
  }).from(t.gymSets).innerJoin(t.gymSessions, eq(t.gymSets.sessionId, t.gymSessions.id))
    .where(eq(t.gymSets.userId, userId)).all()
    .filter((r) => r.sessionId !== exceptSessionId)
    .sort((a, b) => a.sessionId - b.sessionId || a.position - b.position || a.setIndex - b.setIndex);
  return latestByExercise(rows);
}

export function gymDay(db: Db, userId: number, date: ISODate): GymDay {
  const workouts = repo.listWorkouts(db, userId, addDays(date, -27), addDays(date, 7));
  const planned = workouts.find((w) => w.date === date && w.type === "strength" && w.status === "planned") ?? null;
  const sessions = db.select().from(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), lte(t.gymSessions.date, date))).orderBy(desc(t.gymSessions.date), desc(t.gymSessions.id)).limit(60).all();
  const previous = sessions.find((s) => s.date < date && s.template);
  const todays = sessions.filter((s) => s.date === date);
  const sets = setsFor(db, userId, todays.map((s) => s.id));
  const from = addDays(date, -27);
  const doneDays = new Set(sessions.filter((s) => s.date >= from).map((s) => s.date));
  const plannedDays = new Set(workouts.filter((w) => w.type === "strength" && w.date >= from && w.date <= date && w.status !== "dropped").map((w) => w.date));
  const weekFrom = weekStartOf(date, repo.getSettings(db, userId).weekStart);
  const perWeek = workouts.filter((w) => w.type === "strength" && w.status !== "dropped" && w.date >= weekFrom && w.date <= addDays(weekFrom, 6)).length;
  const layouts: Partial<Record<TemplateId, TemplateLayout>> = {};
  for (const s of sessions) {
    const id = s.template as TemplateId | null;
    if (!id || layouts[id] || !s.layout) continue;
    const entries = parseLayout(s.layout);
    if (entries.length) layouts[id] = { date: s.date, entries };
  }
  return {
    date, planned, layouts,
    suggested: chooseTemplate(date, workouts.filter((w) => w.date > date), (previous?.template as TemplateId | undefined) ?? null, perWeek),
    last: lastTimes(db, userId),
    logged: todays.map((s) => summary(s, entriesOf(sets.filter((x) => x.sessionId === s.id)))),
    recent: { done: doneDays.size, planned: Math.max(plannedDays.size, doneDays.size) },
  };
}

function parseLayout(json: string): LayoutEntry[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v as LayoutEntry[] : [];
  } catch { return []; }
}

const amounts = (xs: SetAmount[] | undefined) => xs?.length ? xs.map((x) => ({ kg: x.kg ?? null, reps: x.reps ?? null, seconds: x.seconds ?? null })) : undefined;
const layoutRow = (e: LayoutEntry): LayoutEntry => ({
  exercise: e.exercise.trim(), slot: e.slot ?? null, scheme: { sets: e.scheme.sets, low: e.scheme.low, high: e.scheme.high },
  warmup: amounts(e.warmup), cooldown: amounts(e.cooldown),
});

/** Saves a session once per client id; a resend of the same session returns the stored one. */
export function saveSession(db: Db, userId: number, s: GymSessionInput | (ImportedSession & { source: "bolt" })): { id: number; created: boolean } {
  const existing = db.select({ id: t.gymSessions.id }).from(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), eq(t.gymSessions.clientId, s.clientId))).get();
  if (existing) return { id: existing.id, created: false };
  const imported = "source" in s;
  return db.transaction((tx) => {
    const row = tx.insert(t.gymSessions).values({
      userId, clientId: s.clientId, date: s.date, startedAt: s.startedAt,
      finishedAt: imported ? null : s.finishedAt, template: imported ? null : s.template, name: imported ? s.name || null : null,
      feel: imported ? null : s.feel, workoutId: imported ? null : s.workoutId, source: imported ? s.source : "fartlek",
      layout: !imported && s.layout?.length ? JSON.stringify(s.layout.map(layoutRow)) : null,
    }).returning({ id: t.gymSessions.id }).get();
    const values = s.entries.flatMap((e, position) => e.sets.map((x, setIndex) => ({
      userId, sessionId: row.id, position, setIndex, exercise: e.exercise.trim(), slot: e.slot, kind: x.kind,
      kg: x.kg, reps: x.reps == null ? null : Math.round(x.reps), seconds: x.seconds == null ? null : Math.round(x.seconds),
      note: setIndex === 0 ? e.note?.trim() || null : null,
    })));
    for (let i = 0; i < values.length; i += 200) tx.insert(t.gymSets).values(values.slice(i, i + 200)).run();
    return { id: row.id, created: true };
  });
}

export function listSessions(db: Db, userId: number, opts: { limit?: number; from?: ISODate } = {}): GymSummary[] {
  const where = opts.from ? and(eq(t.gymSessions.userId, userId), gte(t.gymSessions.date, opts.from)) : eq(t.gymSessions.userId, userId);
  const rows = db.select().from(t.gymSessions).where(where).orderBy(desc(t.gymSessions.date), desc(t.gymSessions.id)).limit(opts.limit ?? 50).all();
  const sets = setsFor(db, userId, rows.map((r) => r.id));
  const garmin = rows.length ? garminOf(db, userId, rows.at(-1)!.date, rows[0].date) : new Map<number, string>();
  return rows.map((r) => ({ ...summary(r, entriesOf(sets.filter((x) => x.sessionId === r.id))), activityId: garmin.get(r.id) ?? null }));
}

/** Logged session id → the Garmin gym activity it is the same session as, for sessions in [from, to]. */
function garminOf(db: Db, userId: number, from: ISODate, to: ISODate): Map<number, string> {
  return gymLinks(db, userId, from, to, repo.listActivities(db, userId, { from, to })).activityOf;
}

export function getSession(db: Db, userId: number, id: number): GymSessionFull | null {
  const s = db.select().from(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), eq(t.gymSessions.id, id))).get();
  if (!s) return null;
  const entries = entriesOf(setsFor(db, userId, [id]));
  const layout = s.layout ? parseLayout(s.layout) : [];
  return { ...summary(s, entries), activityId: garminOf(db, userId, s.date, s.date).get(s.id) ?? null, feel: (s.feel as JointFeel | null) ?? null, startedAt: s.startedAt, finishedAt: s.finishedAt, entries, layout: layout.length ? layout : null };
}

export function deleteSession(db: Db, userId: number, id: number): void {
  db.delete(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), eq(t.gymSessions.id, id))).run();
}

/** Logged gym sessions in [from, to], for the plan (shared/gymlink.ts). */
export function gymRefs(db: Db, userId: number, from: ISODate, to: ISODate): GymSessionRef[] {
  return db.select().from(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), gte(t.gymSessions.date, from), lte(t.gymSessions.date, to))).all()
    .map((s) => ({ id: s.id, date: s.date, startedAt: s.startedAt, finishedAt: s.finishedAt, workoutId: s.workoutId, name: s.name ?? "Gym" }));
}

/** Logged gym sessions tied to Garmin's activities in [from, to], with stand-ins for those Garmin hasn't got. */
export function gymLinks(db: Db, userId: number, from: ISODate, to: ISODate, activities: Activity[]): GymLinks {
  const tz = repo.getSettings(db, userId).timezone;
  return linkGym(gymRefs(db, userId, from, to), activities, (ms) => localTimeIn(tz, ms));
}

/** The logged session that is the same as a Garmin gym activity, if any. */
export function gymSessionForActivity(db: Db, userId: number, a: Activity): GymSessionFull | null {
  if (!isStrengthType(a.typeKey)) return null;
  const day = repo.listActivities(db, userId, { from: a.date, to: a.date });
  const id = gymLinks(db, userId, a.date, a.date, day).sessionOf.get(a.id);
  return id == null ? null : getSession(db, userId, id);
}
