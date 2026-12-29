/** What those outside think of a book: reviews that readers have linked to, and Open Library's readers. */
import { asc, eq } from "drizzle-orm";
import type { Catalogue } from "./catalogue";
import type { Db } from "./db";
import { books, reviews } from "./db/schema";
import { maySeeQuote } from "./hold";
import type { BookRow } from "./views";
import type { Review } from "../shared/api";

export const reviewsOf = (db: Db, bookId: number, viewerId: number, admin: boolean, at: { finished: boolean }): Review[] =>
  db.select().from(reviews).where(eq(reviews.bookId, bookId)).orderBy(asc(reviews.createdAt), asc(reviews.id)).all().map((r) => {
    const open = maySeeQuote(r, viewerId, at);
    return {
      id: r.id, outlet: r.outlet, critic: r.critic, rating: r.rating, quote: open ? r.quote : null, quoteHeld: !open && r.quote !== null, spoils: r.spoils, url: r.url,
      // The admin can take away what they haven't read, but the quote isn't shown to them for that.
      mayEdit: r.addedBy === viewerId || admin,
    };
  });

const DAY = 86_400_000;
/** Asked for again when it is a week old, while the reader reads on: the page shows what is known now. */
export async function worldRating(db: Db, catalogue: Catalogue, book: BookRow) {
  if (!book.work || (book.worldAt !== null && book.worldAt > Date.now() - 7 * DAY)) return;
  const set = (values: Partial<BookRow>) => { db.update(books).set(values).where(eq(books.id, book.id)).run(); };
  // Written first, so that a book opened by many asks once.
  set({ worldAt: Date.now() });
  try {
    const found = await catalogue.ratingOf(book.work);
    set({ worldRating: found?.rating ?? null, worldCount: found?.count ?? 0 });
  } catch (e) {
    console.warn(`rating: ${(e as Error).message}`);
    set({ worldAt: Date.now() - 6 * DAY });
  }
}
