import fs from "node:fs";
import { serve } from "@hono/node-server";
import { serveClient } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";

const config = loadConfig();
const app = createApp(createDb(config.databasePath), config);

// In production the API also serves the built PWA.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode}, demo=${config.demo.enabled ? "on" : "off"})`));
