/** Stamps: one or two on a book, the app's own words or one's own, which are kept for next time and lent to friends. */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "./db";
import { ownStamps, type readings } from "./db/schema";
import { maySeeStamp, saidStatus } from "./hold";
import { arr, badRequest, conflict, oneOf, str, type Body } from "./http";
import { friendsOf } from "./viewer";
import { OLD_STAMPS, STAMP_MAX, STAMPS, STAMPS_EACH, type BookPage, type OwnStamp, type SetStamp, type Stamp, type StampDrawer } from "../shared/api";

type Row = typeof readings.$inferSelect;
const DRAWER_MAX = 60;

/** The same stamp however it is typed. */
const idOf = (s: SetStamp) => ("key" in s ? `key ${s.key}` : `own ${s.text.toLocaleLowerCase("sv")}`);

/** What a phone sent. An old word is only for a book that has it already. `keep`: just made, so it goes in the drawer. */
export function readStamps(v: unknown, now: SetStamp[]): { stamps: SetStamp[]; made: OwnStamp[] } {
  const made: OwnStamp[] = [];
  const stamps = arr(v, "stamps", STAMPS_EACH).map((x): SetStamp => {
    if (!x || typeof x !== "object") throw badRequest("a stamp is a word");
    const b = x as Body;
    if (b.key !== undefined) return { key: oneOf(b.key, "key", [...STAMPS, ...OLD_STAMPS.filter((o) => now.some((s) => "key" in s && s.key === o))]) };
    const own = { text: str(b, "text", STAMP_MAX).replace(/\s+/g, " "), spoils: b.spoils === true };
    if (b.keep === true) made.push(own);
    return own;
  });
  if (new Set(stamps.map(idOf)).size < stamps.length) throw badRequest("the same stamp twice");
  return { stamps, made };
}

export function keepStamps(db: Db, readerId: number, made: OwnStamp[]) {
  for (const own of made) {
    const old = drawerOf(db, readerId).find((o) => idOf(o) === idOf(own));
    if (old) db.update(ownStamps).set({ spoils: own.spoils }).where(and(eq(ownStamps.readerId, readerId), eq(ownStamps.text, old.text))).run();
    else {
      if (drawerOf(db, readerId).length >= DRAWER_MAX) throw conflict("the drawer is full");
      db.insert(ownStamps).values({ readerId, ...own, createdAt: Date.now() }).run();
    }
  }
}

const drawerOf = (db: Db, readerId: number): OwnStamp[] =>
  db.select({ text: ownStamps.text, spoils: ownStamps.spoils }).from(ownStamps).where(eq(ownStamps.readerId, readerId)).orderBy(desc(ownStamps.createdAt)).all();

/** One's own, and what friends have made. One that gives an end away stays with whoever made it. */
export function drawerFor(db: Db, readerId: number): StampDrawer {
  const mine = drawerOf(db, readerId);
  const seen = new Set(mine.map(idOf));
  const theirs = db.select().from(ownStamps).where(and(inArray(ownStamps.readerId, [...friendsOf(db, readerId)]), eq(ownStamps.spoils, false))).orderBy(asc(ownStamps.text)).all();
  return { mine, friends: theirs.filter((s) => { const id = idOf(s); if (seen.has(id)) return false; seen.add(id); return true; }).map((s) => s.text) };
}

export const stampsFor = (r: Row, viewerId: number, at: { finished: boolean }): Stamp[] => r.stamps.map((s) => (maySeeStamp(s, r.readerId, viewerId, at) ? s : { held: true }));

/** What a circle of people thought, counted. Somebody who hasn't closed the book isn't one of them. */
export function countStamps(rows: Row[], viewerId: number, at: { finished: boolean }): BookPage["stamps"] {
  const closed = rows.filter((r) => saidStatus(r) !== null);
  const counts = new Map<string, { stamp: SetStamp; count: number }>();
  let held = 0;
  for (const s of closed.flatMap((r) => stampsFor(r, viewerId, at))) {
    if ("held" in s) { held++; continue; }
    const id = idOf(s);
    counts.set(id, { stamp: s, count: (counts.get(id)?.count ?? 0) + 1 });
  }
  return { counts: [...counts.values()].sort((a, b) => b.count - a.count), held, of: closed.length };
}
