import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { createAuth, createCipher, createPasskeys, createPush, type AuthUser, type Push } from "@homelab/server-kit";
import { createCatalogue, noCatalogue, type Catalogue } from "./catalogue";
import type { Config } from "./config";
import type { Db } from "./db";
import { createLibraries, demoLibraries, type Libraries } from "./library";
import { createListening, type ListeningService } from "./listening";
import { passkeys, pushKeys, pushSubscriptions, sessions, users } from "./db/schema";
import { ApiError } from "./http";
import { createTrending, type Trending } from "./trending";
import { me, viewerMiddleware, type AppEnv } from "./viewer";
import { accountRoutes } from "./routes/account";
import { bookRoutes } from "./routes/books";
import { clubRoutes } from "./routes/clubs";
import { diaryRoutes } from "./routes/diary";
import { feedRoutes } from "./routes/feed";
import { goalRoutes } from "./routes/goals";
import { importRoutes } from "./routes/import";
import { listeningRoutes } from "./routes/listening";
import { libraryRoutes } from "./routes/library";
import { listRoutes } from "./routes/lists";
import { loanRoutes } from "./routes/loans";
import { monthRoutes } from "./routes/month";
import { passkeyRoutes } from "./routes/passkeys";
import { peopleRoutes } from "./routes/people";
import { reviewRoutes } from "./routes/reviews";
import { seriesRoutes } from "./routes/series";
import { todayRoutes } from "./routes/today";
import { readingRoutes } from "./routes/reading";

export const pushFor = (db: Db, config: Config): Push => createPush(db, config, { pushSubscriptions, pushKeys }, { cipher: createCipher(config.sessionSecret) });

/** A demo calls no catalogue and no library: it finds the books it came with, and has a library of its own. */
export function createApp(db: Db, config: Config, catalogue: Catalogue = config.authMode === "demo" ? noCatalogue : createCatalogue(), listening: ListeningService = createListening(db, config), libraries: Libraries = config.authMode === "demo" ? demoLibraries() : createLibraries(), trending: Trending = createTrending(catalogue), push: Push = pushFor(db, config)) {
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
  api.route("/", accountRoutes(db, config, keys.count, listening));
  api.route("/passkeys", passkeyRoutes(db, config, keys));
  api.route("/clubs", clubRoutes(db, config));

  api.route("/clubs", monthRoutes(db));
  api.route("/", feedRoutes(db, listening));
  api.route("/books", bookRoutes(db, catalogue, listening));
  api.route("/", reviewRoutes(db));
  api.route("/", readingRoutes(db, listening));
  api.route("/", todayRoutes(db, listening));
  // What is shared asks for an account. Here the one who is told is a reader. (Also matches /push itself.)
  api.use("/push/*", async (c, next) => { c.set("user", { id: me(c).id } as AuthUser); await next(); });
  api.route("/", push.routes() as unknown as Hono<AppEnv>);
  api.route("/", loanRoutes(db));
  api.route("/", libraryRoutes(db, libraries));
  api.route("/", peopleRoutes(db));
  api.route("/listening", listeningRoutes(db, config, catalogue, listening));
  api.route("/import", importRoutes(db, catalogue));
  api.route("/lists", listRoutes(db));
  api.route("/", goalRoutes(db));
  api.route("/", diaryRoutes(db, catalogue, trending));
  api.route("/series", seriesRoutes(db, catalogue));

  app.route("/api", api);
  return app;
}
