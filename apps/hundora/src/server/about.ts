/** What a book is about: its back, and what it is called in the language it was written in. Nobody here can write either. */
import { eq } from "drizzle-orm";
import type { Catalogue } from "./catalogue";
import type { Db } from "./db";
import { books } from "./db/schema";
import type { BookRow } from "./views";
import type { About } from "../shared/api";

const DAY = 86_400_000;
const asking = new WeakMap<Db, Map<number, Promise<void>>>();

/** Asked for when somebody adds the book or opens it. What is found is kept for good; when something is missing, it is asked for again after a month. Two who open it at once ask once. */
export function findAbout(db: Db, catalogue: Catalogue, book: BookRow): Promise<void> {
  if (book.aboutAt !== null && ((book.blurbFrom !== null && book.pages !== null) || book.aboutAt > Date.now() - 30 * DAY)) return Promise.resolve();
  const now = asking.get(db) ?? new Map<number, Promise<void>>();
  asking.set(db, now);
  const already = now.get(book.id);
  if (already) return already;
  const set = (values: Partial<BookRow>) => { db.update(books).set(values).where(eq(books.id, book.id)).run(); };
  const ask = catalogue.aboutOf(book).then(
    // What was there stays when there is nothing new.
    (a) => set({ aboutAt: Date.now(), ...(a.blurb && { blurb: a.blurb, blurbFrom: a.from }), ...(a.original && { original: a.original }), ...(a.pages && { pages: a.pages }) }),
    (e: unknown) => { console.warn(`about: ${(e as Error).message}`); set({ aboutAt: Date.now() - 30 * DAY + 10 * 60_000 }); },
  ).finally(() => now.delete(book.id));
  now.set(book.id, ask);
  return ask;
}

/** `open`: the back gives nothing away to the reader (series.ts), or they ask for it all the same. */
export function aboutFor(db: Db, bookId: number, open: boolean): About {
  const b = db.select().from(books).where(eq(books.id, bookId)).get()!;
  const folded = !!b.blurb && !open;
  return { original: b.original, pages: b.pages, blurb: folded ? null : b.blurb || null, from: b.blurb && !folded ? b.blurbFrom ?? "openlibrary" : null, folded };
}
