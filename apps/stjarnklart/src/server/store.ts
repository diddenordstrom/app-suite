import { and, eq } from "drizzle-orm";
import { DEFAULT_PREFS, type Find, type Prefs } from "../shared/api";
import { itemOf } from "../shared/items";
import type { Db } from "./db";
import { finds, prefs } from "./db/schema";

export function createStore(db: Db) {
  const row = (userId: number) => db.select().from(prefs).where(eq(prefs.userId, userId)).get();
  const getPrefs = (userId: number): Prefs => { const r = row(userId); return r ? { place: r.place, latest: r.latest } : DEFAULT_PREFS; };
  const write = (userId: number, v: Partial<Prefs> & { toldOn?: string }) => {
    db.insert(prefs).values({ userId, ...getPrefs(userId), ...v }).onConflictDoUpdate({ target: prefs.userId, set: v }).run();
  };
  return {
    /** What an older or newer version called something else is left out, not lost. */
    finds: (userId: number): Find[] => db.select().from(finds).where(eq(finds.userId, userId)).all().filter((f) => itemOf(f.itemId)).map((f) => ({ id: f.itemId, date: f.date, place: f.place, note: f.note })),
    save: (userId: number, { id, ...f }: Find, now: number) => {
      db.insert(finds).values({ userId, itemId: id, ...f, createdAt: now }).onConflictDoUpdate({ target: [finds.userId, finds.itemId], set: f }).run();
    },
    remove: (userId: number, id: string) => { db.delete(finds).where(and(eq(finds.userId, userId), eq(finds.itemId, id))).run(); },
    prefs: getPrefs,
    setPrefs: (userId: number, patch: Partial<Prefs>) => { if (Object.keys(patch).length) write(userId, patch); return getPrefs(userId); },
    toldOn: (userId: number) => row(userId)?.toldOn ?? null,
    setTold: (userId: number, night: string) => write(userId, { toldOn: night }),
  };
}
export type Store = ReturnType<typeof createStore>;
