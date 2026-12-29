import fs from "node:fs";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createDemo, serveClient, startTicker } from "@homelab/server-kit";
import { createApp } from "./app";
import { createCatalogue } from "./catalogue";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { openDemo } from "./demo";
import { createListening } from "./listening";
import { createTips } from "./tips";
import { createTrending } from "./trending";

const config = loadConfig();
const db = createDb(config.databasePath);
const listening = createListening(db, config);
const catalogue = createCatalogue();
const trending = createTrending(catalogue);
const tips = createTips(db, catalogue);
const api = createApp(db, config, catalogue, listening, undefined, trending, tips);
// Asked for before anybody looks, so that the front page doesn't grow under their thumb.
void trending();
tips();
startTicker(async () => { await tips().asked; }, 15 * 60_000);
startTicker(listening.syncAll, 10 * 60_000);

const app = new Hono();
// Demo routing goes first, so demo visitors never reach the real app or database.
if (config.demo.enabled) {
  createDemo({ dir: config.demo.dir, secret: config.sessionSecret, secure: config.production, open: (file, fresh) => openDemo(file, fresh, config) })
    .mount(app).startSweeper();
}
app.route("/", api);

// In production the API also serves the built PWA.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode}, demo=${config.demo.enabled ? "on" : "off"})`));
