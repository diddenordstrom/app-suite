import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { createAuth, createPasskeys } from "@homelab/server-kit";
import { createCatalogue, noCatalogue, type Catalogue } from "./catalogue";
import type { Config } from "./config";
import type { Db } from "./db";
import { passkeys, sessions, users } from "./db/schema";
import { ApiError } from "./http";
import { viewerMiddleware, type AppEnv } from "./viewer";
import { accountRoutes } from "./routes/account";
import { bookRoutes } from "./routes/books";
import { clubRoutes } from "./routes/clubs";
import { feedRoutes } from "./routes/feed";
import { goalRoutes } from "./routes/goals";
import { importRoutes } from "./routes/import";
import { listRoutes } from "./routes/lists";
import { monthRoutes } from "./routes/month";
import { passkeyRoutes } from "./routes/passkeys";
import { peopleRoutes } from "./routes/people";
import { reviewRoutes } from "./routes/reviews";
import { seriesRoutes } from "./routes/series";
import { readingRoutes } from "./routes/reading";

/** A demo calls no catalogue: it only finds the books it came with. */
export function createApp(db: Db, config: Config, catalogue: Catalogue = config.authMode === "demo" ? noCatalogue : createCatalogue()) {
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
  const keys = createPasskeys(db, config, { passkeys }, { name: "Hundöra" });
  api.route("/", accountRoutes(db, config, keys.count));
  api.route("/passkeys", passkeyRoutes(db, config, keys));
  api.route("/clubs", clubRoutes(db, config));

  api.route("/clubs", monthRoutes(db));
  api.route("/", feedRoutes(db));
  api.route("/books", bookRoutes(db, catalogue));
  api.route("/", reviewRoutes(db));
  api.route("/", readingRoutes(db));
  api.route("/", peopleRoutes(db));
  api.route("/import", importRoutes(db, catalogue));
  api.route("/lists", listRoutes(db));
  api.route("/", goalRoutes(db));
  api.route("/series", seriesRoutes(db, catalogue));

  app.route("/api", api);
  return app;
}
