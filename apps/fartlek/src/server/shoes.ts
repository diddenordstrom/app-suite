import { randomUUID } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import type { ShoeIn } from "../shared/wrapped";

/*
 * The runner's own shoes (docs/decisions/fartlek-manual-shoes.md). Garmin's personal API has no gear, so a pair is
 * added by hand and picked per run. A manual pair is given the km it has today; from that day on the runs picked for it
 * (dated on or after `firstUsed`, the day the km were given) are added, so runs from before can't be counted twice.
 * Pairs a source synced (intervals.icu) are listed with the km the source gave and can't be linked to runs.
 */

export const MAX_SHOES = 30;
const MANUAL = "manual";

export interface ShoeRow {
  id: string;
  /** "manual" pairs can be edited and linked to runs; the others come from a sync and are read-only. */
  source: string;
  name: string;
  model: string | null;
  /** Total km on the pair: the km it was given plus the runs picked for it since, for a manual pair. */
  km: number;
  /** Manual pairs: the day the km were given, which is where the counting of runs starts. */
  since: string | null;
  limitKm: number | null;
  retired: boolean;
  isDefault: boolean;
  runs: number;
  lastUsed: string | null;
}

/** Km and run count per manual pair, from the runs linked to it on or after the day its km were given. */
function linked(db: Db, userId: number) {
  const rows = db.select({
    shoeId: t.activityShoes.shoeId,
    m: sql<number>`coalesce(sum(${t.activities.distanceM}), 0)`,
    n: sql<number>`count(*)`,
    last: sql<string | null>`max(${t.activities.date})`,
  }).from(t.activityShoes)
    .innerJoin(t.activities, and(eq(t.activities.userId, t.activityShoes.userId), eq(t.activities.id, t.activityShoes.activityId)))
    .innerJoin(t.shoes, and(eq(t.shoes.userId, t.activityShoes.userId), eq(t.shoes.id, t.activityShoes.shoeId)))
    .where(and(eq(t.activityShoes.userId, userId), sql`${t.activities.date} >= coalesce(${t.shoes.firstUsed}, '')`))
    .groupBy(t.activityShoes.shoeId).all();
  return new Map(rows.map((r) => [r.shoeId, r]));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function listShoes(db: Db, userId: number): ShoeRow[] {
  const use = linked(db, userId);
  return db.select().from(t.shoes).where(eq(t.shoes.userId, userId)).all().map((s): ShoeRow => {
    const u = use.get(s.id);
    const manual = s.source === MANUAL;
    return {
      id: s.id, source: s.source, name: s.name, model: s.model,
      km: r1((s.distanceM + (manual ? u?.m ?? 0 : 0)) / 1000),
      since: manual ? s.firstUsed : null,
      limitKm: s.limitM && s.limitM > 0 ? Math.round(s.limitM / 1000) : null,
      retired: s.retired, isDefault: s.isDefault,
      runs: manual ? u?.n ?? 0 : 0,
      lastUsed: manual ? u?.last ?? null : null,
    };
  }).sort((a, b) => Number(a.retired) - Number(b.retired) || b.km - a.km || a.name.localeCompare(b.name));
}

/** The pairs as Wrapped's shoe card reads them: manual pairs with the km of their linked runs added. */
export function shoeIns(db: Db, userId: number): ShoeIn[] {
  const use = linked(db, userId);
  return db.select().from(t.shoes).where(eq(t.shoes.userId, userId)).all().map((s): ShoeIn => ({
    name: s.name, model: s.model,
    distanceM: s.distanceM + (s.source === MANUAL ? use.get(s.id)?.m ?? 0 : 0),
    limitM: s.limitM, firstUsed: s.firstUsed, retired: s.retired,
  }));
}

/** `km` is what the pair had before today when added (runs from `today` on are added); when edited it is the total the runner wants the pair to show. */
export interface KmEstimate {
  /** Km of the runs dated from the first-use day up to yesterday: today's runs are added on top of the pair, so they are left out. */
  km: number;
  runs: number;
  /** The day of the oldest run Fartlek has; when it is after the first-use day the estimate is a floor. */
  firstRun: string | null;
}

/** "I've used them since …": adds up the runner's runs from that day, as a suggestion for a pair's km (all runs, in whatever pair). */
export function estimateKm(db: Db, userId: number, from: string, today: string): KmEstimate {
  const row = db.select({
    m: sql<number>`coalesce(sum(${t.activities.distanceM}), 0)`,
    n: sql<number>`count(*)`,
  }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true), sql`${t.activities.date} >= ${from}`, sql`${t.activities.date} < ${today}`)).get();
  const first = db.select({ d: sql<string | null>`min(${t.activities.date})` }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true))).get();
  return { km: Math.round((row?.m ?? 0) / 100) / 10, runs: row?.n ?? 0, firstRun: first?.d ?? null };
}

export interface ShoeInput { name: string; model: string | null; km: number; limitKm: number | null; retired: boolean; isDefault: boolean }

function clearDefault(db: Db, userId: number, except?: string) {
  const where = and(eq(t.shoes.userId, userId), eq(t.shoes.source, MANUAL), eq(t.shoes.isDefault, true), except ? ne(t.shoes.id, except) : undefined);
  db.update(t.shoes).set({ isDefault: false }).where(where).run();
}

export function createShoe(db: Db, userId: number, v: ShoeInput, today: string): string {
  const id = `${MANUAL}:${randomUUID()}`;
  db.transaction((tx) => {
    if (v.isDefault && !v.retired) clearDefault(tx as unknown as Db, userId);
    tx.insert(t.shoes).values({
      userId, id, source: MANUAL, name: v.name, model: v.model, distanceM: v.km * 1000, limitM: v.limitKm ? v.limitKm * 1000 : null,
      firstUsed: today, retired: v.retired, fetchedAt: Date.now(), isDefault: v.isDefault && !v.retired,
    }).run();
  });
  return id;
}

/** Update a manual pair; false when there is none by that id. */
export function updateShoe(db: Db, userId: number, id: string, v: ShoeInput): boolean {
  const own = and(eq(t.shoes.userId, userId), eq(t.shoes.id, id), eq(t.shoes.source, MANUAL));
  const cur = listShoes(db, userId).find((s) => s.id === id && s.source === MANUAL);
  if (!cur) return false;
  // The form shows the pair's total; typing another one changes the starting km so the total comes out as typed. The day the runs count from stays.
  const adjust = Math.abs(v.km - cur.km) >= 0.05
    ? { distanceM: Math.max(0, v.km * 1000 - (linked(db, userId).get(id)?.m ?? 0)) }
    : {};
  db.transaction((tx) => {
    if (v.isDefault && !v.retired) clearDefault(tx as unknown as Db, userId, id);
    tx.update(t.shoes).set({ ...adjust, name: v.name, model: v.model, limitM: v.limitKm ? v.limitKm * 1000 : null, retired: v.retired, isDefault: v.isDefault && !v.retired }).where(own).run();
  });
  return true;
}

/** Delete a manual pair and the links to it; the runs stay. False when there is none by that id. */
export function deleteShoe(db: Db, userId: number, id: string): boolean {
  const own = and(eq(t.shoes.userId, userId), eq(t.shoes.id, id), eq(t.shoes.source, MANUAL));
  if (!db.select({ id: t.shoes.id }).from(t.shoes).where(own).get()) return false;
  db.transaction((tx) => {
    tx.delete(t.activityShoes).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.shoeId, id))).run();
    tx.delete(t.shoes).where(own).run();
  });
  return true;
}

/** The pair a run was done in, or null. */
export function shoeOfRun(db: Db, userId: number, activityId: string): string | null {
  return db.select({ id: t.activityShoes.shoeId }).from(t.activityShoes)
    .where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, activityId))).get()?.id ?? null;
}

/**
 * What a run's page shows for shoes: the pair it was done in and the pairs to choose from, with their km. The choices are
 * the runner's own pairs that are not retired, plus the run's own pair when it has been retired since, so it still shows.
 */
export function runShoeChoice(db: Db, userId: number, activityId: string): { id: string | null; options: { id: string; name: string; km: number }[] } {
  const id = shoeOfRun(db, userId, activityId);
  const options = listShoes(db, userId).filter((s) => s.source === MANUAL && (!s.retired || s.id === id)).map((s) => ({ id: s.id, name: s.name, km: s.km }));
  return { id, options };
}

/** Pick the pair for a run, or null to clear it. False when the pair isn't one of the runner's manual pairs. */
export function setRunShoe(db: Db, userId: number, activityId: string, shoeId: string | null): boolean {
  if (shoeId == null) {
    db.delete(t.activityShoes).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, activityId))).run();
    return true;
  }
  if (!db.select({ id: t.shoes.id }).from(t.shoes).where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, shoeId), eq(t.shoes.source, MANUAL))).get()) return false;
  db.insert(t.activityShoes).values({ userId, activityId, shoeId })
    .onConflictDoUpdate({ target: [t.activityShoes.userId, t.activityShoes.activityId], set: { shoeId } }).run();
  return true;
}

/** A run that just came in gets the runner's default pair, if there is one and the run has none. */
export function applyDefaultShoe(db: Db, userId: number, activityId: string) {
  const def = db.select({ id: t.shoes.id }).from(t.shoes)
    .where(and(eq(t.shoes.userId, userId), eq(t.shoes.source, MANUAL), eq(t.shoes.isDefault, true), eq(t.shoes.retired, false))).get();
  if (!def) return;
  db.insert(t.activityShoes).values({ userId, activityId, shoeId: def.id }).onConflictDoNothing().run();
}
