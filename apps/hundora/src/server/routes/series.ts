import { Hono, type Context } from "hono";
import { and, eq, inArray } from "drizzle-orm";
import { createRateLimiter } from "@homelab/server-kit";
import type { Catalogue } from "../catalogue";
import type { Db } from "../db";
import { books, series, seriesParts } from "../db/schema";
import { ApiError, arr, badRequest, forbidden, idParam, int, notFound, readBody, str, type Body } from "../http";
import { findSeries, putParts, seriesPage } from "../series";
import { friendsOf, isInside, me, type AppEnv } from "../viewer";
import { SERIES_NAME_MAX } from "../../shared/api";

export function seriesRoutes(db: Db, catalogue: Catalogue) {
  const app = new Hono<AppEnv>();
  const asks = createRateLimiter({ max: 20, windowMs: 60_000 });
  const inside = (c: Context<AppEnv>) => isInside(db, me(c), c.get("admin"));
  /** A series is everybody's, like a book's chapters: whoever sees that something is wrong puts it right. */
  const editor = (c: Context<AppEnv>) => { if (!inside(c)) throw forbidden("not in a club"); };
  const seriesOf = (c: Context) => {
    const s = db.select().from(series).where(eq(series.id, idParam(c, "id"))).get();
    if (!s) throw notFound();
    return s;
  };
  const asked = (b: Body) => {
    const name = str(b, "name", SERIES_NAME_MAX);
    const parts = arr(b.parts, "parts", 100).map((p) => {
      const { bookId, num } = (p ?? {}) as Body;
      if (typeof num !== "number" || !(num >= 0 && num < 1000) || Math.abs(num * 100 - Math.round(num * 100)) > 1e-6) throw badRequest("num must be like 2 or 1.5");
      return { bookId: int(bookId, "bookId", 1), num };
    });
    if (new Set(parts.map((p) => p.num)).size < parts.length || new Set(parts.map((p) => p.bookId)).size < parts.length) throw badRequest("two parts are the same");
    if (parts.length && db.select({ id: books.id }).from(books).where(inArray(books.id, parts.map((p) => p.bookId))).all().length < parts.length) throw badRequest("no such book");
    return { name, parts };
  };

  app.post("/find", async (c) => {
    editor(c);
    if (!asks.hit(String(me(c).id), Date.now())) throw new ApiError(409, "slow down");
    const bookId = int((await readBody(c)).bookId, "bookId", 1);
    if (!db.select({ id: books.id }).from(books).where(eq(books.id, bookId)).get()) throw notFound();
    return c.json({ id: await findSeries(db, catalogue, bookId) });
  });

  app.get("/:id", (c) => { const reader = me(c); return c.json(seriesPage(db, seriesOf(c), reader.id, friendsOf(db, reader.id), inside(c))); });
  /** One folded back, unfolded by a reader who asks for it. */
  app.get("/:id/blurb/:book", (c) => {
    me(c);
    const b = db.select({ blurb: books.blurb }).from(seriesParts).innerJoin(books, eq(books.id, seriesParts.bookId))
      .where(and(eq(seriesParts.seriesId, seriesOf(c).id), eq(seriesParts.bookId, idParam(c, "book")))).get();
    if (!b?.blurb) throw notFound();
    return c.json({ blurb: b.blurb });
  });

  app.post("/", async (c) => {
    editor(c);
    const { name, parts } = asked(await readBody(c));
    if (!parts.length) throw badRequest("a series has parts");
    const { id } = db.insert(series).values({ name, createdAt: Date.now() }).returning().get();
    putParts(db, id, name, parts);
    return c.json({ id });
  });
  app.put("/:id", async (c) => {
    editor(c);
    const s = seriesOf(c);
    const { name, parts } = asked(await readBody(c));
    putParts(db, s.id, name, parts);
    return c.json({ ok: true });
  });

  return app;
}
