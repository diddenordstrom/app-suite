/*
 * The plan simulator (docs/decisions/fartlek-simulator.md): a made-up runner's history put into an in-memory database,
 * then "Skapa block" run block after block up to the race through the real app, with every planned session run as
 * planned in between and the clock moved on. What comes out is the whole road as the app would plan it for a runner
 * who follows it: weeks, sessions, km, long runs, form. No real data is read or written.
 *
 * Used by `npm run sim -w apps/fartlek -- <runner.json>` and by POST /api/sim.
 */
import { createHash } from "node:crypto";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { pinToday } from "./analysis";
import type { AwayPeriod } from "../shared/away";
import { addDays, daysBetween, todayIn, weekday, weekStartOf, type ISODate } from "../shared/dates";
import { thresholdReps, type SuggestItem } from "../shared/nextweek";
import { plannedLoad } from "../shared/load";
import type { BlockSuggestion, WeekRole } from "../shared/blockplan";
import type { RaceRoad } from "../shared/raceplan";
import { PAIN_AREAS, type Approach, type CrossDay, type GymMin, type StyleId, type Workout } from "../shared/types";
import type { TuningOverrides } from "../shared/tuning";
import { r1 } from "../shared/num";
import { plannedKmOf } from "../shared/compliance";
import * as repo from "./repo";

export interface SimInput {
  /** Run km per week before the plan starts, oldest first (the last one is the week before). Up to 26 weeks. */
  history: number[];
  runDays?: number[];
  longRunDay?: number;
  /** The quality day (settings `qualityDay`, 0 = Sunday); none by default. */
  qualityDay?: number;
  gymDays?: number[];
  crossDays?: CrossDay[];
  /** Minutes of a gym session; missing = 60. */
  gymMin?: GymMin;
  doubles?: "off" | "gym" | "all" | "runs";
  /** Threshold pace (s/km) and heart rate. */
  threshold?: { pace: number; hr: number };
  maxHr?: number;
  /** The race the plan leads to: in its `inWeeks`th week from the start, on `day` (weekday, 0 = Sunday, the default). */
  race?: { inWeeks: number; distanceKm?: number; goalSeconds?: number; priority?: "A" | "B"; day?: number;
    /** The runner's cap on a build week's km (`races.peak_km`, docs/decisions/fartlek-long-run-ceiling.md); none by default. */
    peakKm?: number };
  /** Weeks to plan without a race (default 12). */
  weeks?: number;
  /** The rhythm asked for where no race decides it. */
  rhythm?: "2:1" | "3:1";
  /** The answer to the race-pace question of the race-specific phase. */
  racePace?: "prediction" | "goal";
  /** Say yes to "add a run day" (the first day offered, or doubles when that is all it offers). */
  acceptAdvice?: boolean;
  /** The plan's first Monday; default the next one. */
  start?: ISODate;
  /** Engine tuning overrides, as an admin saves them in the developer settings (shared/tuning.ts). */
  tuning?: TuningOverrides;
  /** Known absence marked ahead (docs/decisions/fartlek-life-calendar.md): periods of days, as `POST /api/away` takes them. */
  away?: AwayPeriod[];
  /**
   * A runner who feels it after long runs: pain of `level` in `area`, logged the day after every `everyLong`th long run run
   * (the first counts), as Idag's pain log takes it. Only when the plan is followed.
   */
  pain?: { area: (typeof PAIN_AREAS)[number]; level: number; everyLong: number };
  /** A runner who misses sessions: every `every`th planned run is not run (the race always is). Only when the plan is followed. */
  miss?: { every: number };
  /**
   * false: "Skapa block" block after block from the plan's start without running anything in between (the clock stays the day
   * before the start), as a runner who plans the road ahead does. Default true: every session run as planned.
   */
  follow?: boolean;
  /** The runner's approach, which sets the governor's profile (docs/decisions/fartlek-training-styles.md); normal by default. */
  approach?: Approach;
  /** The runner's training style (docs/decisions/fartlek-training-styles.md); Fartlek's by default. */
  style?: StyleId;
}

export interface SimWeek {
  weekStart: ISODate; block: string; role: WeekRole; phase: string | null;
  km: number; longKm: number | null;
  /** The planned time of the week's runs (seconds), each at the time that gives its planned load: km ÷ this is the mean planned pace. */
  runSecs: number;
  /** The sessions as short codes: E8 easy, L21 long, T9 threshold [reps], F6 fartlek, G60 gym, X45 cross-training, ² a double. */
  sessions: string;
  /**
   * Every planned item in full, for the golden net (docs/decisions/fartlek-training-styles.md): weekday, code, and a short
   * hash of its steps, so a change in a warm-up or a rep shows even where the code stays the same.
   */
  plan: string;
  /** The deepest daily form in the week and the form the day after it, as shares of fitness, and fitness at its end. */
  formPct: number; endPct: number; ctl: number;
  /** Known absence in the week: each period's kind and its days in the week ("off4 easy3"); null = none. */
  away: string | null;
  /** The km actually run in the week (planned less missed runs); null when the plan isn't followed. */
  runKm: number | null;
  /** Pain entries logged in the week, and runs missed. */
  pain: number; missed: number;
}
export interface SimResult {
  start: ISODate; race: { date: ISODate; distanceKm: number } | null;
  weeks: SimWeek[];
  /** Form on race day, and what the planner said along the way (run days added, refusals). */
  raceForm: number | null; notes: string[];
  /** The race plan's skeleton as first shown (phases and km per week), when the race has one. */
  road: RaceRoad | null;
  /** Whether any road shown along the way said the plan doesn't get the runner ready (`RaceRoad.reach`). */
  reachSaid: boolean;
  /** Why each block looks as it does: the engine's chosen try, and every try with its km per week and verdict. */
  blocks: { start: ISODate; chosen: string; tolerance: number; kmBefore: number[]; form: number; tries: string[] }[];
}

const ORIGIN = "http://localhost:5173";
const MAX_WEEKS = 40;

/** A week's km over its run days: the long run about a third, one faster run, the rest easy. */
export function runsOf(km: number, days: ISODate[], longDay: ISODate) {
  if (km <= 0 || !days.length) return [];
  const long = days.length > 1 ? km * 0.34 : km;
  const others = days.filter((d) => d !== longDay);
  const each = others.length ? (km - long) / others.length : 0;
  return days.map((d, i) => ({
    date: d, km: r1(d === longDay ? long : each),
    kind: d === longDay ? "long" as const : i === 0 ? "threshold" as const : "easy" as const,
  }));
}

const code = (it: SuggestItem) => {
  const mark = it.double ? "²" : "";
  if (it.type === "strength") return `G${it.durationMin}`;
  if (it.type === "cross") return `X${it.durationMin}`;
  if (it.type === "threshold" && it.vo2) {
    const reps = it.steps?.items.find((x) => x.kind === "repeat");
    return `V${it.km}${reps?.kind === "repeat" ? `[${reps.times}x${reps.work.min}]` : ""}${mark}`;
  }
  if (it.type === "threshold") {
    const reps = thresholdReps(it.steps);
    const what = it.blueprint ? it.blueprint.split(":")[0] : reps ? `${reps.reps}x${Math.round(reps.min)}` : "";
    return `T${it.km}${what ? `[${what}]` : ""}${mark}`;
  }
  if (it.type === "fartlek") return `F${it.km}${mark}`;
  return `${it.type === "long" ? "L" : "E"}${it.km}${it.type === "easy" && it.steps ? "s" : ""}${mark}`;
};

/** An item with its weekday (0 = Sunday) and its steps' hash: `3:T9[3x8]#a1b2c3`. */
export const planCode = (it: SuggestItem) => `${weekday(it.date)}:${code(it)}${it.steps ? `#${createHash("sha1").update(JSON.stringify(it.steps)).digest("hex").slice(0, 6)}` : ""}`;

export async function simulate(input: SimInput): Promise<SimResult> {
  const db = createDb(":memory:");
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const start = input.start ?? weekStartOf(addDays(todayIn("Europe/Stockholm"), 7), "monday");
  let today = addDays(start, -1);
  pinToday(db, () => today);
  const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });
  const get = async <T>(p: string) => {
    const res = await app.request(p);
    if (!res.ok) throw new Error(`${p}: ${res.status} ${await res.text()}`);
    return res.json() as Promise<T>;
  };
  const send = async (p: string, body: unknown, method = "POST") => {
    const res = await app.request(p, json(body, method));
    if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${await res.text()}`);
    return res.json() as Promise<Record<string, unknown>>;
  };
  const q = (sql: string, ...args: unknown[]) => db.$client.prepare(sql).run(...args);
  let n = 0;
  const run = (date: ISODate, kind: string, km: number, secs: number, hr: number) =>
    q(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run)
       values (1, ?, ?, 'running', ?, ?, ?, ?, ?, 1)`, `sim:${++n}`, kind, `${date} 07:00:00`, date, Math.round(km * 1000), Math.round(secs), hr);
  const other = (date: ISODate, typeKey: string, min: number) =>
    q(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run)
       values (1, ?, ?, ?, ?, ?, 0, ?, null, 0)`, `sim:${++n}`, typeKey, typeKey, `${date} 18:00:00`, date, min * 60);

  // The runner.
  const runDays = input.runDays ?? [2, 4, 6, 0], longRunDay = input.longRunDay ?? 0;
  const thr = input.threshold ?? { pace: 270, hr: 170 };
  const settings = await get<Record<string, unknown>>("/api/settings");
  await send("/api/settings", { ...settings, runDays, longRunDay, gymDays: input.gymDays ?? [], crossDays: input.crossDays ?? [], gymMin: input.gymMin ?? 60, doubles: input.doubles ?? "off", ...(input.qualityDay != null ? { qualityDay: input.qualityDay } : {}), maxHr: input.maxHr ?? null, approach: input.approach ?? "normal", style: input.style ?? "fartlek" }, "PUT");
  for (const p of input.away ?? []) await send("/api/away", p);
  if (input.tuning) await send("/api/admin/tuning", { values: input.tuning }, "PUT");
  await send("/api/thresholds", { effectiveDate: addDays(start, -400), paceSecPerKm: thr.pace, hr: thr.hr });
  const hr = { easy: thr.hr - 24, long: thr.hr - 22, threshold: thr.hr - 6 };
  // Every run takes the time that gives it the load the planner counted on (rTSS from pace), so the simulated form
  // is the planned form: hours × (threshold / pace)² × 100 = load, with hours = km × pace / 3600.
  const thrRow = { id: 0, effectiveDate: addDays(start, -400), paceSecPerKm: thr.pace, hr: thr.hr };
  const secsFor = (it: Pick<SuggestItem, "type" | "km" | "steps">) => {
    const load = plannedLoad({ type: it.type, status: "planned", distanceKm: it.km, durationMin: null, steps: it.steps ?? null }, thrRow);
    return load > 0 ? (it.km * it.km * 100 * thr.pace ** 2) / (3600 * load) : it.km * (thr.pace + 80);
  };

  // The history: every week before the start run on the run days.
  const hist = input.history.slice(-26);
  hist.forEach((km, i) => {
    const ws = addDays(start, -7 * (hist.length - i));
    const days = Array.from({ length: 7 }, (_, d) => addDays(ws, d)).filter((d) => runDays.includes(weekday(d)));
    const longDay = days.find((d) => weekday(d) === longRunDay) ?? days.at(-1)!;
    for (const r of runsOf(km, days, longDay)) run(r.date, r.kind, r.km, secsFor({ type: r.kind, km: r.km, steps: null }), hr[r.kind]);
  });

  let race: { id: number; date: ISODate; distanceKm: number } | null = null;
  if (input.race) {
    const day = input.race.day ?? 0;
    const date = addDays(start, (input.race.inWeeks - 1) * 7 + ((day + 6) % 7));
    const distanceKm = input.race.distanceKm ?? 42.195;
    const r = await send("/api/races", { name: "Simulated race", date, priority: input.race.priority ?? "A", distanceKm, ...(input.race.goalSeconds ? { goalSeconds: input.race.goalSeconds } : {}), ...(input.race.peakKm ? { peakKm: input.race.peakKm } : {}) });
    race = { id: Number((r as { id?: number }).id ?? (await get<{ id: number }[]>("/api/races"))[0].id), date, distanceKm };
  }
  const end = race ? addDays(weekStartOf(race.date, "monday"), 6) : addDays(start, (Math.min(MAX_WEEKS, input.weeks ?? 12)) * 7 - 1);

  type Sug = { ok: boolean; reason?: string; startWeek: ISODate; suggestion: BlockSuggestion; seed: { tolerance: { km: number }; kmBefore: number[]; ctl: number; atl: number }; replaces: { id: number }[]; advice: { free: number[]; doubles?: boolean } | null;
    racePlan: { chunks: { weeks: number; kind: string; blockKind?: string }[]; now: number } | null; racePace: { raceId: number; question: unknown } | null; road: RaceRoad | null };
  const weeks: SimWeek[] = [];
  const blocks: SimResult["blocks"] = [];
  const notes: string[] = [];
  let road: RaceRoad | null = null;
  let raceForm: number | null = null;
  let blockStart = start;
  let asked = 0;
  // Runs planned so far (for `miss`) and long runs run (for `pain`).
  let planned = 0, longs = 0, reachSaid = false;
  while (blockStart <= end && weeks.length < MAX_WEEKS) {
    if (input.follow !== false) today = addDays(blockStart, -1);
    const rhythm = input.rhythm ?? "3:1";
    const size = rhythm === "2:1" ? 3 : 4;
    let s = await get<Sug>(`/api/plan/block-suggest?startWeek=${blockStart}&weeks=${size}&rhythm=${rhythm}`);
    if (!s.ok) { notes.push(`${blockStart}: refused (${s.reason})`); break; }
    road ??= s.road;
    if (s.road?.reach) reachSaid = true;
    if (s.racePace?.question) {
      await send(`/api/races/${s.racePace.raceId}/race-pace`, { choice: input.racePace ?? "prediction" });
      notes.push(`${blockStart}: race paces from the ${input.racePace ?? "prediction"}`);
      s = await get<Sug>(`/api/plan/block-suggest?startWeek=${blockStart}&weeks=${size}&rhythm=${rhythm}`);
    }
    if (s.advice && input.acceptAdvice && asked++ < 4) {
      const cur = await get<Record<string, unknown> & { runDays: number[] }>("/api/settings");
      const next = s.advice.free.length ? { ...cur, runDays: [...cur.runDays, s.advice.free[0]].sort() } : { ...cur, doubles: "gym" };
      notes.push(`${blockStart}: ${s.advice.free.length ? `added a run day (weekday ${s.advice.free[0]})` : "allowed doubles after gym"}`);
      await send("/api/settings", next, "PUT");
      continue;
    } else if (s.advice) notes.push(`${blockStart}: the planner asked for ${s.advice.free.length ? "another run day" : "doubles"} (not taken)`);

    // Past the end (a block may run longer than the weeks left): only the weeks up to the end are kept.
    const sw = s.suggestion.weeks;
    const keep = Math.max(1, Math.min(sw.length, Math.floor(daysBetween(blockStart, end) / 7) + 1));
    const rp = s.racePlan;
    const parts = rp && rp.now > 0 ? rp.chunks.slice(0, rp.now).map((c) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind, name: c.kind })) : undefined;
    const fits = !parts || parts.reduce((a, p) => a + p.weeks, 0) === keep;
    await send("/api/plan/block-suggest", {
      startWeek: blockStart, weeks: sw.slice(0, keep).map((w) => w.items), roles: sw.slice(0, keep).map((w) => w.role),
      ...(fits && parts ? { blocks: parts } : {}), name: parts?.[0]?.name ?? "block", replace: s.replaces.map((w) => w.id),
    });
    const names = parts && fits ? parts.flatMap((p) => Array.from({ length: p.weeks }, () => p.name)) : Array.from({ length: keep }, () => `${rhythm} block`);
    sw.slice(0, keep).forEach((w, i) => {
      const e = s.suggestion.eval.weeks[i];
      const runs = w.items.filter((it) => it.type !== "strength" && it.type !== "cross");
      weeks.push({
        weekStart: w.weekStart, block: names[i] ?? "", role: w.role,
        phase: road?.weeks.find((x) => x.weekStart === w.weekStart)?.phase ?? null,
        km: r1(runs.reduce((a, it) => a + it.km, 0)), longKm: runs.filter((it) => it.type === "long").reduce<number | null>((m, it) => Math.max(m ?? 0, it.km), null),
        runSecs: Math.round(runs.filter((it) => it.km > 0).reduce((a, it) => a + secsFor(it), 0)),
        sessions: w.items.map(code).join(" "), plan: w.items.map(planCode).join(" "), away: awayCode(input.away ?? [], w.weekStart), formPct: e ? Math.round(e.lowPct) : 0, endPct: e ? Math.round(e.formPct) : 0, ctl: e ? r1(e.ctl) : 0,
        runKm: null, pain: 0, missed: 0,
      });
    });
    if (s.suggestion.eval.race) raceForm = s.suggestion.eval.race.formPct;
    blocks.push({ start: blockStart, chosen: s.suggestion.chosen, tolerance: s.seed.tolerance.km, kmBefore: s.seed.kmBefore, form: r1(s.seed.ctl - s.seed.atl),
      tries: s.suggestion.tries.map((t) => `${t.id} ${t.state}${t.params.weeks != null ? ` ${t.params.weeks}` : ""}${t.form != null ? ` form ${t.form}` : ""}`) });

    // The runner does every session as planned, at the km the planner gave it.
    const last = addDays(blockStart, keep * 7 - 1);
    if (input.follow === false) { blockStart = addDays(last, 1); continue; }
    // Week by week, as the runner lives it: Monday's check-in on the week before (a missed easy run may lift this week's long
    // run, docs/decisions/fartlek-adaptive-engine.md), then the week's sessions as they stand in the plan, with the runner's
    // missed runs and pain (docs/decisions/fartlek-edge-life.md).
    const weekOf = (d: ISODate) => weeks.find((w) => d >= w.weekStart && d <= addDays(w.weekStart, 6));
    // A session saved by time reads back as 6 min/km (`plannedKmOf`); the runner runs it at their own pace, the km it was planned at.
    const suggested = new Map<string, number>(sw.slice(0, keep).flatMap((w) => w.items).map((it) => [`${it.date}|${it.type}`, it.km]));
    const kmOf = (w: Workout) => w.distanceKm ?? suggested.get(`${w.date}|${w.type}`) ?? plannedKmOf(w);
    for (let k = 0; k < keep; k++) {
      const ws = addDays(blockStart, k * 7), we = addDays(ws, 6);
      today = ws;
      const review = (await get<{ review: { kind: string; catchUp: { workoutId: number; toKm: number } | null } | null }>("/api/home")).review;
      if (review?.kind === "small" && review.catchUp) {
        await send(`/api/workouts/${review.catchUp.workoutId}`, { distanceKm: review.catchUp.toKm, notes: "[catch-up]" }, "PATCH");
        notes.push(`${ws}: check-in lifted the long run to ${review.catchUp.toKm} km after a missed easy run`);
      } else if (review?.kind === "ask") notes.push(`${ws}: check-in asked why runs were missed (not answered here: a re-plan would move the blocks after)`);
      const wk = weekOf(ws);
      const items = repo.listWorkouts(db, 1, ws, we).filter((w) => w.status === "planned");
      // The week as it stands after the check-in: its km and long run.
      if (wk) {
        wk.km = r1(items.filter((w) => w.type !== "strength" && w.type !== "cross" && w.type !== "race").reduce((a, w) => a + kmOf(w), 0));
        const longs = items.filter((w) => w.type === "long").map(kmOf);
        wk.longKm = longs.length ? Math.max(...longs) : null;
      }
      for (const w of items) {
        if (w.type === "strength") { other(w.date, "strength_training", w.durationMin ?? 60); continue; }
        if (w.type === "cross") { other(w.date, "lap_swimming", w.durationMin ?? 45); continue; }
        if (w.type === "race" || w.type === "rest") continue;
        const km = kmOf(w);
        if (km <= 0) continue;
        if (input.miss && ++planned % input.miss.every === 0) { if (wk) wk.missed++; continue; }
        const kind = w.type === "long" ? "long" : w.type === "threshold" || w.type === "intervals" ? "threshold" : "easy";
        run(w.date, kind, km, secsFor({ type: kind, km, steps: w.steps }), hr[kind]);
        if (wk) wk.runKm = r1((wk.runKm ?? 0) + km);
        if (kind === "long" && input.pain && ++longs % input.pain.everyLong === 1 % input.pain.everyLong) {
          const day = addDays(w.date, 1);
          await send("/api/pain", { date: day, area: input.pain.area, level: input.pain.level });
          const pw = weekOf(day) ?? wk;
          if (pw) pw.pain++;
        }
      }
    }
    if (race && race.date >= blockStart && race.date <= last) {
      const secs = input.race?.goalSeconds ?? race.distanceKm * (thr.pace + (race.distanceKm > 30 ? 35 : 15));
      run(race.date, "race", race.distanceKm, secs, thr.hr);
    }
    blockStart = addDays(last, 1);
  }
  return { start, race: race && { date: race.date, distanceKm: race.distanceKm }, weeks, raceForm, notes, road, reachSaid, blocks };
}

/** A week's absence as short codes: each period's kind and how many of its days fall in the week. */
function awayCode(periods: AwayPeriod[], ws: ISODate): string | null {
  const end = addDays(ws, 6);
  const parts = periods.filter((p) => p.from <= end && p.to >= ws)
    .map((p) => `${p.kind}${daysBetween(p.from > ws ? p.from : ws, p.to < end ? p.to : end) + 1}`);
  return parts.length ? parts.join(" ") : null;
}

/** The result as a table for the terminal. */
export function simText(r: SimResult, verbose = false): string {
  const pad = (s: string | number, n: number) => String(s).padEnd(n);
  const head = `${pad("week", 11)}${pad("block", 10)}${pad("role", 9)}${pad("phase", 9)}${pad("km", 7)}${pad("long", 6)}${pad("form", 6)}${pad("end", 6)}${pad("ctl", 6)}${pad("away", 9)}sessions`;
  const lines = r.weeks.map((w) => `${pad(w.weekStart, 11)}${pad(w.block.slice(0, 9), 10)}${pad(w.role, 9)}${pad(w.phase ?? "", 9)}${pad(w.km, 7)}${pad(w.longKm ?? "–", 6)}${pad(`${w.formPct}%`, 6)}${pad(`${w.endPct}%`, 6)}${pad(w.ctl, 6)}${pad(w.away ?? "", 9)}${w.sessions}`);
  const total = r1(r.weeks.reduce((a, w) => a + w.km, 0));
  const peak = Math.max(0, ...r.weeks.map((w) => w.km));
  const longest = Math.max(0, ...r.weeks.map((w) => w.longKm ?? 0));
  return [
    `start ${r.start}${r.race ? ` · race ${r.race.date} (${r.race.distanceKm} km) · race-day form ${r.raceForm ?? "–"}` : ""}`,
    `${r.weeks.length} weeks · ${total} km · peak week ${peak} km · longest run ${longest} km`,
    "", head, ...lines,
    ...(r.notes.length ? ["", ...r.notes.map((x) => `note: ${x}`)] : []),
    ...(verbose ? ["", ...r.blocks.flatMap((b) => [`block ${b.start}: ${b.chosen} · tolerance ${b.tolerance} · before ${b.kmBefore.join(" ")} · form ${b.form}`, ...b.tries.map((t) => `  ${t}`)])] : []),
    "", "E easy (s: strides) · L long · V VO2 intervals · T threshold [reps or race-phase blueprint] · G gym · X cross-training · ² double",
  ].join("\n");
}

if (process.argv[1]?.endsWith("simulate.ts")) {
  const { readFileSync } = await import("node:fs");
  const file = process.argv[2];
  if (!file) { console.error("usage: npm run sim -w apps/fartlek -- <runner.json> [--json]"); process.exit(1); }
  const r = await simulate(JSON.parse(readFileSync(file, "utf8")) as SimInput);
  console.log(process.argv.includes("--json") ? JSON.stringify(r, null, 2) : simText(r, process.argv.includes("--why")));
}
