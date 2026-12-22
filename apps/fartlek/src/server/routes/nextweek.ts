import { effortOf, sumCrossByDay, workoutDiscipline } from "../../shared/sports";
import { and, eq, gte, lte } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { ctxFor, loadOf, loadsWithToday, planLoadOn, stepRefs, weekSummaries, type Ctx } from "../analysis";
import { crossHabit, kmByDay, longestRun, recoveryRaceFor, spikeFrom, weeksBefore } from "./blocks";
import { BLOCK, tolerance } from "../../shared/blockplan";
import { SLOTS } from "../../shared/slot";
import { addDays, daysBetween, weekday, weekStartOf, type ISODate } from "../../shared/dates";
import { mpFromThreshold } from "../../shared/distances";
import { crossLoadPerDay } from "../../shared/coach";
import { addLoad, NO_LOAD, plannedDayLoad, pmc, sportOf, type DayLoad } from "../../shared/load";
import { asWeekSuggestion, suggestWeek, weekAsBlock } from "../../shared/blockplan";
import { planRange } from "../../shared/planrange";
import { daysAdvice, extraDaysOf, formHeavy, isTimed, NEXT, type Focus, type Spice, rungBefore, subRungBefore, shortRungBefore, type BackoffWhy, type ExtraDays, type PastWeek, type SuggestItem, type SuggestType, type WeekSeed } from "../../shared/nextweek";
import { backOffNow, injuryNow, phaseRaceIn, phaseView, racePaceGate, racePaceView } from "../racephase";
import { buildFromOf, planRaceFor } from "../raceplan";
import { BLUEPRINTS, calendarStep, entryStep, parseBlueprintTag } from "../../shared/blueprints";
import { RACE_PHASE, wipOf, type PhaseSeed } from "../../shared/racephase";
import { parseSteps, plannedFromSteps, stepsText, type WorkoutSteps } from "../../shared/steps";
import { goalPace } from "../../shared/recovery";
import { thresholdOn } from "../../shared/threshold";
import { CROSS_SPORTS, EFFORTS, isTriSport, WORKOUT_STATUSES, WORKOUT_TYPES, type CrossSport, type Discipline, type Effort, type Settings, type TriSport, type Workout } from "../../shared/types";
import { body, date, num, oneOf, optNum, optStr, router, BadRequest } from "./util";

/*
 * "Suggest next week" (docs/decisions/fartlek-suggest-week.md). GET builds the seed and the engine's
 * suggestion for a week that hasn't started; the client edits it and evaluates the edits itself from the seed.
 * POST writes the sessions the runner kept, on the days they chose, replacing what was planned in the week
 * (only what the runner was shown); it returns the replaced sessions so undo can put them back as they were.
 * A week with a race is left alone, and so is every ride and swim the runner planned (docs/decisions/fartlek-triathlon.md):
 * Fartlek suggests runs around them, counts their load and says which they are (`kept`).
 */

const PAST_WEEKS = 6;
const TYPES: readonly SuggestType[] = ["easy", "long", "threshold", "fartlek", "cross", "strength"];

/** What a suggestion replaces: every session planned in the week (it hasn't started, so none is done). */
/** The sessions a suggestion for the week replaces; in the running week only from today on, what is behind stays. */
const planned = (ctx: Ctx, weekStart: ISODate) => repo.listWorkouts(ctx.db, ctx.userId, weekStart > ctx.today ? weekStart : ctx.today, addDays(weekStart, 6)).filter((w) => !byHand(ctx.settings, w));

/**
 * A ride or swim the runner planned themselves: no suggestion replaces it. Fartlek never suggests one, so its sport says who
 * planned it. One without an effort, planned before sports could be turned on, counts once its sport is on.
 */
export function byHand(s: Pick<Settings, "sports">, w: Pick<Workout, "type" | "sport" | "effort">): boolean {
  const d = workoutDiscipline(w);
  return effortOf(w) != null || (d != null && d !== "run" && s.sports.includes(d));
}
/** The rides and swims a suggestion for [from, to] leaves where they are, for the dialog to show. */
export const keptIn = (ctx: Ctx, from: ISODate, to: ISODate) =>
  repo.listWorkouts(ctx.db, ctx.userId, from < ctx.today ? ctx.today : from, to).filter((w) => byHand(ctx.settings, w));

/** The effort a session is saved with: only a ride or a swim has one, and it is easy until the runner says otherwise once its sport is on. */
export function effortFor(s: Pick<Settings, "sports">, type: string, sport: CrossSport | null, effort: Effort | null): Effort | null {
  if (type !== "cross" || !isTriSport(sport)) return null;
  return effort ?? (s.sports.includes(sport) ? "easy" : null);
}

/** A race in the week (on the race list or as a session) keeps the week out of suggestions. */
const hasRace = (ctx: Ctx, weekStart: ISODate, workouts: Workout[]) => {
  const end = addDays(weekStart, 6);
  return workouts.some((w) => w.type === "race") || repo.listRunRaces(ctx.db, ctx.userId).some((r) => r.date >= weekStart && r.date <= end);
};

function weekParam(ctx: Ctx, v: unknown): ISODate {
  const ws = v == null || v === "" ? weekStartOf(addDays(ctx.today, 7), ctx.settings.weekStart) : date(v, "weekStart");
  if (weekStartOf(ws, ctx.settings.weekStart) !== ws) throw new BadRequest("weekStart must be the first day of a week");
  // The running week too (Monday's check-in re-plans it from today on); weeks that are over stay as they were.
  if (ws < weekStartOf(ctx.today, ctx.settings.weekStart)) throw new BadRequest("weekStart must be this week or a later one");
  return ws;
}

/**
 * The seed for a week. `formOverTarget`: heavy form makes the week lighter even when the week has a target (Skapa block
 * does: a target a block or a copy left behind isn't the runner deciding the week); only a target noted "backoff" counts as asked.
 */
export function seedFor(ctx: Ctx, weekStart: ISODate, o: { formOverTarget?: boolean; /** Weeks planned from `weekStart` (a block); the race phase may start in any of them. */ weeks?: number } = {}): WeekSeed {
  const thr = thresholdOn(ctx.thresholds, ctx.today);
  const planLoad = planLoadOn(ctx, ctx.today);
  const habit = crossHabit(ctx);
  // Gym and other-sport days the runner gave are planned as sessions, so their load is not also counted as a habit.
  const extra = extraOf(ctx.settings);
  const beside = besideFor(ctx, weekStart, o.weeks ?? 1);
  const crossMin = extra || beside ? 0 : habit;
  const dayBefore = addDays(weekStart, -1);

  // Planned load (and the other-sports habit) from tomorrow up to the week.
  const future = new Map<ISODate, DayLoad>();
  for (let d = addDays(ctx.today, 1); d <= dayBefore; d = addDays(d, 1)) future.set(d, NO_LOAD);
  for (const [d, l] of habitLoads(ctx, addDays(ctx.today, 1), dayBefore)) addLoad(future, d, l);
  for (const w of repo.listWorkouts(ctx.db, ctx.userId, addDays(ctx.today, 1), dayBefore)) {
    if (future.has(w.date)) addLoad(future, w.date, planLoad(w));
  }
  const from = addDays(weekStart, -7 * PAST_WEEKS);
  const points = new Map(pmc(loadsWithToday(ctx), from < ctx.today ? from : ctx.today, ctx.today, future).map((p) => [p.date, p]));
  const at = (d: ISODate) => points.get(d) ?? { ctl: 0, atl: 0 };

  const km = kmByDay(ctx, from, dayBefore);
  const past: PastWeek[] = Array.from({ length: PAST_WEEKS }, (_, i) => {
    const ws = addDays(from, i * 7);
    let sum = 0;
    for (let d = 0; d < 7; d++) sum += km.get(addDays(ws, d)) ?? 0;
    const end = at(addDays(ws, 6));
    return { weekStart: ws, km: Math.round(sum * 10) / 10, ctl: end.ctl, atl: end.atl };
  });
  const target = repo.getTargets(ctx.db, ctx.userId, weekStart, weekStart).get(weekStart) ?? null;
  const seed = at(dayBefore);
  const hardBefore = hardOn(ctx, dayBefore);
  const asked = /backoff/i.test(target?.note ?? "");
  // Lighter when form is heavy (said as tired, also when asked: it is the truer reason), or when asked for. Being fresh
  // after weeks of building says to build on, not to rest. A target the runner set decides the week for the week dialog
  // (no automatic form rule there); a block ignores it (`formOverTarget`).
  const heavy = formHeavy(seed.ctl, seed.atl) && (target == null || !!o.formOverTarget || asked);
  const backoffWhy: BackoffWhy | null = heavy ? "form" : asked ? "asked" : null;
  const toleranceKm = tolerance(weeksBefore(ctx, weekStart, BLOCK.tolerance.lookbackWeeks)).km;
  // After a race of 10 km+ the week is a recovery week (docs/decisions/fartlek-post-race-recovery.md); the race is not the long run to step from.
  const rec = recoveryRaceFor(ctx, weekStart);
  const recovery = rec ? { date: rec.date, distanceKm: rec.distanceKm, priority: rec.priority, peakKm: rec.peakKm } : null;
  const pr = planRaceFor(ctx, weekStart);
  return {
    weekStart, rotate: true, ...(pr ? { buildFrom: buildFromOf(ctx, pr, weekStart) } : {}), ctl: seed.ctl, atl: seed.atl, kmBefore: past.slice(-3).map((w) => w.km), past,
    runDays: runDaysOf(ctx.settings), longRunDay: ctx.settings.longRunDay, qualityDay: ctx.settings.qualityDay,
    threshold: thr, refs: stepRefs(ctx, ctx.today), crossMin, extra: beside ? { ...(extra ?? { gym: [], cross: [], doubles: ctx.settings.doubles }), beside } : extra,
    targetKm: target?.km ?? null, backoff: backoffWhy != null, backoffWhy, hardBefore, toleranceKm,
    ...keySessionSeed(ctx, weekStart, { weeks: o.weeks, toleranceKm }),
    ...(recovery ? { recovery, longestKm: longestRun(ctx, addDays(weekStart, -NEXT.spikeDays), dayBefore, [recovery.date]) } : {}),
  };
}

/** Bike and swim days of the sports that are on. They hold no suggested session and take no day from running; with the sport off they read as any other-sport day. */
const sportDays = (s: Settings) => s.crossDays.filter((c): c is { day: number; min: number; sport: TriSport } => isTriSport(c.sport) && s.sports.includes(c.sport));

/**
 * The other-sports habit per day over [from, to], less what the plan already holds of it, so nothing is counted twice: the
 * minutes on the runner's bike and swim days, or without any days given the mean of the last weeks. A planned ride or swim
 * stands for its own day's minutes, else for the nearest day of its sport left in the week. Its own load comes from the session.
 */
export function habitLoads(ctx: Ctx, from: ISODate, to: ISODate): Map<ISODate, DayLoad> {
  const out = new Map<ISODate, DayLoad>();
  if (to < from) return out;
  const s = ctx.settings, tagged = sportDays(s), given = tagged.length > 0 || extraOf(s) != null;
  const daily = given ? NO_LOAD : crossLoadPerDay(crossHabit(ctx));
  const thr = thresholdOn(ctx.thresholds, ctx.today);
  const planLoad = planLoadOn(ctx, ctx.today);
  for (let ws = weekStartOf(from, s.weekStart); ws <= to; ws = addDays(ws, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const mine = repo.listWorkouts(ctx.db, ctx.userId, ws, addDays(ws, 6)).filter((w) => byHand(s, w));
    const add = (d: ISODate, l: DayLoad) => { if (d >= from && d <= to) addLoad(out, d, l); };
    if (given) {
      let left = tagged.map((c) => ({ ...c, date: days.find((d) => weekday(d) === c.day)! }));
      const stands = (w: Workout, near: (d: ISODate) => boolean) => {
        const x = left.filter((c) => c.sport === w.sport && near(c.date)).sort((a, b) => Math.abs(daysBetween(w.date, a.date)) - Math.abs(daysBetween(w.date, b.date)))[0];
        left = left.filter((c) => c !== x);
        return !!x;
      };
      const moved = mine.filter((w) => !stands(w, (d) => d === w.date));
      // A second one on the same day is more training, not another day's session moved.
      const own = new Set(mine.filter((w) => !moved.includes(w)).map((w) => `${w.date}${w.sport}`));
      for (const w of moved) if (!own.has(`${w.date}${w.sport}`)) stands(w, () => true);
      for (const c of left) add(c.date, plannedDayLoad({ type: "cross", status: "planned", sport: c.sport, distanceKm: null, durationMin: c.min, steps: null }, thr));
      continue;
    }
    const plan = mine.filter((w) => w.status === "planned").map(planLoad);
    const rest = (k: keyof DayLoad) => (plan.length ? Math.max(0, daily[k] * 7 - plan.reduce((a, l) => a + l[k], 0)) / 7 : daily[k]);
    for (const d of days) add(d, { fitness: rest("fitness"), fatigue: rest("fatigue") });
  }
  return out;
}

/**
 * What the weeks from `weekStart` carry beside the sessions a suggestion makes (`ExtraDays.beside`): planned rides and swims, and
 * the habit left. Days that are over have what was done instead. Null when there is nothing of the kind, and all is as without it.
 */
function besideFor(ctx: Ctx, weekStart: ISODate, weeks: number): Record<ISODate, DayLoad> | null {
  const end = addDays(weekStart, weeks * 7 - 1);
  const mine = repo.listWorkouts(ctx.db, ctx.userId, weekStart, end).filter((w) => byHand(ctx.settings, w));
  if (!mine.length && !sportDays(ctx.settings).length) return null;
  const from = weekStart > ctx.today ? weekStart : ctx.today;
  const planLoad = planLoadOn(ctx, ctx.today);
  const out = habitLoads(ctx, from, end);
  for (const w of mine) if (w.date >= from && w.status === "planned") addLoad(out, w.date, planLoad(w));
  if (weekStart < from) {
    for (const a of repo.listActivities(ctx.db, ctx.userId, { from: weekStart, to: addDays(from, -1) })) {
      if (!a.isRun && sportOf(a.typeKey) !== "walk" && sportOf(a.typeKey) !== "mobility") addLoad(out, a.date, loadOf(ctx, a));
    }
  }
  return Object.fromEntries(out);
}

/**
 * The gym and other-sport days (docs/decisions/fartlek-gym-cross-days.md), never the long-run day (it stays a run day);
 * null when the runner gave none. Bike and swim days of a sport that is on are not among them (`sportDays`): a run may share them.
 */
export function extraOf(s: Settings): ExtraDays | null {
  const gym = s.gymDays.filter((d) => d !== s.longRunDay);
  const cross = sumCrossByDay(s.crossDays.filter((c) => !sportDays(s).some((x) => x === c))).filter((c) => c.day !== s.longRunDay && !gym.includes(c.day));
  // Run-day doubles ("runs") need no gym or cross-training day to go after.
  return gym.length || cross.length || s.doubles === "runs" ? { gym, cross, doubles: s.doubles, gymMin: s.gymMin } : null;
}
/** The run days left when the gym and other-sport days are taken out; all of them when that would leave none. */
export function runDaysOf(s: Settings): number[] {
  const taken = extraDaysOf(extraOf(s));
  const left = s.runDays.filter((d) => !taken.includes(d));
  return left.length ? left : s.runDays;
}

/** Marathon pace for a long run's faster finish and spice (`Shape.tempo`, `SPICE`): from the A race's goal, else from threshold. */
export function tempoPaceFor(ctx: Ctx, weekStart: ISODate): number | null {
  const T = NEXT.tempo;
  const race = repo.listRunRaces(ctx.db, ctx.userId)
    .filter((r) => r.priority === "A" && r.goalSeconds != null && r.date > weekStart && r.date <= addDays(weekStart, 7 * T.raceWeeks))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const thr = thresholdOn(ctx.thresholds, ctx.today);
  return race ? goalPace(race.goalSeconds!, race.distanceKm) + T.racePlus : thr?.paceSecPerKm != null ? mpFromThreshold(thr.paceSecPerKm) : null;
}

/**
 * What the key sessions step up from: the longest run of the 30 days before the week, the threshold rung
 * after the last threshold session before it that was run or is still to run (`rungBefore`), and the
 * faster finish's pace.
 */
export function keySessionSeed(ctx: Ctx, weekStart: ISODate, o: { weeks?: number; toleranceKm?: number } = {}): Pick<WeekSeed, "longestKm" | "rung" | "subRung" | "shortRung" | "tempoPace" | "phase"> {
  const dayBefore = addDays(weekStart, -1);
  const sessions = weekSummaries(ctx, addDays(weekStart, -7 * PAST_WEEKS), dayBefore).flatMap((w) => w.sessions);
  const thr = thresholdOn(ctx.thresholds, ctx.today);
  const tempoPace = tempoPaceFor(ctx, weekStart);
  // The race-specific phase: the paces and where each blueprint stands, from what was done before the week.
  const ph = phaseRaceIn(ctx, weekStart, o.weeks ?? 1);
  let phase: PhaseSeed | undefined;
  if (ph) {
    const paces = racePaceView(ctx, ph).paces;
    // Each blueprint's step follows the calendar from the phase's first week (docs/decisions/fartlek-phased-road.md, step 4): the
    // plan's first week when it started inside the phase, else 8 weeks out. A missed session is dropped, not repeated.
    const planFrom = repo.planWeeksOf(ctx.db, ctx.userId, ph.race.id)[0]?.weekStart ?? weekStart;
    const fromWip = Math.min(RACE_PHASE.weeks, wipOf(planFrom < weekStart ? planFrom : weekStart, ph.race.date));
    const steps = Object.fromEntries(BLUEPRINTS.filter((b) => b.race === ph.kind)
      .map((b) => [b.id, calendarStep(ph.kind, b.id, ph.wip, fromWip, entryStep(b, o.toleranceKm ?? 0))])) as PhaseSeed["steps"];
    phase = { race: { date: ph.race.date, kind: ph.kind }, paces: { mp: paces.mp, hmp: paces.hmp }, paceSource: paces.source, steps, backOff: backOffNow(ctx, sessions), injury: injuryNow(ctx) != null };
  }
  return { longestKm: longestRun(ctx, spikeFrom(ctx, weekStart), dayBefore), rung: rungBefore(weekStart, sessions, thr?.paceSecPerKm ?? null), subRung: subRungBefore(weekStart, sessions, thr?.paceSecPerKm ?? null), shortRung: shortRungBefore(weekStart, sessions, thr?.paceSecPerKm ?? null), tempoPace, ...(phase ? { phase } : {}) };
}

const HARD = new Set(["threshold", "intervals", "long", "race"]);
/** A hard session planned (not dropped) on `d`. */
export const hardOn = (ctx: Ctx, d: ISODate) =>
  repo.listWorkouts(ctx.db, ctx.userId, d, d).some((w) => w.status !== "dropped" && HARD.has(w.type));

/** Steps from the client, accepted only if they read back the same through the parser. */
function stepsParam(v: unknown, ctx: Ctx, sport: Discipline = "run"): WorkoutSteps {
  if (!v || typeof v !== "object") throw new BadRequest("steps must be an object");
  let text: string;
  try { text = stepsText(v as WorkoutSteps, "en", ctx.settings.units); } catch { throw new BadRequest("steps can't be read"); }
  const parsed = parseSteps(text, ctx.settings.units, sport);
  if (parsed.errors.length || !parsed.steps) throw new BadRequest("steps can't be read");
  return parsed.steps;
}

/** A blueprint tag from the client: absent or null is none; anything but a known tag is refused. */
function blueprintOf(v: unknown, label: string): { blueprint?: string } {
  if (v == null) return {};
  if (typeof v !== "string" || !parseBlueprintTag(v)) throw new BadRequest(`${label} must be a blueprint tag`);
  return { blueprint: v };
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** A week's suggested sessions from the client: 1–14, each inside the week, threshold steps read back by the parser. */
export function parseItems(ctx: Ctx, raw: unknown, weekStart: ISODate, label = "items"): SuggestItem[] {
  if (!Array.isArray(raw) || raw.length > 14) throw new BadRequest(`${label} must be up to 14 sessions`);
  const end = addDays(weekStart, 6);
  return raw.map((x: Record<string, unknown>, i: number) => {
    if (!x || typeof x !== "object") throw new BadRequest(`${label}[${i}] must be an object`);
    const d = date(x.date, `${label}[${i}].date`);
    if (d < weekStart || d > end) throw new BadRequest(`${label}[${i}].date must be in the week`);
    const type = oneOf(x.type, TYPES, `${label}[${i}].type`);
    const slot = x.slot != null ? { slot: oneOf(x.slot, SLOTS, `${label}[${i}].slot`) } : {};
    if (type === "cross" || type === "strength") {
      const sport = type === "cross" && x.sport != null ? oneOf(x.sport, CROSS_SPORTS, `${label}[${i}].sport`) : null;
      const effort = isTriSport(sport) && x.effort != null ? { effort: oneOf(x.effort, EFFORTS, `${label}[${i}].effort`) } : {};
      return { date: d, type, km: 0, durationMin: num(x.durationMin, `${label}[${i}].durationMin`, 5, 600), steps: null, ...slot, ...(sport ? { sport, ...effort } : {}) };
    }
    const steps = x.steps != null ? stepsParam(x.steps, ctx) : null;
    // VO2 intervals are a threshold session to the engine and saved as intervals (docs/decisions/fartlek-vo2-intervals.md).
    const vo2 = type === "threshold" && x.vo2 === true ? { vo2: true } : {};
    // A base week's rotating session (docs/decisions/fartlek-phased-road.md, step 5): its kind is kept so the plan can say what it builds.
    const focus = type === "threshold" && !x.vo2 && (x.focus === "tempo" || x.focus === "fartlek" || x.focus === "hills") ? { focus: x.focus as Focus } : {};
    // A long run's spice (step 6): kept so the plan can say what it builds.
    // Hill repeats on a treadmill keep their focus and reps; only the place changes.
    const treadmill = focus.focus === "hills" && x.treadmill === true ? { treadmill: true } : {};
    const spice = type === "long" && (x.spice === "progressive" || x.spice === "fastFinish" || x.spice === "hilly") ? { spice: x.spice as Spice } : {};
    return { date: d, type, km: num(x.km, `${label}[${i}].km`, 0.5, 200), durationMin: null, steps, ...slot, ...vo2, ...focus, ...treadmill, ...spice, ...blueprintOf(x.blueprint, `${label}[${i}].blueprint`) };
  });
}

/** Write suggested sessions as planned workouts; returns their ids. */
export function insertItems(tx: Tx, ctx: Ctx, items: SuggestItem[]): number[] {
  return items.map((it) => {
    const amount = it.steps ? plannedFromSteps(it.steps, stepRefs(ctx, it.date)) : { distanceKm: isTimed(it.type) ? null : it.km, durationMin: it.durationMin };
    return tx.insert(t.workouts).values({
      // Hill repeats are saved as intervals and a fartlek as fartlek; the engine reads them back by their focus.
      userId: ctx.userId, date: it.date, type: it.vo2 || it.focus === "hills" ? "intervals" : it.focus === "fartlek" ? "fartlek" : it.type, ...amount, zone2: false,
      steps: it.steps ? JSON.stringify(it.steps) : null, blueprint: it.blueprint ?? null, focus: it.focus ?? it.spice ?? null, treadmill: !!it.treadmill && it.focus === "hills", slot: it.slot ?? null,
      sport: it.type === "cross" ? it.sport ?? null : null, effort: effortFor(ctx.settings, it.type, it.sport ?? null, it.effort ?? null),
    }).returning().get().id;
  });
}

const FOCUSES = ["tempo", "fartlek", "hills", "progressive", "fastFinish", "hilly"] as const;
/** Undo rows: the sessions a suggestion replaced, as the client sent them back, each inside [from, to]. */
export function restoreRows(ctx: Ctx, raw: unknown, from: ISODate, to: ISODate) {
  const restore = Array.isArray(raw) ? raw as Record<string, unknown>[] : [];
  if (restore.length > 120) throw new BadRequest("too many sessions");
  return restore.map((w, i) => {
    if (!w || typeof w !== "object") throw new BadRequest(`restore[${i}] must be an object`);
    const d = date(w.date, `restore[${i}].date`);
    if (d < from || d > to) throw new BadRequest(`restore[${i}].date must be in the range`);
    const type = oneOf(w.type, WORKOUT_TYPES, `restore[${i}].type`);
    const sport = type === "cross" && w.sport != null ? oneOf(w.sport, CROSS_SPORTS, `restore[${i}].sport`) : null;
    const focus = w.focus != null ? oneOf(w.focus, FOCUSES, `restore[${i}].focus`) : null;
    return {
      id: Number.isInteger(w.id) ? (w.id as number) : undefined,
      // As it was, also a ride saved without an effort: putting back is not planning anew.
      date: d, type, sport, effort: isTriSport(sport) && w.effort != null ? oneOf(w.effort, EFFORTS, `restore[${i}].effort`) : null,
      brickOf: Number.isInteger(w.brickOf) ? (w.brickOf as number) : null,
      focus, treadmill: focus === "hills" && w.treadmill === true,
      manualActivityId: optStr(w.manualActivityId, `restore[${i}].manualActivityId`, 100), manualUnlinked: w.manualUnlinked === true,
      distanceKm: optNum(w.distanceKm, `restore[${i}].distanceKm`, 0, 500), durationMin: optNum(w.durationMin, `restore[${i}].durationMin`, 0, 1440),
      zone2: w.zone2 === true, notes: optStr(w.notes, `restore[${i}].notes`, 2000),
      status: oneOf(w.status ?? "planned", WORKOUT_STATUSES, `restore[${i}].status`), skipReason: optStr(w.skipReason, `restore[${i}].skipReason`, 60),
      steps: w.steps ? JSON.stringify(stepsParam(w.steps, ctx, workoutDiscipline({ type, sport }) ?? "run")) : null, blueprint: blueprintOf(w.blueprint, `restore[${i}].blueprint`).blueprint ?? null,
      slot: w.slot != null ? oneOf(w.slot, SLOTS, `restore[${i}].slot`) : null,
    };
  });
}

/**
 * Remove `ids` (inside [from, to]) and put the restored rows back, with their ids when free. A brick link follows its first
 * session to a new id. A link from a ride that stayed to a run that was replaced works again by itself: the run has its id back.
 */
export function runUndo(tx: Tx, ctx: Ctx, ids: number[], rows: ReturnType<typeof restoreRows>, from: ISODate, to: ISODate) {
  for (const id of ids) {
    tx.delete(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, id), gte(t.workouts.date, from), lte(t.workouts.date, to))).run();
  }
  const now = new Map<number, number>();
  for (const { id, ...row } of rows) {
    const free = id != null && !tx.select({ id: t.workouts.id }).from(t.workouts).where(eq(t.workouts.id, id)).get();
    const put = tx.insert(t.workouts).values({ ...(free ? { id } : {}), userId: ctx.userId, ...row, brickOf: null }).returning({ id: t.workouts.id }).get();
    if (id != null) now.set(id, put.id);
  }
  for (const { id, date: d, brickOf } of rows) {
    if (id == null || brickOf == null) continue;
    const first = now.get(brickOf) ?? brickOf;
    if (!tx.select({ id: t.workouts.id }).from(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, first), eq(t.workouts.date, d))).get()) continue;
    tx.update(t.workouts).set({ brickOf: first }).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, now.get(id)!))).run();
  }
}

export function nextWeekRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/plan/next-week", (c) => {
    const ctx = ctxFor(db, uid(c));
    const weekStart = weekParam(ctx, c.req.query("weekStart"));
    const replaces = planned(ctx, weekStart);
    if (hasRace(ctx, weekStart, replaces)) return c.json({ weekStart, ok: false, reason: "race" });
    const seed = c.req.query("light") === "1" ? { ...seedFor(ctx, weekStart), backoff: true } : seedFor(ctx, weekStart);
    const { suggestion, advice } = repo.tuned(db, uid(c), () => {
      // The week as a range, from today in the running week, planned by the one engine entry (shared/planrange.ts).
      const plan = planRange(weekAsBlock(seed), { from: weekStart > ctx.today ? weekStart : ctx.today, to: addDays(weekStart, 6), light: seed.backoff });
      const suggestion = asWeekSuggestion(seed, plan.suggestion, { items: plan.items[0], eval: plan.eval.weeks[0] });
      // Not enough run days for the week: the dialog offers another one (shared/nextweek.ts `daysAdvice`), judged on the
      // whole week, not the days still ahead.
      const whole = plan.suggestion.weeks[0];
      const advice = daysAdvice(seed.runDays, seed.longRunDay, [{ weekStart, targetKm: whole.targetKm, items: whole.items }],
        (runDays) => { const s = suggestWeek({ ...seed, runDays }); return [{ weekStart, targetKm: s.targetKm, items: s.items }]; },
        { blocked: extraDaysOf(seed.extra), doublesTrial: seed.extra?.gym.length && (seed.extra.doubles ?? "off") === "off"
          ? () => { const s = suggestWeek({ ...seed, extra: { ...seed.extra!, doubles: "gym" } }); return [{ weekStart, targetKm: s.targetKm, items: s.items }]; } : undefined });
      return { suggestion, advice };
    });
    return c.json({ weekStart, ok: true, seed, suggestion, replaces, kept: keptIn(ctx, weekStart, addDays(weekStart, 6)), advice, racePace: phaseView(ctx, weekStart, 1) });
  });

  r.post("/plan/next-week", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const weekStart = weekParam(ctx, b.weekStart);
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 14) throw new BadRequest("items must be 1–14 sessions");
    const items = parseItems(ctx, b.items, weekStart);
    if (items.some((it) => it.date < ctx.today)) throw new BadRequest("sessions can't be planned on a day that is over");
    const shown = Array.isArray(b.replace) ? new Set(b.replace.map((x: unknown) => Number(x))) : new Set<number>();
    const current = planned(ctx, weekStart);
    if (hasRace(ctx, weekStart, current)) return c.json({ error: "the week has a race", conflict: "race" }, 409);
    // Replace only what the runner saw: a session added meanwhile (another tab, a sync) refuses the write.
    if (current.length !== shown.size || current.some((w) => !shown.has(w.id))) {
      return c.json({ error: "the week changed since the suggestion", conflict: "changed" }, 409);
    }
    // A pace question of the race phase is answered first; with none locked, the proposal is locked by this write.
    const gate = racePaceGate(ctx, weekStart, 1);
    if (gate.blocked) return c.json({ error: "choose the race paces first", conflict: "racePace" }, 409);
    let ids: number[] = [];
    db.transaction((tx) => {
      for (const w of current) tx.delete(t.workouts).where(and(eq(t.workouts.userId, ctx.userId), eq(t.workouts.id, w.id))).run();
      ids = insertItems(tx, ctx, items);
    });
    gate.done();
    return c.json({ ids, removed: current });
  });

  /** Undo: remove the suggested sessions and put back the ones they replaced, with their ids when free. */
  r.post("/plan/next-week/undo", async (c) => {
    const b = await body(c);
    const ctx = ctxFor(db, uid(c));
    const weekStart = date(b.weekStart, "weekStart");
    const end = addDays(weekStart, 6);
    const ids = Array.isArray(b.ids) ? b.ids.map((x: unknown) => Number(x)).filter(Number.isInteger) : [];
    if (ids.length > 14 || (Array.isArray(b.restore) && b.restore.length > 30)) throw new BadRequest("too many sessions");
    const rows = restoreRows(ctx, b.restore, weekStart, end);
    db.transaction((tx) => runUndo(tx, ctx, ids, rows, weekStart, end));
    return c.json({ ok: true });
  });

  return r;
}
