import fs from "node:fs";
import { serve } from "@hono/node-server";
import { serveClient, startTicker } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";

const config = loadConfig();
const app = createApp(createDb(config.databasePath), config);

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

startTicker(app.tick);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode}, kvitt=${config.kvitt.url && config.kvitt.key ? "on" : "off"})`));
