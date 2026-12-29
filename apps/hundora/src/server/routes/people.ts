/** People as others see them, and the four books they have chosen for themselves. */
import { Hono, type Context } from "hono";
import { asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db";
import { books, clubs, favourites, memberships, readers } from "../db/schema";
import { fourOf } from "../four";
import { arr, badRequest, forbidden, idParam, int, notFound, readBody } from "../http";
import { removePerson } from "../remove";
import { friendsOf, isInside, me, peopleById, toPerson, type AppEnv } from "../viewer";
import { FOUR, type Profile, type Someone } from "../../shared/api";

export function peopleRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  /** Everybody who is in sees everybody; to someone who isn't, only they themselves are here. */
  app.get("/people/:id", (c) => {
    const reader = me(c);
    const id = idParam(c, "id");
    const person = id === reader.id || isInside(db, reader, c.get("admin")) ? peopleById(db, [id]).get(id) : undefined;
    if (!person || person.gone) throw notFound();
    return c.json({ person, mine: id === reader.id, friend: friendsOf(db, reader.id).has(id), four: fourOf(db, [id]).get(id) ?? [] } satisfies Profile);
  });

  const admin = (c: Context<AppEnv>) => { const reader = me(c); if (!c.get("admin")) throw forbidden("only the admin"); return reader; };
  app.get("/people", (c) => {
    const reader = admin(c);
    const names = new Map<number, string[]>();
    for (const m of db.select({ id: memberships.readerId, name: clubs.name }).from(memberships).innerJoin(clubs, eq(clubs.id, memberships.clubId)).orderBy(asc(clubs.id)).all()) names.set(m.id, [...(names.get(m.id) ?? []), m.name]);
    return c.json(db.select().from(readers).where(isNull(readers.removedAt)).orderBy(asc(readers.id)).all().map((r): Someone => ({ person: toPerson(r), clubs: names.get(r.id) ?? [], me: r.id === reader.id })));
  });
  /** Out of the whole installation, for good. Oneself is deleted from one's own page. */
  app.post("/people/:id/remove", async (c) => {
    const reader = admin(c);
    const r = db.select().from(readers).where(eq(readers.id, idParam(c, "id"))).get();
    if (!r || r.removedAt !== null) throw notFound();
    if (r.id === reader.id) throw forbidden("oneself");
    removePerson(db, r, (await readBody(c)).everything === true);
    return c.json({ ok: true });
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
