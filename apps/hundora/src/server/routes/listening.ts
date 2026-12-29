import { Hono, type Context } from "hono";
import { createRateLimiter } from "@homelab/server-kit";
import type { Catalogue } from "../catalogue";
import type { Config } from "../config";
import type { Db } from "../db";
import { ApiError, conflict, forbidden, idParam, int, notFound, readBody, str } from "../http";
import { dressImported, take } from "../import";
import { ListeningError, type ListeningService } from "../listening";
import { me, type AppEnv } from "../viewer";

export function listeningRoutes(db: Db, config: Config, catalogue: Catalogue, service: ListeningService) {
  const app = new Hono<AppEnv>();
  const tries = createRateLimiter({ max: 20, windowMs: 3600_000 });
  // A demo has nobody's server, and asks nobody.
  app.use("*", async (_, next) => { if (config.authMode === "demo") throw forbidden("not in a demo"); await next(); });
  /** What went wrong in one word, which the app puts in the reader's own. */
  const told = async <T>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw e instanceof ListeningError ? new ApiError(400, e.why) : e; } };
  const slowly = (c: Context<AppEnv>) => { const r = me(c); if (!tries.hit(String(r.id), Date.now())) throw new ApiError(409, "slow down"); return r; };

  app.get("/", (c) => c.json(service.state(me(c).id)));
  app.post("/", async (c) => {
    const reader = slowly(c);
    const b = await readBody(c);
    await told(() => service.connect(reader.id, str(b, "url", 300), str(b, "key", 4000)));
    return c.json(service.state(reader.id));
  });
  app.patch("/", async (c) => {
    const reader = me(c);
    const b = await readBody(c);
    service.set(reader.id, { ...(typeof b.moves === "boolean" && { moves: b.moves }), ...(typeof b.shelves === "boolean" && { shelves: b.shelves }), ...(typeof b.asks === "boolean" && { asks: b.asks }) });
    return c.json(service.state(reader.id));
  });
  app.delete("/", (c) => { service.disconnect(me(c).id); return c.json({ ok: true }); });

  /** When the app is opened. Answers when it is known, so that the page can be drawn again. */
  app.post("/sync", async (c) => { const { id } = me(c); await service.sync(id); return c.json(service.state(id)); });

  app.patch("/books/:id", async (c) => {
    const b = await readBody(c);
    const change = { ...(b.skip !== undefined && { skip: Math.min(50, int(b.skip, "skip")) }), ...(typeof b.follow === "boolean" && { follow: b.follow }) };
    if (!Object.keys(change).length || !service.setBook(me(c).id, idParam(c, "id"), change)) throw notFound();
    return c.json({ ok: true });
  });

  /** Books that were finished there before: looked at first, and brought along when the reader says so. */
  const over = async (readerId: number) => { const found = await told(() => service.finishedThere(readerId)); if (!found) throw conflict("not connected"); return found; };
  app.get("/finished", async (c) => c.json({ books: (await over(slowly(c).id)).take.map((b) => ({ title: b.title, author: b.author, endedOn: b.endedOn })) }));
  app.post("/finished", async (c) => {
    const reader = slowly(c);
    const { take: list } = await over(reader.id);
    void dressImported(db, catalogue, take(db, reader.id, list)).catch((e: unknown) => console.warn(`listening: ${(e as Error).message}`));
    return c.json({ count: list.length });
  });

  return app;
}
