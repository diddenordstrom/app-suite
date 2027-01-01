import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { clientIp, createRateLimiter, type Passkeys } from "@homelab/server-kit";
import type { Config } from "../config";
import type { Db } from "../db";
import { readers } from "../db/schema";
import { ApiError, conflict, forbidden, notFound, readBody } from "../http";
import { me, rememberReader, type AppEnv } from "../viewer";

export function passkeyRoutes(db: Db, config: Config, keys: Passkeys) {
  const app = new Hono<AppEnv>();
  const tries = createRateLimiter({ max: 40, windowMs: 10 * 60_000 });
  // A demo is gone in two hours; a passkey for it would stay in the phone.
  app.use("*", async (_, next) => { if (config.authMode === "demo") throw forbidden("not in a demo"); await next(); });

  app.get("/", (c) => c.json(keys.list(me(c).id)));
  app.post("/options", async (c) => c.json(await keys.registrationOptions(c, me(c))));
  app.post("/", async (c) => {
    if (!(await keys.register(c, me(c).id, await readBody(c)))) throw conflict("that passkey could not be saved");
    return c.json({ ok: true });
  });
  app.delete("/:id", (c) => {
    if (!keys.remove(me(c).id, c.req.param("id"))) throw notFound();
    return c.json({ ok: true });
  });

  app.post("/sign-in/options", async (c) => {
    if (!tries.hit(clientIp(c), Date.now())) throw new ApiError(409, "too many tries, wait a while");
    return c.json(await keys.signInOptions(c));
  });
  app.post("/sign-in", async (c) => {
    const id = await keys.signIn(c, await readBody(c));
    const reader = id === null ? undefined : db.select().from(readers).where(eq(readers.id, id)).get();
    if (!reader) throw new ApiError(401, "that passkey isn't known here");
    await rememberReader(c, config, reader.token);
    return c.json({ ok: true });
  });

  return app;
}
