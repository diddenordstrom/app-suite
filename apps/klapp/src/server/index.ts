import fs from "node:fs";
import { serve } from "@hono/node-server";
import { serveClient } from "@homelab/server-kit";
import { createApp, sweep } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";

const config = loadConfig();
const db = createDb(config.databasePath);
const app = createApp(db);

sweep(db, Date.now());
setInterval(() => sweep(db, Date.now()), 60 * 60_000).unref();

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port}`));
