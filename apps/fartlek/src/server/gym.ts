import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { addDays, localTimeIn, weekStartOf, type ISODate } from "../shared/dates";
import { checkRoutine, chooseTemplate, gymGaps, startEntries, latestByExercise, taperRace, volume, workSetCount, type GymDay, type GymRoutine, type RoutineTag, type GymEntry, type GymSessionFull, type GymSessionInput, type GymSummary, type JointFeel, type LastTime, type LayoutEntry, type SetAmount, type SetKind, type TemplateLayout } from "../shared/gymplan";
import { customId, EXERCISES, exercise, ownToExercise, type Exercise, type Load, type OwnExercise, type Pattern, type TemplateId } from "../shared/gym";
import { gymStats, type GymStats } from "../shared/gymstats";
import { KEY_TYPES } from "../shared/types";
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

const summary = (s: SessionRow, entries: GymEntry[], routineNames?: Map<number, string>): GymSummary => ({
  id: s.id, date: s.date, template: (s.template as TemplateId | null) ?? null, name: s.name, source: s.source,
  exercises: entries.map((e) => e.exercise), sets: workSetCount(entries), volume: Math.round(volume(entries)),
  routineId: s.routineId ?? null, routineName: s.routineId != null ? routineNames?.get(s.routineId) ?? null : null,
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
  const todays = sessions.filter((s) => s.date === date);
  const sets = setsFor(db, userId, todays.map((s) => s.id));
  const from = addDays(date, -27);
  // Garmin gym activities with no session logged in Fartlek are sessions done too; one with a logged session is that session.
  const activities = repo.listActivities(db, userId, { from, to: date });
  const links = gymLinks(db, userId, from, date, activities);
  const garminOnly = activities.filter((a) => isStrengthType(a.typeKey) && !links.sessionOf.has(a.id));
  // The latest session before today; one known only from Garmin counts as full body (it may have loaded the legs).
  const previous = sessions.find((s) => s.date < date && s.template);
  const garminBefore = garminOnly.filter((a) => a.date < date).reduce<string | null>((m, a) => (m == null || a.date > m ? a.date : m), null);
  const lastTemplate: TemplateId | null = garminBefore && (!previous || garminBefore > previous.date) ? "F" : (previous?.template as TemplateId | undefined) ?? null;
  const doneDays = new Set([...sessions.filter((s) => s.date >= from).map((s) => s.date), ...garminOnly.map((a) => a.date)]);
  const plannedDays = new Set(workouts.filter((w) => w.type === "strength" && w.date >= from && w.date <= date && w.status !== "dropped").map((w) => w.date));
  const weekFrom = weekStartOf(date, repo.getSettings(db, userId).weekStart);
  const perWeek = workouts.filter((w) => w.type === "strength" && w.status !== "dropped" && w.date >= weekFrom && w.date <= addDays(weekFrom, 6)).length;
  const doneThisWeek = [...doneDays].filter((d) => d >= weekFrom && d < date).length;
  const routines = listRoutines(db, userId);
  const routineNames = new Map(routines.map((r) => [r.id, r.name]));
  const layouts: Partial<Record<TemplateId, TemplateLayout>> = {};
  for (const s of sessions) {
    const id = s.template as TemplateId | null;
    if (!id || layouts[id] || !s.layout) continue;
    const entries = parseLayout(s.layout);
    if (entries.length) layouts[id] = { date: s.date, entries };
  }
  const tomorrow = workouts.find((w) => w.date === addDays(date, 1) && w.status !== "dropped" && KEY_TYPES.includes(w.type));
  const taper = taperRace(date, repo.listRunRaces(db, userId));
  const own = listOwnExercises(db, userId);
  const suggested = chooseTemplate(date, workouts.filter((w) => w.date > date), lastTemplate, perWeek, doneThisWeek, taper);
  // Gaps (missed patterns) only when Fartlek knows what was trained: a Garmin-only session in the week hides them.
  const ownPattern = new Map(own.map((o) => [customId(o.name), o.pattern]));
  const patternOf = (id: string): Pattern | null => ownPattern.get(id) ?? (EXERCISES.some((e) => e.id === id) ? exercise(id).pattern : null);
  const covered = startEntries(suggested.id, layouts).entries.map((e) => e.slot ?? patternOf(e.exercise)).filter((p): p is Pattern => p != null);
  const gaps = garminOnly.some((a) => a.date >= addDays(date, -6)) ? [] : gymGaps(date, workSetRefs(db, userId), covered, !taper && !tomorrow, patternOf);
  return {
    date, planned, layouts,
    routines,
    own, gaps,
    keyTomorrow: tomorrow?.type ?? null,
    taper,
    garmin: garminOnly.filter((a) => a.date === date).map((a) => ({ id: a.id, name: a.name, durationS: a.durationS })),
    suggested,
    last: lastTimes(db, userId),
    logged: todays.map((s) => summary(s, entriesOf(sets.filter((x) => x.sessionId === s.id)), routineNames)),
    recent: { done: doneDays.size, planned: Math.max(plannedDays.size, doneDays.size) },
  };
}

/** Every work set with its session's date and slot, for the gaps. */
function workSetRefs(db: Db, userId: number): { date: ISODate; exercise: string; slot: Pattern | null }[] {
  return db.select({ date: t.gymSessions.date, exercise: t.gymSets.exercise, slot: t.gymSets.slot })
    .from(t.gymSets).innerJoin(t.gymSessions, eq(t.gymSets.sessionId, t.gymSessions.id))
    .where(and(eq(t.gymSets.userId, userId), eq(t.gymSets.kind, "work"))).all()
    .map((r) => ({ date: r.date, exercise: r.exercise, slot: (r.slot as Pattern | null) ?? null }));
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
      routineId: imported ? null : ownRoutine(tx, userId, s.routineId),
    }).returning({ id: t.gymSessions.id }).get();
    // Like a template, a routine becomes what its last finished session was.
    if (!imported && s.routineId != null && s.layout?.length && ownRoutine(tx, userId, s.routineId) != null) {
      tx.update(t.gymRoutines).set({ layout: JSON.stringify(s.layout.map(layoutRow)), updatedAt: Date.now() })
        .where(and(eq(t.gymRoutines.userId, userId), eq(t.gymRoutines.id, s.routineId))).run();
    }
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
  const names = routineNames(db, userId);
  return rows.map((r) => ({ ...summary(r, entriesOf(sets.filter((x) => x.sessionId === r.id)), names), activityId: garmin.get(r.id) ?? null }));
}

// --- The runner's own routines ---------------------------------------------------------------

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** `id` when it is one of the runner's routines, else null (a routine deleted meanwhile, or someone else's). */
function ownRoutine(db: Db | Tx, userId: number, id: number | null | undefined): number | null {
  if (id == null) return null;
  return db.select({ id: t.gymRoutines.id }).from(t.gymRoutines).where(and(eq(t.gymRoutines.userId, userId), eq(t.gymRoutines.id, id))).get()?.id ?? null;
}

function routineNames(db: Db, userId: number): Map<number, string> {
  return new Map(db.select({ id: t.gymRoutines.id, name: t.gymRoutines.name }).from(t.gymRoutines).where(eq(t.gymRoutines.userId, userId)).all().map((r) => [r.id, r.name]));
}

const routineOf = (r: typeof t.gymRoutines.$inferSelect): GymRoutine => ({ id: r.id, name: r.name, tag: r.tag as RoutineTag, entries: parseLayout(r.layout), updatedAt: r.updatedAt });

export function listRoutines(db: Db, userId: number): GymRoutine[] {
  return db.select().from(t.gymRoutines).where(eq(t.gymRoutines.userId, userId)).orderBy(desc(t.gymRoutines.updatedAt)).all().map(routineOf);
}

/** At most this many routines per runner; plenty, and keeps a runaway client from filling the database. */
export const MAX_ROUTINES = 50;

/** Creates a routine, or changes one (name, tag and layout, each when given). Returns the routine, or the errors. */
export function saveRoutine(db: Db, userId: number, id: number | null, x: Record<string, unknown>): GymRoutine | { errors: string[] } {
  const errors = checkRoutine(x, id == null);
  if (errors.length) return { errors };
  const set: Partial<typeof t.gymRoutines.$inferInsert> = { updatedAt: Date.now() };
  if (typeof x.name === "string") set.name = x.name.trim();
  if (x.tag !== undefined) set.tag = x.tag as RoutineTag;
  if (x.entries !== undefined) set.layout = JSON.stringify((x.entries as LayoutEntry[]).map(layoutRow));
  if (id == null) {
    const n = db.select({ id: t.gymRoutines.id }).from(t.gymRoutines).where(eq(t.gymRoutines.userId, userId)).all().length;
    if (n >= MAX_ROUTINES) return { errors: [`at most ${MAX_ROUTINES} routines`] };
    return routineOf(db.insert(t.gymRoutines).values({ userId, name: set.name!, tag: set.tag ?? "other", layout: set.layout!, updatedAt: set.updatedAt! }).returning().get());
  }
  const row = db.update(t.gymRoutines).set(set).where(and(eq(t.gymRoutines.userId, userId), eq(t.gymRoutines.id, id))).returning().get();
  return row ? routineOf(row) : { errors: ["not found"] };
}

export function deleteRoutine(db: Db, userId: number, id: number): void {
  db.transaction((tx) => {
    // Sessions on it keep their sets and lose the link (the column also does this on its own where SQLite enforces it).
    tx.update(t.gymSessions).set({ routineId: null }).where(and(eq(t.gymSessions.userId, userId), eq(t.gymSessions.routineId, id))).run();
    tx.delete(t.gymRoutines).where(and(eq(t.gymRoutines.userId, userId), eq(t.gymRoutines.id, id))).run();
  });
}

// --- The runner's own exercises --------------------------------------------------------------

export function listOwnExercises(db: Db, userId: number): OwnExercise[] {
  return db.select().from(t.gymExercises).where(eq(t.gymExercises.userId, userId)).orderBy(t.gymExercises.name).all()
    .map((r) => ({ name: r.name, load: r.load as Load, pattern: r.pattern as Pattern, step: r.step }));
}

/** Describes an own exercise; one with the same name is replaced, so its history (`x:<name>`) stays with it. */
export function saveOwnExercise(db: Db, userId: number, o: OwnExercise): OwnExercise {
  db.insert(t.gymExercises).values({ userId, ...o })
    .onConflictDoUpdate({ target: [t.gymExercises.userId, t.gymExercises.name], set: { load: o.load, pattern: o.pattern, step: o.step } }).run();
  return o;
}

export function deleteOwnExercise(db: Db, userId: number, name: string): void {
  db.delete(t.gymExercises).where(and(eq(t.gymExercises.userId, userId), eq(t.gymExercises.name, name))).run();
}

/** `exercise()` for one runner on the server: the catalogue, then their own descriptions, then the kg stand-in. */
export function exerciseLookup(db: Db, userId: number): (id: string) => Exercise {
  const own = new Map(listOwnExercises(db, userId).map((o) => [customId(o.name), ownToExercise(o)]));
  const known = new Set(EXERCISES.map((e) => e.id));
  return (id) => (known.has(id) ? exercise(id) : own.get(id) ?? exercise(id));
}

// --- Statistics ------------------------------------------------------------------------------

/** Gym statistics for the `weeks` weeks up to `to` (shared/gymstats.ts). */
export function gymStatsFor(db: Db, userId: number, to: ISODate, weeks: number): GymStats {
  const settings = repo.getSettings(db, userId);
  const from = addDays(to, -7 * weeks - 7);
  const rows = db.select().from(t.gymSessions).where(and(eq(t.gymSessions.userId, userId), gte(t.gymSessions.date, from), lte(t.gymSessions.date, to))).all();
  const sets = setsFor(db, userId, rows.map((r) => r.id));
  const sessions = rows.map((r) => ({ id: r.id, date: r.date, startedAt: r.startedAt, finishedAt: r.finishedAt, entries: entriesOf(sets.filter((x) => x.sessionId === r.id)) }));
  const own = new Map(listOwnExercises(db, userId).map((o) => [customId(o.name), ownToExercise(o)]));
  return gymStats(sessions, repo.listWorkouts(db, userId, from, addDays(to, 1)), to, weeks, settings.weekStart, exerciseLookup(db, userId), (id) => own.get(id) ?? null);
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
  return { ...summary(s, entries, routineNames(db, userId)), activityId: garminOf(db, userId, s.date, s.date).get(s.id) ?? null, feel: (s.feel as JointFeel | null) ?? null, startedAt: s.startedAt, finishedAt: s.finishedAt, entries, layout: layout.length ? layout : null };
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
