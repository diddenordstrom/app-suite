/** People as others see them, and the four books they have chosen for themselves. */
import { Hono } from "hono";
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import { books, favourites } from "../db/schema";
import { fourOf } from "../four";
import { arr, badRequest, idParam, int, notFound, readBody } from "../http";
import { friendsOf, isInside, me, peopleById, type AppEnv } from "../viewer";
import { FOUR, type Profile } from "../../shared/api";

export function peopleRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  /** Everybody who is in sees everybody; to someone who isn't, only they themselves are here. */
  app.get("/people/:id", (c) => {
    const reader = me(c);
    const id = idParam(c, "id");
    const person = id === reader.id || isInside(db, reader, c.get("admin")) ? peopleById(db, [id]).get(id) : undefined;
    if (!person) throw notFound();
    return c.json({ person, mine: id === reader.id, friend: friendsOf(db, reader.id).has(id), four: fourOf(db, [id]).get(id) ?? [] } satisfies Profile);
  });

  /** All four at once, in order. */
  app.put("/me/four", async (c) => {
    const reader = me(c);
    const ids = arr((await readBody(c)).books, "books", FOUR).map((n) => int(n, "books", 1));
    if (new Set(ids).size < ids.length) throw badRequest("the same book twice");
    if (ids.length && db.select({ id: books.id }).from(books).where(inArray(books.id, ids)).all().length < ids.length) throw badRequest("no such book");
    db.transaction((tx) => {
      tx.delete(favourites).where(eq(favourites.readerId, reader.id)).run();
      ids.forEach((bookId, i) => tx.insert(favourites).values({ readerId: reader.id, place: i + 1, bookId }).run());
    });
    return c.json({ ok: true });
  });

  return app;
}
