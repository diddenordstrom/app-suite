/** What a reader has read, for themselves: the numbers, every time in the order it was, and the hearts their lines got. */
import { and, count, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "./db";
import { hearts, lists, pastReadings, readings } from "./db/schema";
import { thisYear } from "./goals";
import { briefs } from "./views";
import type { Diary, Liked, Numbers } from "../shared/api";

/** Every time a book was finished, the latest first, and those without a day last. One that was put down isn't there. */
export function timesOf(db: Db, readerId: number) {
  const what = (t: typeof readings | typeof pastReadings) => ({ bookId: t.bookId, nth: t.nth, startedOn: t.startedOn, endedOn: t.endedOn, endedAbout: t.endedAbout, endedAt: t.endedAt, rating: t.rating });
  const of = (t: typeof readings | typeof pastReadings) => and(eq(t.readerId, readerId), eq(t.status, "finished"));
  return [...db.select(what(readings)).from(readings).where(of(readings)).all(), ...db.select(what(pastReadings)).from(pastReadings).where(of(pastReadings)).all()]
    .sort((a, b) => (b.endedOn ?? "").localeCompare(a.endedOn ?? "") || (b.endedAt ?? 0) - (a.endedAt ?? 0) || b.nth - a.nth);
}
type Time = ReturnType<typeof timesOf>[number];

/** Books, not times: one that was read twice is one here and two in the diary. */
export const countBooks = (times: Time[]) => {
  const year = thisYear();
  const books = (list: Time[]) => new Set(list.map((t) => t.bookId)).size;
  return { year, thisYear: books(times.filter((t) => t.endedOn?.startsWith(`${year}-`))), total: books(times) };
};

export function diaryOf(db: Db, readerId: number): Diary {
  const times = timesOf(db, readerId);
  const by = briefs(db, times.map((t) => t.bookId));
  return { ...countBooks(times), times: times.map((t) => ({ book: by.get(t.bookId)!, nth: t.nth, endedOn: t.endedOn, endedAbout: t.endedAbout, rating: t.rating })) };
}

/** Their own lines that somebody likes, the most liked first. How many, and not who: that is told nowhere. */
export function likedOf(db: Db, readerId: number): Liked[] {
  const given = new Map(db.select({ bookId: hearts.bookId, n: count() }).from(hearts).where(eq(hearts.writerId, readerId)).groupBy(hearts.bookId).all().map((h) => [h.bookId, h.n]));
  if (!given.size) return [];
  const rows = db.select().from(readings).where(and(eq(readings.readerId, readerId), isNotNull(readings.line), inArray(readings.bookId, [...given.keys()]))).all();
  const by = briefs(db, rows.map((r) => r.bookId));
  return rows.map((r) => ({ book: by.get(r.bookId)!, line: r.line!, hearts: given.get(r.bookId)! })).sort((a, b) => b.hearts - a.hearts || a.book.title.localeCompare(b.book.title, "sv"));
}

export function numbersOf(db: Db, readerId: number): Numbers {
  const times = timesOf(db, readerId);
  return {
    ...countBooks(times), times: times.length,
    want: db.select({ n: count() }).from(readings).where(and(eq(readings.readerId, readerId), eq(readings.status, "want"))).get()!.n,
    lists: db.select({ n: count() }).from(lists).where(eq(lists.ownerId, readerId)).get()!.n,
    hearts: likedOf(db, readerId).reduce((n, l) => n + l.hearts, 0),
  };
}
