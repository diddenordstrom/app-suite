import { Hono } from "hono";

/** Pil's API so far: only a health check. index.ts adds the built client. */
export function createApp() {
  const app = new Hono();
  app.get("/api/health", (c) => c.json({ ok: true }));
  return app;
}
