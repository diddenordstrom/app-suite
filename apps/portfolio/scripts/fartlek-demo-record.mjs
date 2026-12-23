#!/usr/bin/env node
/**
 * Record what Fartlek's API answers a demo account, for the screens on the /fartlek page. How to run it and
 * what it changes: src/client/fartlek-demo/README.md.
 *   node apps/portfolio/scripts/fartlek-demo-record.mjs [baseUrl]
 */
/* global fetch, console */
import { writeFile } from "node:fs/promises";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/client/fartlek-demo/recording");
const GOALS = { A: 3 * 3600 + 45 * 60, B: 3600 + 46 * 60 };

const demo = await fetch(`${BASE}/demo`, { redirect: "manual" });
const cookie = demo.headers.get("set-cookie")?.match(/demo_sid=[^;]+/)?.[0];
if (!cookie) throw new Error(`no demo from ${BASE}/demo (status ${demo.status}): demo off, or more than 5 starts this hour`);

async function api(p, body) {
  const r = await fetch(`${BASE}/api${p}`, {
    method: body ? "PUT" : "GET",
    headers: { cookie, origin: BASE, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${p}: ${r.status} ${await r.text()}`);
  return r.json();
}

const me = await api("/auth/me");
if (me.authMode !== "demo") throw new Error(`not a demo session (${me.authMode}); refusing to record a real account`);

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
/** Monday of the day's week; the demo's weeks start on Monday. */
const monday = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

for (const race of await api("/races")) await api(`/races/${race.id}`, { ...race, goalSeconds: GOALS[race.priority] });

const { today } = await api("/home");
const week = monday(today);
const monthFrom = monday(`${today.slice(0, 7)}-01`);
const [y, m] = today.split("-").map(Number);
const monthTo = addDays(monday(iso(new Date(Date.UTC(y, m, 0)))), 6);
// The newest threshold run whose laps match the plan's steps: another one asks the runner to sort them out.
const runs = (await api("/activities?limit=60")).items.filter((a) => a.id.includes("threshold"));
let run;
for (const r of runs) {
  const { planned } = await api(`/activities/${encodeURIComponent(r.id)}`);
  if (planned && !planned.suggestion) { run = r; break; }
}
if (!run) throw new Error("no threshold run with matching laps in the demo");
const activity = `/activities/${encodeURIComponent(run.id)}`;

// Every GET the screens in screens.ts make. One that is missing shows up in the browser console.
const paths = [
  "/settings", "/tours", "/garmin", "/away", "/blocks", "/home", "/power", "/fuel/trained", "/workouts/step-refs",
  `/plan?from=${week}&to=${addDays(week, 6)}`, `/plan?from=${monthFrom}&to=${monthTo}`, `/plan?from=${today}&to=${today}`,
  "/races", "/races/results", "/races/hints", "/races/predictions",
  activity, `${activity}/same-session`,
  "/trends?range=6m", "/trends/same-sessions", "/gym/stats?weeks=8", "/gym/sessions?limit=1",
];
const responses = {};
for (const p of paths) responses[p] = await api(p);

// The demo has not run this week's first session; the card about it would hide what the page is showing.
responses["/home"].missed = [];

const marathon = responses["/races"].find((r) => r.priority === "A");
const { current } = responses["/races/predictions"].predictions.find((p) => p.raceId === marathon.id);
const forecast = {
  seconds: current.seconds,
  goalSeconds: marathon.goalSeconds,
  weeksLeft: Math.floor((Date.parse(marathon.date) - Date.parse(today)) / (7 * 86400000)),
  estimates: current.estimates.map(({ model, seconds }) => ({ model, seconds })),
};

// No account details or free text travel with the recording.
const clean = (k, v) => (["sub", "email", "userId", "user"].includes(k) ? undefined : (k === "note" || k === "notes") && typeof v === "string" ? null : v);
const save = async (file, data) => {
  const json = JSON.stringify(data, clean);
  await writeFile(path.join(OUT, file), `${json}\n`);
  console.log(`${file}: ${(json.length / 1024).toFixed(0)} KB`);
};
await save("api.json", { today, activity: run.id, responses });
await save("forecast.json", forecast);
