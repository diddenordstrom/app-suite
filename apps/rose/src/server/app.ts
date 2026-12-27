import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { clientIp, createRateLimiter } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import { subscribers } from "./db/schema";

const EMAIL = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\.]{2,}$/;

/** Prints are drawn in the browser; the server only knows of the newsletter and where to buy a coffee. */
export function createApp(db: Db, config: Config, now: () => number = Date.now) {
  const app = new Hono();
  const limiter = createRateLimiter({ max: 10, windowMs: 60 * 60_000 });
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.get("/api/config", (c) => c.json({ coffeeUrl: config.coffeeUrl }));

  app.use("/api/newsletter/*", bodyLimit({ maxSize: 4096 }));
  app.post("/api/newsletter/join", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { email?: unknown; lang?: unknown } | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !EMAIL.test(email)) return c.json({ error: "email" }, 400);
    if (!limiter.hit(clientIp(c), now())) return c.json({ error: "limited" }, 429);
    // The same answer whether the address was there or not, so nobody can find out who is on the list.
    db.insert(subscribers).values({ email, lang: body?.lang === "en" ? "en" : "sv", token: randomBytes(24).toString("hex"), createdAt: new Date(now()) }).onConflictDoNothing().run();
    return c.json({ ok: true });
  });
  app.post("/api/newsletter/leave", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
    if (typeof body?.token !== "string" || !/^[0-9a-f]{48}$/.test(body.token)) return c.json({ error: "token" }, 400);
    db.delete(subscribers).where(eq(subscribers.token, body.token)).run();
    return c.json({ ok: true });
  });
  app.all("/api/*", (c) => c.json({ error: "not found" }, 404));
  return app;
}
