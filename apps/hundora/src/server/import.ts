/** Putting a file's books on somebody's shelf, without a word about it to the others. */
import { eq, inArray } from "drizzle-orm";
import { noCatalogue, type Catalogue } from "./catalogue";
import type { Db } from "./db";
import { books, covers, pastReadings, readings } from "./db/schema";
import type { FileBook } from "./goodreads";
import { fullPos } from "./reading";

/**
 * What can be taken and what is on the shelf already. Hundöra's own goes first, so the same file twice changes nothing.
 * Only a book one wanted to read, and has read by now, moves on.
 */
export function sortOut(db: Db, readerId: number, file: FileBook[]) {
  const here = new Map(db.select({ key: books.key, id: books.id, chapters: books.chapters }).from(books).all().map((b) => [b.key, b]));
  const mine = new Map(db.select({ id: readings.bookId, status: readings.status }).from(readings).where(eq(readings.readerId, readerId)).all().map((r) => [r.id, r.status]));
  const all = file.map((b) => ({ ...b, known: here.get(b.key) ?? null }));
  const has = (b: (typeof all)[number]) => { const now = b.known && mine.get(b.known.id); return !!now && !(now === "want" && b.status !== "want"); };
  return { take: all.filter((b) => !has(b)), already: all.filter(has) };
}

const noon = (day: string | null) => (day ? Date.parse(`${day}T12:00:00Z`) : 0);

/** Saves it all, or nothing. Gives back the books that were made, for their covers. */
export function take(db: Db, readerId: number, list: ReturnType<typeof sortOut>["take"]): { id: number; isbns: string[] }[] {
  const made: { id: number; isbns: string[] }[] = [];
  db.transaction((tx) => {
    for (const b of list) {
      let book = b.known;
      if (!book) {
        const { id } = tx.insert(books).values({ key: b.key, title: b.title, author: b.author, year: b.year, language: b.language, source: "goodreads", addedBy: readerId, createdAt: Date.now() }).returning().get();
        book = { id, key: b.key, chapters: null };
        made.push({ id, isbns: b.isbns });
      }
      const row = {
        status: b.status, nth: b.times, pos: b.status === "finished" ? fullPos(book) : 0, posBefore: null, startedOn: null, endedOn: b.endedOn,
        rating: b.rating, note: b.note,
        // Never news: no time in the talk, and nothing that looks as if it was touched just now.
        endedAt: null, updatedAt: noon(b.endedOn ?? b.addedOn),
      };
      tx.insert(readings).values({ readerId, bookId: book.id, ...row }).onConflictDoUpdate({ target: [readings.readerId, readings.bookId], set: row }).run();
      // The file knows how many times, but not when.
      for (let nth = 1; nth < b.times; nth++) tx.insert(pastReadings).values({ readerId, bookId: book.id, nth, status: "finished" }).onConflictDoNothing().run();
    }
  });
  return made;
}

/** Open Library lets one ask for a hundred covers by ISBN in five minutes. */
const PAUSE = 3500;
/**
 * The covers, one at a time while the reader does something else. A restart ends it, and then a book gets its cover
 * when somebody opens it (series.ts, fillIn).
 */
export async function dressImported(db: Db, catalogue: Catalogue, made: { id: number; isbns: string[] }[], pause = PAUSE) {
  if (catalogue === noCatalogue) return;
  for (const { id, isbns } of made) {
    if (!isbns.length) continue;
    // One question for each: the pocket and the hardback have the same number in the file.
    const p = await catalogue.coverFor({ coverId: null, isbns: isbns.slice(0, 1) }).catch(() => null);
    if (p && db.select({ id: books.id }).from(books).where(inArray(books.id, [id])).get()) db.insert(covers).values({ bookId: id, ...p, setAt: Date.now() }).onConflictDoNothing().run();
    await new Promise((r) => { setTimeout(r, pause).unref(); });
  }
}
