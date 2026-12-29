/** Paper books: "Finns hos mig", the loan card, the queue and handing over. */
import { Hono, type Context } from "hono";
import { and, eq, max } from "drizzle-orm";
import type { Db } from "../db";
import { copies, copyClubs, copyQueue } from "../db/schema";
import { badRequest, conflict, forbidden, idParam, int, readBody, str } from "../http";
import { addCopy, cardOf, handOver, paperBooks, undoHandOver } from "../loans";
import { me, today, type AppEnv } from "../viewer";
import { bookOf } from "./books";
import { clubOf } from "./clubs";

export function loanRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  const mine = (c: Context<AppEnv>) => { const reader = me(c); return { reader, ...cardOf(db, idParam(c, "id"), reader.id) }; };

  app.get("/loans", (c) => c.json(paperBooks(db, me(c).id)));
  app.get("/loans/:id", (c) => c.json(mine(c).card));

  app.post("/books/:id/copy", async (c) => {
    const [reader, book, b] = [me(c), bookOf(db, c), await readBody(c)];
    const since = b.since == null ? null : str(b, "since", 10);
    if (since !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(Date.parse(since)) || since > today())) throw badRequest("since must be a day that has been");
    return c.json({ id: addCopy(db, reader.id, book.id, b.bought !== false, since) });
  });
  /** The card, not the book: for one that was put in by mistake. */
  app.delete("/loans/:id", (c) => {
    const { copy, card } = mine(c);
    if (!card.own) throw forbidden("somebody else's");
    db.delete(copies).where(eq(copies.id, copy.id)).run();
    return c.json({ ok: true });
  });

  app.put("/loans/:id/queue", async (c) => {
    const { reader, copy, card } = mine(c);
    if ((await readBody(c)).on === true) {
      if (copy.givenOn || card.here) throw conflict("nothing to wait for");
      // Always after the last one, also when two of them come in the same millisecond.
      const last = db.select({ at: max(copyQueue.at) }).from(copyQueue).where(eq(copyQueue.copyId, copy.id)).get()?.at ?? 0;
      db.insert(copyQueue).values({ copyId: copy.id, readerId: reader.id, at: Math.max(Date.now(), last + 1) }).onConflictDoNothing().run();
    } else db.delete(copyQueue).where(and(eq(copyQueue.copyId, copy.id), eq(copyQueue.readerId, reader.id))).run();
    return c.json({ ok: true });
  });

  app.post("/loans/:id/hand", async (c) => { handOver(db, idParam(c, "id"), me(c).id, int((await readBody(c)).to, "to", 1)); return c.json({ ok: true }); });
  app.delete("/loans/:id/hand/:line", (c) => { undoHandOver(db, idParam(c, "id"), me(c).id, idParam(c, "line")); return c.json({ ok: true }); });

  /** Given away for good, or not after all. */
  app.put("/loans/:id/given", async (c) => {
    const { copy, card } = mine(c);
    if (!card.own && !card.here) throw forbidden("not theirs to give");
    const given = (await readBody(c)).given === true;
    if (given !== (copy.givenOn !== null)) db.update(copies).set({ givenOn: given ? today() : null }).where(eq(copies.id, copy.id)).run();
    return c.json({ ok: true });
  });

  app.put("/clubs/:id/loans", async (c) => {
    const { club, reader } = clubOf(db, c);
    const row = { readerId: reader.id, clubId: club.id };
    if ((await readBody(c)).shown === true) db.insert(copyClubs).values(row).onConflictDoNothing().run();
    else db.delete(copyClubs).where(and(eq(copyClubs.readerId, row.readerId), eq(copyClubs.clubId, row.clubId))).run();
    return c.json({ ok: true });
  });

  return app;
}
