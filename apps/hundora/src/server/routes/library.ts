/** One's library, and whether a book is in there. Which library somebody has chosen is never sent to anybody else. */
import { Hono, type Context } from "hono";
import { eq } from "drizzle-orm";
import { createRateLimiter } from "@homelab/server-kit";
import type { Db } from "../db";
import { readerLibraries } from "../db/schema";
import { ApiError, notFound, readBody, str } from "../http";
import type { Libraries } from "../library";
import { me, type AppEnv } from "../viewer";
import type { LibraryAnswer, LibraryChoice } from "../../shared/api";
import { bookOf } from "./books";

export function libraryRoutes(db: Db, libraries: Libraries) {
  const app = new Hono<AppEnv>();
  const asks = createRateLimiter({ max: 120, windowMs: 60_000 });
  const mayAsk = (c: Context<AppEnv>) => { if (!asks.hit(String(me(c).id), Date.now())) throw new ApiError(409, "slow down"); };
  const mine = (readerId: number) => db.select().from(readerLibraries).where(eq(readerLibraries.readerId, readerId)).get();
  const said = <T>(answer: Promise<T>) => answer.catch((e: unknown) => { console.warn(`library: ${(e as Error).message}`); throw new ApiError(409, "the library database doesn't answer"); });

  app.get("/library", (c) => { const l = mine(me(c).id); return c.json(l ? { id: l.library, name: l.name, town: l.town } : null); });
  app.get("/libraries", async (c) => {
    mayAsk(c);
    return c.json(await said(libraries.search((c.req.query("q") ?? "").slice(0, 60))) satisfies LibraryChoice[]);
  });
  app.put("/library", async (c) => {
    mayAsk(c);
    const readerId = me(c).id;
    const b = await readBody(c);
    if (b.id === null) { db.delete(readerLibraries).where(eq(readerLibraries.readerId, readerId)).run(); return c.json({ ok: true }); }
    const l = await said(libraries.one(str(b, "id", 12)));
    if (!l) throw notFound("no such library");
    const row = { library: l.id, name: l.name, town: l.town };
    db.insert(readerLibraries).values({ readerId, ...row }).onConflictDoUpdate({ target: readerLibraries.readerId, set: row }).run();
    return c.json({ ok: true });
  });

  /** Asked for by itself, so that the book's page never waits for a library. Null: none is chosen. */
  app.get("/books/:id/library", async (c) => {
    const book = bookOf(db, c);
    const l = mine(me(c).id);
    if (!l) return c.json(null);
    mayAsk(c);
    const answer = await libraries.ask(l.library, book).catch((e: unknown) => { console.warn(`library: ${(e as Error).message}`); return null; });
    return c.json((answer ?? { name: l.name, town: l.town, at: Date.now(), link: null, direct: false, isbn: null, has: null, found: null }) satisfies LibraryAnswer);
  });

  return app;
}
