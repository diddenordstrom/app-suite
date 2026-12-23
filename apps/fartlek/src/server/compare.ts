/*
 * The scenario comparison's server side (docs/decisions/fartlek-scenarios.md): the simulator's input built from the
 * signed-in runner's own data, and each column run through the simulator and summed up. Nothing of the runner's is
 * written: the simulator plays every column in its own in-memory database.
 */
import { sumCrossByDay } from "../shared/sports";
import * as repo from "./repo";
import type { Ctx } from "./analysis";
import { weeksBefore } from "./routes/blocks";
import { runDaysOf } from "./routes/nextweek";
import { perfData } from "./performance";
import { simulate, type SimInput } from "./simulate";
import { BadRequest } from "./routes/util";
import { addDays, daysBetween, weekday, weekStartOf } from "../shared/dates";
import { thresholdOn } from "../shared/threshold";
import { AUTO_WINDOW_DAYS, bestCurve, riegelFromCurve } from "../shared/bestefforts";
import { MARATHON_M } from "../shared/racemodels";
import { summarizeScenario, type ScenarioChange, type ScenarioSummary } from "../shared/compare";
import { isTriSport, type Race } from "../shared/types";
import { clamp } from "../shared/num";

/** The simulator's limits (parseSimInput): weeks of history, weeks to the race, absence periods. */
const HISTORY_WEEKS = 26, MAX_RACE_WEEKS = 40, MAX_AWAY = 20;
/** Weeks played to without a race. */
export const NO_RACE_WEEKS = 16;


/** The race a comparison leads to: `raceId`, or the next A race from the plan's start. */
export function compareRace(ctx: Ctx, start: string, raceId?: number): Race | null {
  const races = repo.listRunRaces(ctx.db, ctx.userId);
  if (raceId == null) return races.filter((r) => r.priority === "A" && r.date >= start).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const race = races.find((r) => r.id === raceId);
  if (!race) throw new BadRequest("no such race");
  if (race.date < start) throw new BadRequest("the race is before the plan's start (next Monday)");
  return race;
}

/**
 * The simulator's input from the runner's own data (start = the next Monday):
 * - history: run km per week of the last 26 weeks, actual; the current week adds what is still planned in it, so a week
 *   half run doesn't read as a low week. Weeks before the first run are left out.
 * - run days (`runDaysOf`), long-run day, gym and other-sport days, doubles, max heart rate;
 * - threshold pace and heart rate of the latest threshold (the simulator's default where either is missing);
 * - the race (`raceId` or the next A race): weeks out, distance, goal, weekday, priority, peak-week cap, and the race-pace
 *   answer when the goal was chosen; none = `NO_RACE_WEEKS` weeks;
 * - the absence periods that touch the road.
 * Not carried over: other races on the way (B races and their recovery), blocks and sessions already planned, the
 * developer tuning, easy band and zones (the simulator runs on its own made-up heart rates). Values outside the
 * simulator's ranges are clamped.
 */
export function simInputFromUser(ctx: Ctx, raceId?: number): SimInput {
  const s = ctx.settings;
  const start = weekStartOf(addDays(ctx.today, 7), "monday");
  const hist = weeksBefore(ctx, start, HISTORY_WEEKS).map((w) => clamp(w.km, 0, 250));
  const first = hist.findIndex((km) => km > 0);
  const history = first < 0 ? [0] : hist.slice(first);
  const runDays = runDaysOf(s);
  // A day for cycling or swimming takes no run day (`extraOf`), and to the simulator every other-sport day does.
  const input: SimInput = {
    history, start, runDays,
    longRunDay: runDays.includes(s.longRunDay) ? s.longRunDay : runDays.at(-1)!,
    gymDays: s.gymDays, crossDays: sumCrossByDay(s.crossDays.filter((c) => !isTriSport(c.sport))).map((c) => ({ day: c.day, min: clamp(Math.round(c.min), 5, 600) })), gymMin: s.gymMin, doubles: s.doubles,
  };
  const thr = thresholdOn(ctx.thresholds, ctx.today);
  if (thr?.paceSecPerKm != null && thr.hr != null) input.threshold = { pace: clamp(thr.paceSecPerKm, 150, 600), hr: clamp(thr.hr, 100, 220) };
  if (s.maxHr != null) input.maxHr = clamp(s.maxHr, 120, 230);
  const race = compareRace(ctx, start, raceId);
  let end = addDays(start, NO_RACE_WEEKS * 7 - 1);
  if (race) {
    const inWeeks = Math.floor(daysBetween(start, race.date) / 7) + 1;
    if (inWeeks > MAX_RACE_WEEKS) throw new BadRequest(`the race is more than ${MAX_RACE_WEEKS} weeks away`);
    input.race = {
      inWeeks, distanceKm: clamp(race.distanceKm, 1, 100), day: weekday(race.date), priority: race.priority === "A" ? "A" : "B",
      ...(race.goalSeconds != null ? { goalSeconds: clamp(race.goalSeconds, 600, 86400) } : {}),
      ...(race.peakKm != null ? { peakKm: clamp(race.peakKm, 10, 400) } : {}),
    };
    if (race.paceSource === "goal") input.racePace = "goal";
    end = race.date;
  } else input.weeks = NO_RACE_WEEKS;
  const away = repo.listAway(ctx.db, ctx.userId).filter((p) => p.to >= addDays(start, -14) && p.from <= end).slice(0, MAX_AWAY);
  if (away.length) input.away = away.map((p) => ({ id: p.id, from: p.from, to: p.to, kind: p.kind, runs: p.runs ?? null }));
  return input;
}

/** The Riegel marathon time from the runner's best efforts of the last 84 days, for Vickers; null without one. */
export function riegelMarathonOf(ctx: Ctx): number | null {
  const curve = bestCurve(perfData(ctx).efforts, addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)), ctx.today);
  return riegelFromCurve(MARATHON_M, curve)?.seconds ?? null;
}

export interface CompareColumn { change: ScenarioChange | null; summary: ScenarioSummary }

/** Each input (checked already) through the simulator, one after another, summed up. */
export async function runColumns(cols: { change: ScenarioChange | null; input: SimInput }[], o: { riegelMarathonS: number | null }): Promise<CompareColumn[]> {
  const out: CompareColumn[] = [];
  for (const c of cols) {
    const r = await simulate(c.input);
    out.push({ change: c.change, summary: summarizeScenario(r, c.input.history, { goalSeconds: c.input.race?.goalSeconds ?? null, riegelMarathonS: o.riegelMarathonS }) });
  }
  return out;
}
