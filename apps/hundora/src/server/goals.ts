/**
 * The year's shelf. A goal is private until its owner shows it to a club, and nothing that is sent to anybody else may
 * depend on it: the club's own goal is a number of its own, and its total counts books its members see from each other
 * anyway, whether they have a goal or not.
 */
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { Db } from "./db";
import { books, clubGoals, goalClubs, goals, memberships, pastReadings, readings } from "./db/schema";
import { peopleById, today } from "./viewer";
import type { Club, ClubGoal, Ending } from "../shared/api";

export const thisYear = () => Number(today().slice(0, 4));

/**
 * Finished in the year, every time counted: a book read twice is on the shelf twice. One that was given up isn't on it,
 * and nothing says so. The rating is the one the book has now; what it was an earlier time is for its reader alone.
 */
export function booksOf(db: Db, readerIds: number[], year: number) {
  const within = (t: typeof readings | typeof pastReadings) =>
    and(inArray(t.readerId, readerIds), eq(t.status, "finished"), gte(t.endedOn, `${year}-01-01`), lte(t.endedOn, `${year}-12-31`));
  const what = (t: typeof readings | typeof pastReadings) => ({ bookId: t.bookId, nth: t.nth, endedOn: t.endedOn, endedAbout: t.endedAbout, endedAt: t.endedAt, rating: readings.rating });
  const now = db.select(what(readings)).from(readings).where(within(readings)).all();
  const before = db.select(what(pastReadings)).from(pastReadings)
    .innerJoin(readings, and(eq(readings.readerId, pastReadings.readerId), eq(readings.bookId, pastReadings.bookId))).where(within(pastReadings)).all();
  return [...now, ...before].map((r) => ({ ...r, endedOn: r.endedOn! })).sort((a, b) => a.endedOn.localeCompare(b.endedOn) || (a.endedAt ?? 0) - (b.endedAt ?? 0));
}

export const targetOf = (db: Db, readerId: number, year: number) =>
  db.select().from(goals).where(and(eq(goals.readerId, readerId), eq(goals.year, year))).get()?.target ?? null;

const membersOf = (db: Db, clubId: number) => db.select({ id: memberships.readerId }).from(memberships).where(eq(memberships.clubId, clubId)).all().map((m) => m.id);

export function clubGoal(db: Db, clubId: number, year: number): ClubGoal | null {
  const g = db.select().from(clubGoals).where(and(eq(clubGoals.clubId, clubId), eq(clubGoals.year, year))).get();
  return g ? { year, target: g.target, count: booksOf(db, membersOf(db, clubId), year).length } : null;
}

/** The shelves members show this club, and only those. */
export function shelvesShown(db: Db, clubId: number, year: number): Club["shelves"] {
  const members = new Set(membersOf(db, clubId));
  const shown = db.select({ readerId: goals.readerId, target: goals.target }).from(goalClubs)
    .innerJoin(goals, and(eq(goals.readerId, goalClubs.readerId), eq(goals.year, goalClubs.year)))
    .where(and(eq(goalClubs.clubId, clubId), eq(goalClubs.year, year))).all().filter((g) => members.has(g.readerId));
  const people = peopleById(db, shown.map((g) => g.readerId));
  return shown.map((g) => ({ person: people.get(g.readerId)!, year, target: g.target, count: booksOf(db, [g.readerId], year).length }));
}

/** For the end of the ritual: the shelf of the year the book was finished in. */
export function yearOf(db: Db, readerId: number, endedOn: string): Ending["year"] {
  const year = Number(endedOn.slice(0, 4));
  const target = targetOf(db, readerId, year);
  if (target === null) return null;
  const read = booksOf(db, [readerId], year);
  const names = new Map(read.length ? db.select({ id: books.id, title: books.title }).from(books).where(inArray(books.id, read.map((r) => r.bookId))).all().map((b) => [b.id, b.title]) : []);
  const titles = read.map((r) => names.get(r.bookId)!);
  return { year, target, titles };
}
