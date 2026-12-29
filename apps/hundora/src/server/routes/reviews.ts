/** Reviews in papers and blogs, linked to by anybody in a club. Nothing is fetched from the address. */
import { Hono, type Context } from "hono";
import { and, eq, ne } from "drizzle-orm";
import type { Db } from "../db";
import { readings, reviews } from "../db/schema";
import { maySeeQuote, reached } from "../hold";
import { badRequest, conflict, forbidden, idParam, int, notFound, optStr, readBody, str, type Body } from "../http";
import { isInside, me, type AppEnv } from "../viewer";
import { OUTLET_MAX, QUOTE_MAX, URL_MAX } from "../../shared/api";
import { bookOf } from "./books";

/** Only a web address: it becomes a link in everybody's app. */
function address(b: Body): string {
  const text = str(b, "url", URL_MAX);
  let url: URL;
  try { url = new URL(text); } catch { throw badRequest("url must be a web address"); }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) throw badRequest("url must be a web address");
  url.hash = "";
  return url.href;
}
function asked(b: Body) {
  const rating = b.rating == null ? null : int(b.rating, "rating", 1);
  if (rating !== null && rating > 10) throw badRequest("rating is 1 to 10");
  const quote = optStr(b, "quote", QUOTE_MAX) ?? null;
  return { outlet: str(b, "outlet", OUTLET_MAX), critic: optStr(b, "critic", OUTLET_MAX) ?? null, rating, quote, url: address(b), spoils: b.spoils === true };
}

export function reviewRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  const inside = (c: Context<AppEnv>) => { const r = me(c); if (!isInside(db, r, c.get("admin"))) throw forbidden("not in a club"); return r; };
  const mine = (c: Context<AppEnv>) => {
    const reader = inside(c);
    const review = db.select().from(reviews).where(eq(reviews.id, idParam(c, "id"))).get();
    if (!review) throw notFound();
    if (review.addedBy !== reader.id && !c.get("admin")) throw forbidden();
    return { reader, review };
  };
  const once = (bookId: number, url: string, but = 0) => {
    if (db.select({ id: reviews.id }).from(reviews).where(and(eq(reviews.bookId, bookId), eq(reviews.url, url), ne(reviews.id, but))).get()) throw conflict("that review is already here");
  };

  app.post("/books/:id/reviews", async (c) => {
    const reader = inside(c);
    const book = bookOf(db, c);
    const values = asked(await readBody(c));
    once(book.id, values.url);
    const { id } = db.insert(reviews).values({ ...values, bookId: book.id, addedBy: reader.id, createdAt: Date.now() }).returning().get();
    return c.json({ id });
  });

  app.put("/reviews/:id", async (c) => {
    const { reader, review } = mine(c);
    const values = asked(await readBody(c));
    once(review.bookId, values.url, review.id);
    // Somebody who can't see the quote hasn't changed it either, and can't open it for others.
    const at = reached(db.select().from(readings).where(and(eq(readings.readerId, reader.id), eq(readings.bookId, review.bookId))).get());
    const kept = maySeeQuote(review, reader.id, at) ? {} : { quote: review.quote, spoils: review.spoils };
    db.update(reviews).set({ ...values, ...kept }).where(eq(reviews.id, review.id)).run();
    return c.json({ ok: true });
  });

  app.delete("/reviews/:id", (c) => {
    db.delete(reviews).where(eq(reviews.id, mine(c).review.id)).run();
    return c.json({ ok: true });
  });

  return app;
}
