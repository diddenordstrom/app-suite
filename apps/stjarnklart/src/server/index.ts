import fs from "node:fs";
import { serve } from "@hono/node-server";
import { createPush, serveClient, startTicker } from "@homelab/server-kit";
import { createApp } from "./app";
import { createClouds } from "./clouds";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { pushKeys, pushSubscriptions } from "./db/schema";
import { createNotice } from "./notice";
import { createStore } from "./store";

const config = loadConfig();
const db = createDb(config.databasePath);
const store = createStore(db);
const clouds = createClouds(config.forecastUrl);
const push = createPush(db, config, { pushSubscriptions, pushKeys });
const app = createApp(db, config, { store, clouds, push });

startTicker(createNotice(store, clouds, push).tick, 5 * 60_000);

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode})`));
