/** Reading a book: how far, what that opens, and the unit positions are counted in. */
import { and, asc, desc, eq, inArray, max, sql } from "drizzle-orm";
import type { Db } from "./db";
import { books, meetings, pastReadings, picks, progress, readings, slips } from "./db/schema";
import { forgetHearts } from "./hearts";
import { badRequest, conflict } from "./http";
import { maySeeSlip, reached } from "./hold";
import { peopleById, today, voicesOf } from "./viewer";
import { currentPick, type BookRow } from "./views";
import type { OnPage, Opened, Slip } from "../shared/api";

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
  return db.select().from(slips).where(and(eq(slips.bookId, bookId), inArray(slips.readerId, [viewerId, ...voicesOf(db, viewerId)]))).orderBy(asc(slips.pos), asc(slips.createdAt)).all();
}

export function save(db: Db, readerId: number, book: BookRow, change: Partial<Omit<ReadingRow, "readerId" | "bookId">>): ReadingRow {
  if (change.line !== undefined && change.line !== readingOf(db, readerId, book.id)?.line) forgetHearts(db, readerId, book.id);
  // A day that is set is a day, unless it is said to be about then.
  const row = { updatedAt: Date.now(), ...(change.endedOn !== undefined && { endedAbout: null }), ...change };
  return db.insert(readings).values({ status: "reading", ...row, readerId, bookId: book.id })
    .onConflictDoUpdate({ target: [readings.readerId, readings.bookId], set: row }).returning().get();
}

/** Note where the reader is tonight, for the bars afterwards. */
export function note(db: Db, readerId: number, bookId: number, nth: number, pos: number) {
  db.insert(progress).values({ readerId, bookId, nth, day: today(), pos }).onConflictDoUpdate({ target: [progress.readerId, progress.bookId, progress.nth, progress.day], set: { pos } }).run();
}

/** Said by hand in chapters or percent, a book is followed that way from then on (`byPage: false`); what is listened to leaves it as it was. Move to a position. Starts the book if it wasn't; a book that is closed is opened again. */
export function moveTo(db: Db, readerId: number, book: BookRow, pos: number, on: { page: number; byPage: true } | { page: null; byPage?: false } = { page: null }): ReadingRow {
  const old = readingOf(db, readerId, book.id);
  note(db, readerId, book.id, old?.nth ?? 1, pos);
  return save(db, readerId, book, { status: "reading", pos, ...on, startedOn: old?.startedOn ?? today(), ...stillOpen(db, readerId, book.id) });
}

/** Chapters aren't equally long, so a page is taken to be a twentieth of the book earlier, as with what is listened to (place.ts). */
const BEHIND = 0.05;
/**
 * Folds a page's corner. What it opens is counted downwards: too late rather than too early. `pages` is what the reader
 * says that their own copy has.
 */
export function foldAt(db: Db, readerId: number, book: BookRow, page: number, pages?: number): ReadingRow {
  const old = readingOf(db, readerId, book.id);
  const total = pages ?? old?.pages ?? book.pages;
  if (!total) throw badRequest("how many pages?");
  if (page > total) throw badRequest("past the end");
  const now = old && old.status === "reading" ? old.pos : 0;
  const full = fullPos(book);
  const at = page / total;
  let pos = full;
  if (page < total) {
    const most = Math.min(full - 1, Math.floor(at * full));
    const sure = book.chapters === null ? most : Math.max(0, Math.floor((at - BEHIND) * full));
    // A chapter they have said that they finished stands, unless the page shows that they are further back.
    pos = book.chapters !== null && now <= most ? Math.max(now, sure) : sure;
  }
  const r = moveTo(db, readerId, book, pos, { page, byPage: true });
  return pages && pages !== book.pages ? save(db, readerId, book, { pages }) : r;
}
export const pagesIn = (r: Pick<ReadingRow, "pages"> | undefined, book: Pick<BookRow, "pages">) => r?.pages ?? book.pages;
/** The page somebody is on: where the dog-ear is, or about where they are when it was moved in another way. */
export function pageOf(r: ReadingRow, book: BookRow): number | null {
  const total = pagesIn(r, book);
  return total === null ? null : Math.min(total, r.page ?? Math.floor((r.pos / fullPos(book)) * total));
}
export function onPage(r: ReadingRow, book: BookRow): OnPage | null {
  const [page, pages] = [pageOf(r, book), pagesIn(r, book)];
  return r.byPage && page !== null && pages !== null ? { page, pages } : null;
}

const pastOf = (db: Db, readerId: number, bookId: number) => and(eq(pastReadings.readerId, readerId), eq(pastReadings.bookId, bookId));
/** The times before, the latest first. */
export const earlier = (db: Db, readerId: number, bookId: number) =>
  db.select().from(pastReadings).where(pastOf(db, readerId, bookId)).orderBy(desc(pastReadings.nth)).all();
const lastFinished = (db: Db, readerId: number, bookId: number) => earlier(db, readerId, bookId).find((p) => p.status === "finished");

/** An open book has no end. One that is read again keeps when it was last finished: that is when its line was said. */
export const stillOpen = (db: Db, readerId: number, bookId: number) =>
  ({ endedOn: null, endedAt: lastFinished(db, readerId, bookId)?.endedAt ?? null, posBefore: null });

type Closed = ReadingRow & { status: "finished" | "given_up" };
const keep = (tx: Pick<Db, "insert">, r: Closed, rating: number | null) =>
  tx.insert(pastReadings).values({ readerId: r.readerId, bookId: r.bookId, nth: r.nth, status: r.status, startedOn: r.startedOn, endedOn: r.endedOn, endedAbout: r.endedAbout, rating, endedAt: r.endedAt }).run();

/** A finished book from the start again. The time that was is kept; the rating and the line stand until they are changed. */
export function readAgain(db: Db, r: ReadingRow | undefined) {
  if (r?.status !== "finished") throw conflict("not finished");
  db.transaction((tx) => {
    const last = tx.select({ n: max(pastReadings.nth) }).from(pastReadings).where(pastOf(db, r.readerId, r.bookId)).get()?.n ?? 0;
    keep(tx, { ...r, status: "finished" }, r.rating);
    tx.update(readings).set({ status: "reading", nth: Math.max(last, r.nth) + 1, pos: 0, page: null, posBefore: null, startedOn: today(), endedOn: null, endedAbout: null, updatedAt: Date.now() })
      .where(and(eq(readings.readerId, r.readerId), eq(readings.bookId, r.bookId))).run();
  });
}

/**
 * Back to the last time it was finished. Put down, this time is kept as one that was; undone, it never was. The book is
 * read either way, so it doesn't become one that was given up.
 */
export function backToLast(db: Db, r: ReadingRow | undefined, how: "put down" | "undo") {
  const last = r && r.nth > 1 ? lastFinished(db, r.readerId, r.bookId) : undefined;
  if (!r || !last) throw conflict("not read again");
  const [here, before] = [and(eq(readings.readerId, r.readerId), eq(readings.bookId, r.bookId)), and(pastOf(db, r.readerId, r.bookId), eq(pastReadings.nth, last.nth))];
  const book = db.select().from(books).where(eq(books.id, r.bookId)).get()!;
  db.transaction((tx) => {
    tx.delete(pastReadings).where(before).run();
    if (how === "put down") keep(tx, { ...r, status: "given_up", endedOn: today(), endedAbout: null, endedAt: null }, null);
    else tx.delete(progress).where(and(eq(progress.readerId, r.readerId), eq(progress.bookId, r.bookId), eq(progress.nth, r.nth))).run();
    tx.update(readings).set({
      status: "finished", nth: last.nth, pos: fullPos(book), page: null, posBefore: null, startedOn: last.startedOn, endedOn: last.endedOn, endedAbout: last.endedAbout, endedAt: last.endedAt, updatedAt: Date.now(),
      // This time's rating goes with it. While it was only being read, the rating is still the last one.
      ...(r.status === "finished" ? { rating: last.rating ?? r.rating } : {}),
    }).where(here).run();
  });
}

/** What finishing the book opened: friends' slips the reader couldn't read just before. */
export function openedByFinishing(db: Db, viewerId: number, bookId: number, r: ReadingRow): Opened {
  const before = { pos: r.posBefore ?? 0, finished: r.nth > 1 };
  const opened = slipsIn(db, bookId, viewerId).filter((s) => s.readerId !== viewerId && !maySeeSlip(s, viewerId, before) && maySeeSlip(s, viewerId, reached(r)));
  return { people: [...peopleById(db, opened.map((s) => s.readerId)).values()], count: opened.length };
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
  if (old?.startedOn) note(db, readerId, book.id, old.nth, end);
  return save(db, readerId, book, { status: "finished", pos: end, page: null, posBefore: reached(old).pos, endedOn: today(), endedAt: Date.now() });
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
