import fs from "node:fs";
import { serve } from "@hono/node-server";
import { serveClient } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { createNotes } from "./notes";
import { createTranscriber } from "./transcriber";

const config = loadConfig();
const db = createDb(config.databasePath);
const notes = createNotes(db);
const transcriber = createTranscriber(notes, config.transcribeUrl);
const app = createApp(db, notes, config, { onRecording: () => void transcriber.kick() });

notes.cleanup(Date.now());
setInterval(() => notes.cleanup(Date.now()), 6 * 3600_000).unref();
transcriber.start();

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode}, transcription=${config.transcribeUrl ? "on" : "off"})`));
