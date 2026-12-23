import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import { getActivity, getSettings, listActivities, toActivity } from "./repo";
import type { ISODate } from "../shared/dates";
import { GEAR_SPORTS, gearSportOf, gearSportsOn, gearUse, isSingle, KIND_SPORTS, KIND_UNIT, toUnit, UNIT_SIZE, type ActivityGear, type GearKind, type GearOption, type GearRow, type GearSport, type GearUnit } from "../shared/gear";
import type { Activity } from "../shared/types";
import type { ShoeIn } from "../shared/wrapped";

/*
 * The runner's equipment (docs/decisions/fartlek-equipment.md), in the tables that first held only shoes. A thing is given the amount
 * it has today; from that day on (`firstUsed`) the sessions it is on are added, so none from before is counted twice.
 * A part sits on a bike and comes along on the bike's sessions: each gets a row of its own in `activity_shoes`, with the bike in
 * `via`, so what a chain has done stays with it when it is replaced or moved to another bike.
 * Shoes a source synced (intervals.icu) are listed with the km the source gave and can't be picked.
 */

export const MAX_GEAR = 100;
const MANUAL = "manual";
type Row = typeof t.shoes.$inferSelect;
type Tx = Pick<Db, "select" | "insert" | "update" | "delete">;

const readSports = (s: string): GearSport[] => GEAR_SPORTS.filter((x) => s.split(",").includes(x));
const rowsOf = (db: Tx, userId: number) => db.select().from(t.shoes).where(eq(t.shoes.userId, userId)).all();
const manualRow = (db: Tx, userId: number, id: string) => db.select().from(t.shoes).where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, id), eq(t.shoes.source, MANUAL))).get() ?? null;
const linksOf = (userId: number, activityId: string) => and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.activityId, activityId));

interface Use { sum: number; n: number; last: string | null }

/** What the sessions since each thing's first day have put on it, in metres, seconds or sessions. */
function used(db: Db, userId: number, rows: Row[]): Map<string, Use> {
  const res = new Map<string, Use>();
  const links = db.select({ gearId: t.activityShoes.shoeId, activity: t.activities }).from(t.activityShoes)
    .innerJoin(t.activities, and(eq(t.activities.userId, t.activityShoes.userId), eq(t.activities.id, t.activityShoes.activityId)))
    .where(eq(t.activityShoes.userId, userId)).all();
  if (!links.length) return res;
  // With swimrun picked, one that is listed both whole and leg by leg counts once and may take its legs from the parts (repo.ts `dropParts`).
  const whole = getSettings(db, userId).sports.includes("swimrun") ? new Map(listActivities(db, userId).map((a) => [a.id, a])) : null;
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const l of links) {
    const g = byId.get(l.gearId), a = whole ? whole.get(l.activity.id) : toActivity(l.activity);
    if (!g || !a || a.date < (g.firstUsed ?? "")) continue;
    const u = res.get(g.id) ?? { sum: 0, n: 0, last: null };
    res.set(g.id, { sum: u.sum + (gearUse(a, g) ?? 0), n: u.n + 1, last: u.last && u.last > a.date ? u.last : a.date });
  }
  return res;
}

export function listGear(db: Db, userId: number): GearRow[] {
  const rows = rowsOf(db, userId), use = used(db, userId, rows);
  return rows.map((g): GearRow => {
    const manual = g.source === MANUAL, u = manual ? use.get(g.id) : undefined;
    return {
      id: g.id, source: g.source, kind: g.kind, unit: g.unit, name: g.name, model: g.model,
      amount: toUnit(g.distanceM + (u?.sum ?? 0), g.unit), limit: g.limitM && g.limitM > 0 ? toUnit(g.limitM, g.unit) : null,
      since: manual ? g.firstUsed : null, retired: g.retired, defaultFor: readSports(g.defaultSports), hostId: g.hostId,
      sessions: u?.n ?? 0, lastUsed: u?.last ?? null,
    };
  }).sort((a, b) => Number(a.retired) - Number(b.retired) || b.amount - a.amount || a.name.localeCompare(b.name));
}

/** The shoes as Wrapped's card reads them: manual pairs with the km of their sessions added. */
export function shoeIns(db: Db, userId: number): ShoeIn[] {
  const rows = rowsOf(db, userId).filter((g) => g.kind === "shoes"), use = used(db, userId, rows);
  return rows.map((g): ShoeIn => ({
    name: g.name, model: g.model, distanceM: g.distanceM + (g.source === MANUAL ? use.get(g.id)?.sum ?? 0 : 0),
    limitM: g.limitM, firstUsed: g.firstUsed, retired: g.retired,
  }));
}

export interface GearEstimate {
  /** From the first-use day up to yesterday, in the kind's unit: today's sessions are added on top of the thing, so they are left out. */
  amount: number;
  sessions: number;
  /** The day of the oldest session of the sport; when it is after the first-use day the estimate is a floor. */
  first: string | null;
}

/** "I've used them since …": adds up the sessions of the kind's own sport from that day, whatever was used on them, as a suggestion. */
export function estimateGear(db: Db, userId: number, kind: Exclude<GearKind, "other">, from: ISODate, today: ISODate): GearEstimate {
  const unit = KIND_UNIT[kind]!, sport = KIND_SPORTS[kind][0];
  const all = listActivities(db, userId).filter((a) => gearSportOf(a) === sport);
  const since = all.filter((a) => a.date >= from && a.date < today);
  return {
    amount: toUnit(since.reduce((n, a) => n + (gearUse(a, { kind, unit }) ?? 0), 0), unit), sessions: since.length,
    first: all.reduce<string | null>((d, a) => (d && d < a.date ? d : a.date), null),
  };
}

export interface GearInput { name: string; model: string | null; amount: number; limit: number | null; retired: boolean; defaultFor: GearSport[]; hostId: string | null }

/** What can be stored of what was sent: a part has no defaults of its own, and a kind only its own sports. Null when the bike isn't the runner's. */
function clean(db: Tx, userId: number, kind: GearKind, v: GearInput): { hostId: string | null; defaultSports: string } | null {
  if (v.hostId && (kind !== "other" || manualRow(db, userId, v.hostId)?.kind !== "bike")) return null;
  const sports = v.retired || v.hostId ? [] : KIND_SPORTS[kind].filter((s) => v.defaultFor.includes(s));
  return { hostId: v.hostId, defaultSports: sports.join(",") };
}

/** One pair of shoes, goggles or bike per sport is the default: a new one takes the sport from the one that had it. */
function takeDefaults(tx: Tx, userId: number, id: string, kind: GearKind, sports: string) {
  if (!isSingle(kind) || !sports) return;
  const taken = readSports(sports);
  for (const g of rowsOf(tx, userId)) {
    if (g.id === id || g.kind !== kind || g.source !== MANUAL || !readSports(g.defaultSports).some((s) => taken.includes(s))) continue;
    tx.update(t.shoes).set({ defaultSports: readSports(g.defaultSports).filter((s) => !taken.includes(s)).join(",") }).where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, g.id))).run();
  }
}

/** Add a thing; its id, or null when it can't sit where it was put. */
export function createGear(db: Db, userId: number, kind: GearKind, unit: GearUnit, v: GearInput, today: ISODate): string | null {
  const c = clean(db, userId, kind, v);
  if (!c) return null;
  const id = `${MANUAL}:${randomUUID()}`, u = KIND_UNIT[kind] ?? unit;
  db.transaction((tx) => {
    takeDefaults(tx, userId, id, kind, c.defaultSports);
    tx.insert(t.shoes).values({
      userId, id, source: MANUAL, kind, unit: u, name: v.name, model: v.model, distanceM: v.amount * UNIT_SIZE[u], limitM: v.limit ? v.limit * UNIT_SIZE[u] : null,
      firstUsed: today, retired: v.retired, fetchedAt: Date.now(), ...c,
    }).run();
    // The amount is from before today, so a ride already done today on the bike is the part's too.
    if (!c.hostId || v.retired) return;
    const rides = tx.select({ id: t.activityShoes.activityId, date: t.activities.date }).from(t.activityShoes)
      .innerJoin(t.activities, and(eq(t.activities.userId, t.activityShoes.userId), eq(t.activities.id, t.activityShoes.activityId)))
      .where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.shoeId, c.hostId))).all();
    for (const r of rides) if (r.date >= today) tx.insert(t.activityShoes).values({ userId, activityId: r.id, shoeId: id, via: c.hostId }).onConflictDoNothing().run();
  });
  return id;
}

/** Update a thing; its kind and unit stay. A part put on another bike follows that one from now on and keeps what it has done. */
export function updateGear(db: Db, userId: number, id: string, v: GearInput): "ok" | "missing" | "host" {
  const cur = manualRow(db, userId, id);
  if (!cur) return "missing";
  const c = clean(db, userId, cur.kind, v);
  if (!c) return "host";
  const use = used(db, userId, [cur]).get(id)?.sum ?? 0;
  // The form shows the total; typing another one changes the starting amount so the total comes out as typed. The day counting starts stays.
  const adjust = Math.abs(v.amount - toUnit(cur.distanceM + use, cur.unit)) >= 0.05 ? { distanceM: Math.max(0, v.amount * UNIT_SIZE[cur.unit] - use) } : {};
  db.transaction((tx) => {
    takeDefaults(tx, userId, id, cur.kind, c.defaultSports);
    tx.update(t.shoes).set({ ...adjust, ...c, name: v.name, model: v.model, limitM: v.limit ? v.limit * UNIT_SIZE[cur.unit] : null, retired: v.retired })
      .where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, id))).run();
  });
  return "ok";
}

/** A worn part makes way for a new one of the same sort on the same bike: the old is retired with what it has done, the new starts at 0. Null when it is no part in use. */
export function replacePart(db: Db, userId: number, id: string, today: ISODate): string | null {
  const old = manualRow(db, userId, id);
  if (!old?.hostId || old.retired) return null;
  const next = `${MANUAL}:${randomUUID()}`;
  db.transaction((tx) => {
    tx.update(t.shoes).set({ retired: true }).where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, id))).run();
    tx.insert(t.shoes).values({ ...old, id: next, distanceM: 0, firstUsed: today, fetchedAt: Date.now() }).run();
  });
  return next;
}

/** Delete a thing and take it off its sessions, which stay. A bike's parts stay too, as things of their own. */
export function deleteGear(db: Db, userId: number, id: string): boolean {
  if (!manualRow(db, userId, id)) return false;
  db.transaction((tx) => {
    tx.delete(t.activityShoes).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.shoeId, id))).run();
    tx.update(t.activityShoes).set({ via: null }).where(and(eq(t.activityShoes.userId, userId), eq(t.activityShoes.via, id))).run();
    tx.update(t.shoes).set({ hostId: null }).where(and(eq(t.shoes.userId, userId), eq(t.shoes.hostId, id))).run();
    tx.delete(t.shoes).where(and(eq(t.shoes.userId, userId), eq(t.shoes.id, id))).run();
  });
  return true;
}

/**
 * What a session's page shows: what was used on it, with what the session added, and what there is to choose from (the runner's own
 * things for the sport that are not retired and sit on no bike). Null for a session of a sport that isn't on.
 */
export function gearOfActivity(db: Db, userId: number, a: Activity): ActivityGear | null {
  const sport = gearSportOf(a);
  if (!sport || !gearSportsOn(getSettings(db, userId).sports).includes(sport)) return null;
  const all = listGear(db, userId).filter((g) => g.source === MANUAL), byId = new Map(all.map((g) => [g.id, g]));
  const option = (g: GearRow): GearOption => ({ id: g.id, name: g.name, kind: g.kind, unit: g.unit, amount: g.amount });
  const on = db.select().from(t.activityShoes).where(linksOf(userId, a.id)).all().flatMap((l) => {
    const g = byId.get(l.shoeId);
    if (!g) return [];
    const before = a.date < (g.since ?? ""), n = before ? null : gearUse(a, g);
    return [{ ...option(g), via: l.via, before, added: n == null ? null : toUnit(n, g.unit) }];
  });
  const order = (k: GearKind) => ["shoes", "bike", "goggles", "other"].indexOf(k);
  on.sort((x, y) => Number(!!x.via) - Number(!!y.via) || order(x.kind) - order(y.kind) || x.name.localeCompare(y.name));
  return { sport, on, options: all.filter((g) => !g.retired && !g.hostId && KIND_SPORTS[g.kind].includes(sport)).map(option) };
}

/** Put a thing on a session. A bike brings the parts that sit on it, those in use since that day or earlier. */
function put(tx: Tx, userId: number, a: Pick<Activity, "id" | "date">, g: Row) {
  tx.insert(t.activityShoes).values({ userId, activityId: a.id, shoeId: g.id })
    .onConflictDoUpdate({ target: [t.activityShoes.userId, t.activityShoes.activityId, t.activityShoes.shoeId], set: { via: null } }).run();
  if (g.kind !== "bike") return;
  const parts = tx.select().from(t.shoes).where(and(eq(t.shoes.userId, userId), eq(t.shoes.hostId, g.id), eq(t.shoes.retired, false))).all();
  for (const p of parts) if ((p.firstUsed ?? "") <= a.date) tx.insert(t.activityShoes).values({ userId, activityId: a.id, shoeId: p.id, via: g.id }).onConflictDoNothing().run();
}

/** Take a thing off a session, a bike with the parts that came along with it. */
function take(tx: Tx, userId: number, activityId: string, id: string) {
  tx.delete(t.activityShoes).where(and(linksOf(userId, activityId), eq(t.activityShoes.shoeId, id), isNull(t.activityShoes.via))).run();
  tx.delete(t.activityShoes).where(and(linksOf(userId, activityId), eq(t.activityShoes.via, id))).run();
}

/** Change what a session was done with: `remove` goes and `add` comes, in place of another of its kind where there is one of each. False when `add` can't be used on it. */
export function setActivityGear(db: Db, userId: number, a: Activity, change: { add: string | null; remove: string | null }): boolean {
  const sport = gearSportOf(a), g = change.add ? manualRow(db, userId, change.add) : null;
  if (change.add && (!g || g.hostId || !sport || !KIND_SPORTS[g.kind].includes(sport))) return false;
  db.transaction((tx) => {
    if (change.remove) take(tx, userId, a.id, change.remove);
    if (!g) return;
    if (isSingle(g.kind)) {
      const same = tx.select({ id: t.activityShoes.shoeId }).from(t.activityShoes)
        .innerJoin(t.shoes, and(eq(t.shoes.userId, t.activityShoes.userId), eq(t.shoes.id, t.activityShoes.shoeId)))
        .where(and(linksOf(userId, a.id), eq(t.shoes.kind, g.kind))).all();
      for (const s of same) if (s.id !== g.id) take(tx, userId, a.id, s.id);
    }
    put(tx, userId, a, g);
  });
  return true;
}

/** A session that just came in gets what the runner has as default for its sport, unless something is on it already. */
export function applyDefaultGear(db: Db, userId: number, activityId: string) {
  const own = db.select().from(t.shoes).where(and(eq(t.shoes.userId, userId), eq(t.shoes.source, MANUAL), eq(t.shoes.retired, false))).all().filter((g) => g.defaultSports);
  if (!own.length) return;
  const a = getActivity(db, userId, activityId), sport = a && gearSportOf(a);
  if (!a || !sport || !gearSportsOn(getSettings(db, userId).sports).includes(sport)) return;
  if (db.select().from(t.activityShoes).where(linksOf(userId, activityId)).get()) return;
  db.transaction((tx) => { for (const g of own) if (readSports(g.defaultSports).includes(sport)) put(tx, userId, a, g); });
}
