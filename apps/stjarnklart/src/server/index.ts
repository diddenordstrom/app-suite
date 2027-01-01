import fs from "node:fs";
import { serve } from "@hono/node-server";
import { createPush, serveClient, startTicker } from "@homelab/server-kit";
import { createApp } from "./app";
import { createAurora } from "./aurora";
import { createClouds } from "./clouds";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { pushKeys, pushSubscriptions } from "./db/schema";
import { createLight } from "./light";
import { createNotice } from "./notice";
import { createStation } from "./station";
import { createStore } from "./store";

const config = loadConfig();
const db = createDb(config.databasePath);
const store = createStore(db);
const clouds = createClouds(config.forecastUrl);
const station = createStation(config.orbitUrl);
const light = createLight(config.atlasUrl);
const aurora = createAurora(config.spaceWeatherUrl);
const push = createPush(db, config, { pushSubscriptions, pushKeys });
const app = createApp(db, config, { store, clouds, station, light, aurora, push });

startTicker(createNotice(store, clouds, station, light, aurora, push).tick, 5 * 60_000);

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode})`));
