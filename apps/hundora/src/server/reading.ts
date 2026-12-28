/** Reading a book: how far, what that opens, and the unit positions are counted in. */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./db";
import { books, meetings, picks, progress, readings, slips } from "./db/schema";
import { maySeeSlip, reached } from "./hold";
import { friendsOf, peopleById, today } from "./viewer";
import { currentPick, type BookRow } from "./views";
import type { Opened, Slip } from "../shared/api";

export type ReadingRow = typeof readings.$inferSelect;
export type SlipRow = typeof slips.$inferSelect;

/** The end of the book, in its own unit. */
export const fullPos = (b: { chapters: number | null }) => b.chapters ?? 100;

export const readingOf = (db: Db, readerId: number, bookId: number): ReadingRow | undefined =>
  db.select().from(readings).where(and(eq(readings.readerId, readerId), eq(readings.bookId, bookId))).get();

export function slipView(s: SlipRow, viewerId: number, at: { pos: number; finished: boolean }, people: Map<number, { id: number; name: string }>): Slip {
  return { id: s.id, by: people.get(s.readerId)!, mine: s.readerId === viewerId, pos: s.pos, folded: s.folded, text: maySeeSlip(s, viewerId, at) ? s.text : null, at: s.createdAt };
}

/** The reader's own slips and their friends', in the order of the book. */
export function slipsIn(db: Db, bookId: number, viewerId: number): SlipRow[] {
  return db.select().from(slips).where(and(eq(slips.bookId, bookId), inArray(slips.readerId, [viewerId, ...friendsOf(db, viewerId)]))).orderBy(asc(slips.pos), asc(slips.createdAt)).all();
}

export function save(db: Db, readerId: number, book: BookRow, change: Partial<Omit<ReadingRow, "readerId" | "bookId">>): ReadingRow {
  const row = { ...change, updatedAt: Date.now() };
  return db.insert(readings).values({ status: "reading", ...row, readerId, bookId: book.id })
    .onConflictDoUpdate({ target: [readings.readerId, readings.bookId], set: row }).returning().get();
}

/** Note where the reader is tonight, for the bars afterwards. */
export function note(db: Db, readerId: number, bookId: number, pos: number) {
  db.insert(progress).values({ readerId, bookId, day: today(), pos }).onConflictDoUpdate({ target: [progress.readerId, progress.bookId, progress.day], set: { pos } }).run();
}

/** Move to a position. Starts the book if it wasn't; a book that is closed is opened again. */
export function moveTo(db: Db, readerId: number, book: BookRow, pos: number): ReadingRow {
  const old = readingOf(db, readerId, book.id);
  note(db, readerId, book.id, pos);
  return save(db, readerId, book, { status: "reading", pos, startedOn: old?.startedOn ?? today(), endedOn: null, endedAt: null, posBefore: null });
}

/** What finishing the book opened: friends' slips the reader couldn't read just before. */
export function openedByFinishing(db: Db, viewerId: number, bookId: number, r: ReadingRow): Opened {
  const before = { pos: r.posBefore ?? 0, finished: false };
  const opened = slipsIn(db, bookId, viewerId).filter((s) => s.readerId !== viewerId && !maySeeSlip(s, viewerId, before) && maySeeSlip(s, viewerId, reached(r)));
  return { people: [...peopleById(db, opened.map((s) => s.readerId)).values()].map((p) => p.name), count: opened.length };
}

/**
 * Fill in or correct the number of chapters. The first time, everything that was counted in percent is moved over:
 * a reader to the chapter they have surely finished, a slip to the one it surely lies within, so nothing opens early.
 */
export function setChapters(db: Db, book: BookRow, chapters: number) {
  // A bound number is a REAL to SQLite, and would divide like one.
  const n = sql`cast(${chapters} as integer)`;
  const clubs = db.selectDistinct({ id: picks.clubId }).from(picks).where(eq(picks.bookId, book.id)).all().map((p) => p.id)
    .filter((id) => currentPick(db, id)?.book.id === book.id);
  db.transaction((tx) => {
    if (book.chapters === null) {
      const down = (col: typeof readings.pos | typeof readings.posBefore | typeof progress.pos) => sql`${col} * ${n} / 100`;
      tx.update(readings).set({ pos: down(readings.pos), posBefore: down(readings.posBefore) }).where(eq(readings.bookId, book.id)).run();
      tx.update(progress).set({ pos: down(progress.pos) }).where(eq(progress.bookId, book.id)).run();
      tx.update(slips).set({ pos: sql`max(1, (${slips.pos} * ${n} + 99) / 100)` }).where(eq(slips.bookId, book.id)).run();
      if (clubs.length) tx.update(meetings).set({ readTo: sql`(${meetings.readTo} * ${n} + 99) / 100` }).where(inArray(meetings.clubId, clubs)).run();
    }
    tx.update(books).set({ chapters }).where(eq(books.id, book.id)).run();
    // Whoever has finished is at the end, wherever that is; nobody is further than it.
    tx.update(readings).set({ pos: chapters }).where(and(eq(readings.bookId, book.id), sql`(${readings.status} = 'finished' or ${readings.pos} > ${chapters})`)).run();
  });
}

/** Finished: at the end of the book, with where they were before it kept, so it is known what the ending opened. */
export function finish(db: Db, readerId: number, book: BookRow): ReadingRow {
  const old = readingOf(db, readerId, book.id);
  if (old?.status === "finished") return old;
  const end = fullPos(book);
  if (old?.startedOn) note(db, readerId, book.id, end);
  return save(db, readerId, book, { status: "finished", pos: end, posBefore: reached(old).pos, endedOn: today(), endedAt: Date.now() });
}

/** How much was read each day from the first to the last, by week for a book that took more than six. */
export function days(rows: { day: string; pos: number }[], from: string, to: string): { unit: "day" | "week"; counts: number[] } {
  const at = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const n = Math.max(1, at(to) - at(from) + 1);
  const unit = n > 42 ? "week" : "day";
  const size = unit === "week" ? 7 : 1;
  const counts = Array.from({ length: Math.min(60, Math.ceil(n / size)) }, () => 0);
  let last = 0;
  for (const r of [...rows].sort((a, b) => a.day.localeCompare(b.day))) {
    const i = Math.floor((at(r.day) - at(from)) / size);
    if (i >= 0 && i < counts.length) counts[i] += Math.max(0, r.pos - last);
    last = r.pos;
  }
  return { unit, counts };
}
