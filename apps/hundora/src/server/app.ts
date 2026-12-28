import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { createAuth } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import { sessions, users } from "./db/schema";
import { ApiError } from "./http";
import { viewerMiddleware, type AppEnv } from "./viewer";
import { accountRoutes } from "./routes/account";
import { clubRoutes } from "./routes/clubs";

export function createApp(db: Db, config: Config) {
  const app = new Hono();
  const api = new Hono<AppEnv>();

  api.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: "internal error" }, 500);
  });

  api.use("*", csrf({ origin: config.publicUrl }));
  api.get("/health", (c) => c.json({ ok: true }));
  const auth = createAuth(db, config, { users, sessions });
  api.route("/auth", auth.routes());

  api.use("*", viewerMiddleware(db, config, auth));
  api.route("/", accountRoutes(db, config, () => 0));
  api.route("/clubs", clubRoutes(db, config));

  app.route("/api", api);
  return app;
}
