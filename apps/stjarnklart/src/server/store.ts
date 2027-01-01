import { and, eq } from "drizzle-orm";
import { DEFAULT_PREFS, type Find, type Prefs } from "../shared/api";
import { EVENT_KINDS } from "../shared/events";
import type { Spot } from "../shared/spots";
import { itemOf } from "../shared/items";
import type { Db } from "./db";
import { finds, prefs, spots } from "./db/schema";

export function createStore(db: Db) {
  const row = (userId: number) => db.select().from(prefs).where(eq(prefs.userId, userId)).get();
  const getPrefs = (userId: number): Prefs => { const r = row(userId); return r ? { place: r.place, latest: r.latest, events: r.events === null ? [...EVENT_KINDS] : EVENT_KINDS.filter((k) => r.events!.split(",").includes(k)) } : DEFAULT_PREFS; };
  const write = (userId: number, { events, ...rest }: Partial<Prefs> & { toldOn?: string }) => {
    const v = { ...rest, ...(events && { events: events.join(",") }) }, { place, latest } = getPrefs(userId);
    db.insert(prefs).values({ userId, place, latest, ...v }).onConflictDoUpdate({ target: prefs.userId, set: v }).run();
  };
  return {
    /** What an older or newer version called something else is left out, not lost. */
    finds: (userId: number): Find[] => db.select().from(finds).where(eq(finds.userId, userId)).all().filter((f) => itemOf(f.itemId)).map((f) => ({ id: f.itemId, date: f.date, place: f.place, note: f.note })),
    save: (userId: number, { id, ...f }: Find, now: number) => {
      db.insert(finds).values({ userId, itemId: id, ...f, createdAt: now }).onConflictDoUpdate({ target: [finds.userId, finds.itemId], set: f }).run();
    },
    remove: (userId: number, id: string) => { db.delete(finds).where(and(eq(finds.userId, userId), eq(finds.itemId, id))).run(); },
    spots: (userId: number): Spot[] => db.select({ id: spots.id, name: spots.name, lat: spots.lat, lon: spots.lon }).from(spots).where(eq(spots.userId, userId)).orderBy(spots.createdAt).all(),
    /** False when the id is somebody else's. */
    saveSpot: (userId: number, { id, ...s }: Spot, now: number): boolean => {
      const owner = db.select({ userId: spots.userId }).from(spots).where(eq(spots.id, id)).get();
      if (owner && owner.userId !== userId) return false;
      db.insert(spots).values({ id, userId, ...s, createdAt: now }).onConflictDoUpdate({ target: spots.id, set: s }).run();
      return true;
    },
    removeSpot: (userId: number, id: string) => { db.delete(spots).where(and(eq(spots.userId, userId), eq(spots.id, id))).run(); },
    prefs: getPrefs,
    setPrefs: (userId: number, patch: Partial<Prefs>) => { if (Object.keys(patch).length) write(userId, patch); return getPrefs(userId); },
    toldOn: (userId: number) => row(userId)?.toldOn ?? null,
    setTold: (userId: number, night: string) => write(userId, { toldOn: night }),
  };
}
export type Store = ReturnType<typeof createStore>;
