import { asc, inArray } from "drizzle-orm";
import type { Db } from "./db";
import { favourites } from "./db/schema";
import { peopleById, today } from "./viewer";
import { briefs } from "./views";
import { FOUR, type BookBrief, type Home } from "../shared/api";

export function fourOf(db: Db, readerIds: number[]): Map<number, BookBrief[]> {
  const rows = readerIds.length ? db.select().from(favourites).where(inArray(favourites.readerId, readerIds)).orderBy(asc(favourites.place)).all() : [];
  const by = briefs(db, rows.map((r) => r.bookId));
  const found = new Map<number, BookBrief[]>();
  for (const r of rows) found.set(r.readerId, [...(found.get(r.readerId) ?? []), by.get(r.bookId)!]);
  return found;
}

/** One friend's for the front page, another one each day. Only those who have chosen all four. */
export function fourToday(db: Db, friends: Set<number>): Home["four"] {
  const whole = [...fourOf(db, [...friends])].filter(([, books]) => books.length === FOUR).sort((a, b) => a[0] - b[0]);
  if (!whole.length) return null;
  const [id, books] = whole[Math.floor(Date.parse(today()) / 86_400_000) % whole.length];
  return { person: peopleById(db, [id]).get(id)!, books };
}
