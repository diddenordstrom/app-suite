import fs from "node:fs";
import { serve } from "@hono/node-server";
import { createPush, serveClient, startTicker } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { pushKeys, pushSubscriptions } from "./db/schema";
import { createNotes } from "./notes";
import { createDiary } from "./diary";
import { createNudge } from "./nudge";
import { createPeople } from "./people";
import { createReminders } from "./reminders";
import { createTranscriber } from "./transcriber";

const config = loadConfig();
const db = createDb(config.databasePath);
const notes = createNotes(db);
const transcriber = createTranscriber(notes, config.transcribeUrl);
const push = createPush(db, config, { pushSubscriptions, pushKeys });
const app = createApp(db, notes, config, { push, onRecording: () => void transcriber.kick() });

notes.listsToTags(Date.now());
notes.cleanup(Date.now());
setInterval(() => notes.cleanup(Date.now()), 6 * 3600_000).unref();
transcriber.start();
startTicker(createReminders(notes, push).tick);
startTicker(createNudge(notes, createPeople(db), push).tick);
startTicker(createDiary(notes, createPeople(db), push).tick);

// In production the server also serves the built page.
if (fs.existsSync("dist/client")) serveClient(app);

serve({ fetch: app.fetch, port: config.port }, (i) => console.log(`listening on :${i.port} (auth=${config.authMode}, transcription=${config.transcribeUrl ? "on" : "off"})`));
