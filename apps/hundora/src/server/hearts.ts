/** Hearts on one-liners. How many there are is said only to those who may read the line. */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "./db";
import { hearts, readings } from "./db/schema";
import { saidStatus } from "./hold";

type Line = { readerId: number; bookId: number };
const keyOf = (writerId: number, bookId: number) => `${writerId}-${bookId}`;

/** For the lines that are about to be sent: how many hearts, and whether the reader's is one of them. */
export function heartsFor(db: Db, lines: Line[], viewerId: number) {
  const rows = lines.length ? db.select().from(hearts).where(inArray(hearts.bookId, [...new Set(lines.map((l) => l.bookId))])).all() : [];
  const by = new Map<string, number[]>();
  for (const h of rows) by.set(keyOf(h.writerId, h.bookId), [...(by.get(keyOf(h.writerId, h.bookId)) ?? []), h.readerId]);
  return (l: Line, open: boolean) => {
    const given = open ? by.get(keyOf(l.readerId, l.bookId)) ?? [] : [];
    return { hearts: given.length, hearted: given.includes(viewerId) };
  };
}

/** The hearts were for what it said. */
export const forgetHearts = (db: Db, writerId: number, bookId: number) => db.delete(hearts).where(and(eq(hearts.writerId, writerId), eq(hearts.bookId, bookId))).run();

const ENOUGH = 2;
/**
 * The line people like best about a book, to hang outside when nobody has written a placard. Everyone reads a placard, so
 * never one that gives the end away; and it sells the book, so not one from somebody who put it down.
 */
export function bestLine(db: Db, bookId: number): { writerId: number; line: string } | null {
  const given = new Map<number, number>();
  for (const h of db.select().from(hearts).where(eq(hearts.bookId, bookId)).all()) given.set(h.writerId, (given.get(h.writerId) ?? 0) + 1);
  const best = db.select().from(readings).where(eq(readings.bookId, bookId)).all()
    .filter((r) => r.line !== null && !r.lineSpoils && saidStatus(r) === "finished" && (given.get(r.readerId) ?? 0) >= ENOUGH)
    .sort((a, b) => given.get(b.readerId)! - given.get(a.readerId)! || (a.endedAt ?? 0) - (b.endedAt ?? 0) || a.readerId - b.readerId)[0];
  return best ? { writerId: best.readerId, line: best.line! } : null;
}
