/**
 * The year's shelf. A goal is private until its owner shows it to a club, and nothing that is sent to anybody else may
 * depend on it: the club's own goal is a number of its own, and its total counts books its members see from each other
 * anyway, whether they have a goal or not.
 */
import { and, asc, count, eq, gte, inArray, lte } from "drizzle-orm";
import type { Db } from "./db";
import { books, clubGoals, goalClubs, goals, memberships, readings } from "./db/schema";
import { peopleById, today } from "./viewer";
import type { Club, ClubGoal, Ending } from "../shared/api";

export const thisYear = () => Number(today().slice(0, 4));

/** Finished in the year. One that was given up isn't on this shelf, and nothing says so. */
const finishedIn = (year: number, readerIds: number[]) =>
  and(inArray(readings.readerId, readerIds), eq(readings.status, "finished"), gte(readings.endedOn, `${year}-01-01`), lte(readings.endedOn, `${year}-12-31`));

export const booksOf = (db: Db, readerId: number, year: number) =>
  db.select().from(readings).where(finishedIn(year, [readerId])).orderBy(asc(readings.endedOn), asc(readings.endedAt)).all();

export const targetOf = (db: Db, readerId: number, year: number) =>
  db.select().from(goals).where(and(eq(goals.readerId, readerId), eq(goals.year, year))).get()?.target ?? null;

const membersOf = (db: Db, clubId: number) => db.select({ id: memberships.readerId }).from(memberships).where(eq(memberships.clubId, clubId)).all().map((m) => m.id);

export function clubGoal(db: Db, clubId: number, year: number): ClubGoal | null {
  const g = db.select().from(clubGoals).where(and(eq(clubGoals.clubId, clubId), eq(clubGoals.year, year))).get();
  return g ? { year, target: g.target, count: db.select({ n: count() }).from(readings).where(finishedIn(year, membersOf(db, clubId))).get()!.n } : null;
}

/** The shelves members show this club, and only those. */
export function shelvesShown(db: Db, clubId: number, year: number): Club["shelves"] {
  const members = new Set(membersOf(db, clubId));
  const shown = db.select({ readerId: goals.readerId, target: goals.target }).from(goalClubs)
    .innerJoin(goals, and(eq(goals.readerId, goalClubs.readerId), eq(goals.year, goalClubs.year)))
    .where(and(eq(goalClubs.clubId, clubId), eq(goalClubs.year, year))).all().filter((g) => members.has(g.readerId));
  const people = peopleById(db, shown.map((g) => g.readerId));
  return shown.map((g) => ({ person: people.get(g.readerId)!, year, target: g.target, count: booksOf(db, g.readerId, year).length }));
}

/** For the end of the ritual: the shelf of the year the book was finished in. */
export function yearOf(db: Db, readerId: number, endedOn: string): Ending["year"] {
  const year = Number(endedOn.slice(0, 4));
  const target = targetOf(db, readerId, year);
  if (target === null) return null;
  const titles = db.select({ title: books.title }).from(readings).innerJoin(books, eq(books.id, readings.bookId))
    .where(finishedIn(year, [readerId])).orderBy(asc(readings.endedOn), asc(readings.endedAt)).all().map((b) => b.title);
  return { year, target, titles };
}
