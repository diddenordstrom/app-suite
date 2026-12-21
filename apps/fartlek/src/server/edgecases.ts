/*
 * Edge cases for the planner: made-up runners from a first-timer with no history to 130 km a week, each toward a half and a
 * marathon 8 to 40 weeks out, both followed (every session run as planned) and planned ahead (block after block, nothing run).
 * Each road is checked against a few rules a coach would see at a glance; what breaks one is flagged. Not a test suite: a map
 * of where the engine does something odd, to talk about.
 *
 *   npm run edge -w apps/fartlek                  # the whole matrix, a summary and every flagged road
 *   npm run edge -w apps/fartlek -- beginner-0    # only runners whose name contains this
 *   npm run edge -w apps/fartlek -- --all         # every road, flagged or not
 *   npm run edge -w apps/fartlek -- --json <dir>  # roads.json, weeks.json and flags.json for a page, each {rows, meta}
 *   npm run edge -w apps/fartlek -- --baseline    # write edge-baseline.json: the flags each road may have (edgecases.test.ts)
 *
 * The baseline is a ratchet: edgecases.test.ts fails when a road gets a flag it doesn't have in the baseline, and says which
 * flags went away, so the baseline can be tightened with --baseline after a fix. Loosen it only on purpose, and say why in the
 * commit.
 */
import { simulate, type SimInput, type SimResult } from "./simulate";
import { addDays, todayIn, weekStartOf, type ISODate } from "../shared/dates";
import type { AwayPeriod } from "../shared/away";
import { RACE_PLAN } from "../shared/raceplan";
import { tolerance } from "../shared/blockplan";

interface Runner {
  name: string; note: string; history: number[]; runDays: number[]; pace: number; hr?: number; doubles?: SimInput["doubles"];
  /** Absence marked ahead, from the plan's first Monday. */
  away?: (start: ISODate) => AwayPeriod[];
  pain?: SimInput["pain"]; miss?: SimInput["miss"]; approach?: SimInput["approach"]; style?: SimInput["style"];
}

const steady = (km: number, weeks = 12) => Array.from({ length: weeks }, (_, i) => Math.round(km * [0.97, 1, 1.03, 1][i % 4] * 10) / 10);

export const RUNNERS: Runner[] = [
  { name: "beginner-0", note: "never run: no history at all, three days", history: [], runDays: [2, 4, 0], pace: 330 },
  { name: "beginner-10", note: "runs a little: about 10 km on three days", history: steady(10), runDays: [2, 4, 0], pace: 330 },
  { name: "novice-20", note: "20 km on three days", history: steady(20), runDays: [2, 4, 0], pace: 300 },
  { name: "steady-40", note: "40 km on four days", history: steady(40), runDays: [2, 4, 6, 0], pace: 270 },
  { name: "steady-60", note: "60 km on five days", history: steady(60), runDays: [1, 2, 4, 6, 0], pace: 250 },
  { name: "high-80", note: "80 km on six days", history: steady(80), runDays: [1, 2, 3, 4, 6, 0], pace: 235 },
  { name: "elite-100", note: "100 km on seven days, doubles on run days", history: steady(100), runDays: [0, 1, 2, 3, 4, 5, 6], pace: 220, doubles: "runs" },
  { name: "extreme-130", note: "130 km on seven days, doubles on run days", history: steady(130), runDays: [0, 1, 2, 3, 4, 5, 6], pace: 210, doubles: "runs" },
  { name: "comeback", note: "50 km, four weeks off, two short weeks back", history: [...steady(50, 6), 0, 0, 0, 0, 8, 12], runDays: [2, 4, 6, 0], pace: 265 },
  { name: "erratic", note: "all over the place: 10 to 60 km, a zero week", history: [10, 45, 5, 60, 0, 30, 15, 50, 20, 35, 8, 40], runDays: [2, 4, 6, 0], pace: 280 },
  { name: "spike", note: "steady 30 km, then a 60 km week just before", history: [...steady(30, 11), 60], runDays: [2, 4, 6, 0], pace: 285 },
  // Real life on top of the steady 40 km runner (docs/decisions/fartlek-edge-life.md): the same history, days and pace.
  // Pain stays out of the plan (Idag's readiness and the suggested change answer it): this road must stay the steady 40 km runner's.
  { name: "knee", note: "40 km on four days, a sore knee (4 of 10) the day after every other long run", history: steady(40), runDays: [2, 4, 6, 0], pace: 270,
    pain: { area: "knee", level: 4, everyLong: 2 } },
  { name: "mallorca", note: "40 km on four days, two weeks away with no running from the sixth week", history: steady(40), runDays: [2, 4, 6, 0], pace: 270,
    away: (start) => [{ from: addDays(start, 35), to: addDays(start, 48), kind: "off", label: "Mallorca" }] },
  { name: "weekends", note: "40 km on four days, away Friday to Sunday in the third week of every four", history: steady(40), runDays: [2, 4, 6, 0], pace: 270,
    away: (start) => Array.from({ length: 10 }, (_, k) => ({ from: addDays(start, 28 * k + 18), to: addDays(start, 28 * k + 20), kind: "off" as const, label: "Långhelg" })) },
  { name: "misses", note: "40 km on four days, every fifth planned run missed", history: steady(40), runDays: [2, 4, 6, 0], pace: 270, miss: { every: 5 } },
  // The runner's profile (docs/decisions/fartlek-training-styles.md): the steady 40 km runner, careful and very careful.
  { name: "careful-40", note: "40 km on four days, careful: 2:1, +8 % a week", history: steady(40), runDays: [2, 4, 6, 0], pace: 270, approach: "careful" },
  // Norsk tröskel (docs/decisions/fartlek-training-styles.md, step 10): the steady 40 and 60 km runners on the Norwegian-inspired style.
  { name: "norsk-40", note: "40 km on four days, Norsk tröskel", history: steady(40), runDays: [2, 4, 6, 0], pace: 270, style: "norsk" },
  { name: "norsk-60", note: "60 km on five days, Norsk tröskel", history: steady(60), runDays: [1, 2, 4, 6, 0], pace: 250, style: "norsk" },
  { name: "verycareful-40", note: "40 km on four days, very careful: 2:1, +6 % a week", history: steady(40), runDays: [2, 4, 6, 0], pace: 270, approach: "veryCareful" },
];

export const RACES = [
  { kind: "half", km: 21.0975, weeks: [8, 12, 16, 20, 28, 40] },
  { kind: "marathon", km: 42.195, weeks: [8, 12, 16, 20, 28, 40] },
] as const;

export interface Flag { id: string; text: string }
export interface EdgeResult { runner: Runner; kind: string; weeks: number; follow: boolean; sim: SimResult; flags: Flag[]; startKm: number; peakKm: number; peakLong: number | null }

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** The rules. Each looks at the road as a coach would; thresholds are generous on purpose, so a flag is worth a look. */
export function flagsOf(r: Omit<EdgeResult, "flags">): Flag[] {
  const f: Flag[] = [];
  const w = r.sim.weeks;
  const marathon = r.kind === "marathon";
  const add = (id: string, text: string) => f.push({ id, text });
  for (const n of r.sim.notes) if (n.includes("refused")) add("refused", n);
  if (w.length < r.weeks) add("short", `planned ${w.length} of ${r.weeks} weeks`);
  if (!w.length) return f;

  const builds = w.map((x, i) => ({ ...x, i })).filter((x) => x.role === "build");
  // Progression: the biggest build week of the last third against the first third, on roads of 12 weeks or more.
  if (r.weeks >= 12 && builds.length >= 6) {
    const third = Math.floor(w.length / 3);
    const early = Math.max(...builds.filter((x) => x.i < third).map((x) => x.km), 0);
    const late = Math.max(...builds.filter((x) => x.i >= w.length - third - 2).map((x) => x.km), 0);
    // A road that reached the line's top (RACE_PLAN.lineTop, from the runner's proven peak) and holds it is done climbing, not flat.
    // The proven peak as the engine reads it (`tolerance`: one spike counts at most 1.2 × the second biggest week).
    const proven = tolerance(r.runner.history.map((km, i) => ({ weekStart: `w${String(i).padStart(3, "0")}`, km }))).peakKm;
    const top = proven > 0 ? proven + Math.max(proven * RACE_PLAN.lineTop.share, RACE_PLAN.lineTop.km - proven * RACE_PLAN.lineTop.less) : Infinity;
    if (early > 0 && late < early * 1.1 && late < top * 0.95) add("flat", `no progression: early peak ${early} km, late peak ${late} km (top ${r1(top)})`);
  }
  // The weeks before the road (history, oldest first) and the road's own, so the first weeks are judged against what was run:
  // what the runner actually ran where the plan was followed (missed runs aren't a base), else what was planned.
  const kms = [...r.runner.history, ...w.map((x) => x.runKm ?? x.km)], h = r.runner.history.length;
  for (let i = 0; i < w.length; i++) {
    const cur = w[i];
    // A build week more than 40 % over the mean of the four weeks before it, history included: a single big week doesn't
    // make the base, as a max of the weeks before would let it. Empty weeks (a holiday) aren't a level: coming back to 70 % of
    // the level before them is the plan (docs/decisions/fartlek-edge-life.md).
    const base = r1(mean(kms.slice(Math.max(0, h + i - 4), h + i).filter((k) => k > 0)));
    if (cur.role === "build" && base >= 20 && cur.km > base * 1.4) add("jump", `${cur.weekStart}: ${cur.km} km after a mean of ${base} (+${Math.round((cur.km / base - 1) * 100)} %)`);
    if (i === 0) continue;
    const prev = w[i - 1];
    // A lighter week under 60 % of the week before it, or one two weeks after the last: the lighter weeks should ease, not stall the build.
    // A week the runner is away in is as small as the days left make it: the rules on its size don't judge it.
    const away = !!cur.away;
    if (!away && cur.role === "lighter" && w[i + 1]?.role !== "taper" && prev.km >= 10 && cur.km < prev.km * 0.6 - 0.5) add("lighterDeep", `${cur.weekStart}: lighter week ${cur.km} km after ${prev.km} (${Math.round((cur.km / prev.km) * 100)} %)`);
    if (cur.role === "lighter" && i >= 2 && w[i - 2].role === "lighter") add("lighterClose", `${cur.weekStart}: lighter week two weeks after the last`);
    // Two lighter weeks in a row: the engine means never to plan them (a lighter week due right after an easing becomes a build week).
    if (cur.role === "lighter" && prev.role === "lighter" && !(cur.away && prev.away)) add("lighterTwice", `${cur.weekStart}: a second lighter week in a row`);
    if (cur.role === "lighter" && cur.km > prev.km + 0.5) add("lighterUp", `${cur.weekStart}: lighter week ${cur.km} km after ${prev.km}`);
    if (cur.role === "taper" && !prev.away && cur.km > prev.km + 0.5) add("taperUp", `${cur.weekStart}: taper week ${cur.km} km after ${prev.km}`);
    if (cur.role === "build" && prev.role === "build" && cur.km < prev.km * 0.8) add("drop", `${cur.weekStart}: build week ${cur.km} km after ${prev.km}`);
  }
  for (const x of w) {
    if (!x.away && x.longKm != null && x.km >= 15 && x.longKm > x.km * 0.5) add("longShare", `${x.weekStart}: long run ${x.longKm} of ${x.km} km (${Math.round((x.longKm / x.km) * 100)} %)`);
    // A race plan's build weeks may end a week at −40 % (docs/decisions/fartlek-peak-line.md); past that, or a day past −55 %, is deep.
    if (x.endPct < -40 || x.formPct < -55) add("deep", `${x.weekStart}: form ${x.endPct} % at the end, ${x.formPct} % at the lowest`);
    if (x.role === "build" && x.km > 0 && x.km < 8) add("tiny", `${x.weekStart}: build week ${x.km} km`);
  }
  const longs = w.filter((x) => x.longKm != null).map((x) => x.longKm!);
  const peakLong = longs.length ? Math.max(...longs) : 0;
  if (marathon && r.weeks >= 12 && peakLong < 24) add("longLow", `longest run ${peakLong} km before a marathon`);
  if (!marathon && r.weeks >= 8 && peakLong < 12) add("longLow", `longest run ${peakLong} km before a half`);
  if (peakLong > (marathon ? 36 : 24)) add("longHigh", `longest run ${peakLong} km`);
  if (r.sim.race && r.sim.raceForm == null) add("raceForm", "no race-day form");
  // In % of fitness, as COACH.race (5–35 %), with some room each side.
  else if (r.sim.raceForm != null && (r.sim.raceForm < 0 || r.sim.raceForm > 40)) add("raceForm", `race-day form ${r.sim.raceForm} %`);
  // A marathon on less than 30 km a week, or a half under 15, at the peak: the plan never gets the runner ready.
  if (r.peakKm < (marathon ? 30 : 15)) add("peakLow", `peak week ${r.peakKm} km`);
  // A road that doesn't get the runner ready must say so (RaceRoad.reach, docs/decisions/fartlek-reach.md).
  if (f.some((x) => x.id === "longLow" || x.id === "peakLow") && !r.sim.reachSaid) add("reachSilent", "falls short of the race and doesn't say so");
  // Past 160 km, or three times what the runner did within 16 weeks: out of any coach's plan. Over a longer road the line's top
  // (RACE_PLAN.lineTop, up to about 30 km more for a small runner) is what holds the peak, on purpose.
  if (r.peakKm > 160 || (r.weeks <= 16 && r.startKm >= 10 && r.peakKm > r.startKm * 3)) add("peakHigh", `peak week ${r.peakKm} km from ${r.startKm}`);
  return f;
}

export async function runEdge(runner: Runner, race: (typeof RACES)[number], weeks: number, follow: boolean,
  start: ISODate = weekStartOf(addDays(todayIn("Europe/Stockholm"), 7), "monday")): Promise<EdgeResult> {
  // The simulator's own default start (or a fixed one, for the golden net), named so that absence can be placed from it.
  const sim = await simulate({
    history: runner.history, runDays: runner.runDays, longRunDay: 0, threshold: { pace: runner.pace, hr: runner.hr ?? 172 }, maxHr: 190, start,
    ...(runner.doubles ? { doubles: runner.doubles } : {}),
    ...(runner.away ? { away: runner.away(start) } : {}), ...(runner.pain ? { pain: runner.pain } : {}), ...(runner.miss ? { miss: runner.miss } : {}),
    ...(runner.approach ? { approach: runner.approach } : {}), ...(runner.style ? { style: runner.style } : {}),
    race: { inWeeks: weeks, distanceKm: race.km, priority: "A", day: 6 }, follow,
  });
  const startKm = r1(mean(runner.history.slice(-4)));
  const builds = sim.weeks.filter((x) => x.role === "build").map((x) => x.km);
  const longs = sim.weeks.filter((x) => x.longKm != null).map((x) => x.longKm!);
  const base = { runner, kind: race.kind, weeks, follow, sim, startKm, peakKm: builds.length ? Math.max(...builds) : 0, peakLong: longs.length ? Math.max(...longs) : null };
  return { ...base, flags: flagsOf(base) };
}

/** Every road of the matrix, in a fixed order; `only` keeps runners whose name contains it, or the runners named in a list. */
export async function runMatrix(only?: string | string[]): Promise<EdgeResult[]> {
  const out: EdgeResult[] = [];
  const keep = (name: string) => !only || (Array.isArray(only) ? only.includes(name) : name.includes(only));
  for (const runner of RUNNERS.filter((x) => keep(x.name))) {
    for (const race of RACES) for (const weeks of race.weeks) for (const follow of [true, false]) out.push(await runEdge(runner, race, weeks, follow));
  }
  return out;
}

/** A fixed Wednesday, so the matrix and its baseline can't change with the day it runs (the app reads the clock, not only `start`). */
export const EDGE_TODAY: ISODate = "2026-11-18";

/** Runs `fn` with the clock stopped at EDGE_TODAY (Date only, so timers still work), then puts the real one back. */
export async function atEdgeToday<T>(fn: () => Promise<T>): Promise<T> {
  const RealDate = Date, fixed = RealDate.parse(`${EDGE_TODAY}T10:00:00Z`);
  class FixedDate extends RealDate {
    constructor(...a: unknown[]) { super(...((a.length ? a : [fixed]) as [number])); }
    static now() { return fixed; }
  }
  globalThis.Date = FixedDate as DateConstructor;
  try { return await fn(); } finally { globalThis.Date = RealDate; }
}

export const roadId = (r: EdgeResult) => `${r.runner.name}|${r.kind}|${r.weeks}|${r.follow ? "run" : "ahead"}`;

/** The baseline: for each road, the flags it may have, sorted. */
export const baselineOf = (out: EdgeResult[]): Record<string, string[]> =>
  Object.fromEntries(out.map((r) => [roadId(r), [...new Set(r.flags.map((f) => f.id))].sort()]));

export const BASELINE_FILE = new URL("./edge-baseline.json", import.meta.url);

/**
 * The ratchet for some runners: roads that got a flag their baseline doesn't list (worse), and flags the baseline lists that
 * went away (better). Run by the edgecases*.test.ts files, a group of runners each so vitest runs them side by side.
 */
export async function ratchet(runners: string[]): Promise<{ worse: string[]; better: string[]; missing: string[] }> {
  const { readFileSync } = await import("node:fs");
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Record<string, string[]>;
  const now = baselineOf(await atEdgeToday(() => runMatrix(runners)));
  const worse: string[] = [], better: string[] = [];
  for (const [road, flags] of Object.entries(now)) {
    const allowed = new Set(baseline[road] ?? []);
    const added = flags.filter((f) => !allowed.has(f));
    if (added.length) worse.push(`${road}: ${added.join(", ")}`);
    const gone = [...allowed].filter((f) => !flags.includes(f));
    if (gone.length) better.push(`${road}: ${gone.join(", ")}`);
  }
  const missing = Object.keys(now).filter((road) => !(road in baseline));
  return { worse, better, missing };
}

/** The runner groups of the test files, every runner in one. */
export const RATCHET_GROUPS = [["beginner-0", "beginner-10", "novice-20", "knee"], ["steady-40", "steady-60", "comeback", "mallorca"], ["high-80", "elite-100", "extreme-130", "careful-40", "verycareful-40"], ["erratic", "spike", "weekends", "misses", "norsk-40", "norsk-60"]];

export function lineOf(r: EdgeResult): string {
  const mode = r.follow ? "run" : "ahead";
  return `${r.runner.name.padEnd(12)} ${r.kind.padEnd(8)} ${String(r.weeks).padStart(2)}w ${mode.padEnd(5)} start ${String(r.startKm).padStart(5)} · peak ${String(r.peakKm).padStart(5)} · long ${String(r.peakLong ?? "–").padStart(4)} · race ${String(r.sim.raceForm ?? "–").padStart(5)} · ${r.flags.length ? [...new Set(r.flags.map((x) => x.id))].join(" ") : "ok"}`;
}

if (process.argv[1]?.endsWith("edgecases.ts")) {
  const only = process.argv.slice(2).find((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--json");
  const all = process.argv.includes("--all");
  const t0 = Date.now();
  const out = await atEdgeToday(() => runMatrix(only));
  if (process.argv.includes("--baseline")) {
    if (only) throw new Error("--baseline writes the whole matrix: leave out the runner filter");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(BASELINE_FILE, `${JSON.stringify(baselineOf(out), null, 1)}\n`);
    console.log(`wrote ${BASELINE_FILE.pathname}`);
  }
  const jsonAt = process.argv.indexOf("--json");
  if (jsonAt > 0) {
    const { readFileSync, writeFileSync, mkdirSync } = await import("node:fs");
    const dir = process.argv[jsonAt + 1];
    mkdirSync(dir, { recursive: true });
    const meta = [{ label: "edgecases.ts", value: readFileSync(new URL(import.meta.url), "utf8"), type: "code", lang: "typescript" }, { label: "Run", value: new Date().toISOString() }];
    const idOf = roadId;
    const roads = out.map((r) => ({ road: idOf(r), runner: r.runner.name, note: r.runner.note, race: r.kind, weeks: r.weeks, mode: r.follow ? "run" : "ahead",
      startKm: r.startKm, peakKm: r.peakKm, peakLong: r.peakLong, raceForm: r.sim.raceForm, flagCount: new Set(r.flags.map((x) => x.id)).size, flags: [...new Set(r.flags.map((x) => x.id))].join(" ") }));
    const weeks = out.flatMap((r) => r.sim.weeks.map((w, i) => ({ road: idOf(r), i, weekStart: w.weekStart, role: w.role, km: w.km, longKm: w.longKm, formPct: w.formPct })));
    const flags = out.flatMap((r) => r.flags.map((f) => ({ road: idOf(r), runner: r.runner.name, flag: f.id, text: f.text })));
    for (const [name, rows] of [["roads", roads], ["weeks", weeks], ["flags", flags]] as const) writeFileSync(`${dir}/${name}.json`, JSON.stringify({ rows, meta }));
  }
  console.log(`# Edge cases: ${out.length} roads in ${Math.round((Date.now() - t0) / 1000)} s\n`);
  const counts = new Map<string, number>();
  for (const r of out) for (const id of new Set(r.flags.map((x) => x.id))) counts.set(id, (counts.get(id) ?? 0) + 1);
  console.log(`flagged ${out.filter((r) => r.flags.length).length} of ${out.length}: ${[...counts].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}\n`);
  for (const r of out) console.log(lineOf(r));
  console.log("");
  for (const r of out.filter((x) => all || x.flags.length)) {
    console.log(`## ${r.runner.name} (${r.runner.note}) · ${r.kind} in ${r.weeks} weeks · ${r.follow ? "followed" : "planned ahead"}`);
    console.log(`   km:   ${r.sim.weeks.map((x) => `${x.role[0]}${x.km}`).join(" ")}`);
    console.log(`   long: ${r.sim.weeks.map((x) => x.longKm ?? "–").join(" ")}`);
    for (const fl of r.flags.slice(0, 8)) console.log(`   ! ${fl.id}: ${fl.text}`);
    if (r.flags.length > 8) console.log(`   … ${r.flags.length - 8} more`);
    console.log("");
  }
}
