import type { Db } from "./db";
import * as repo from "./repo";
import { fitHintOf } from "./fithint";
import { gymLinks } from "./gym";
import { addDays, range, todayIn, weekStartOf, type ISODate } from "../shared/dates";
import { summarizeWeek, type WeekSummary } from "../shared/compliance";
import { profileStart } from "../shared/profile";
import { assumedPoint, blockEnd, markSpikes, runPoints, type RunPoint } from "../shared/blocks";
import { activityLoad, addLoad, powerBasedLoad, swimrunLoad, type SwimrunLoad, edwardsTrimp, NO_LOAD, plannedDayLoad, pmc, type ActivityLoad, type DayLoad, type PlannedLoadInput, type PmcPoint } from "../shared/load";
import { thresholdOn } from "../shared/threshold";
import { easyScore, zoneSecsFor, type ZoneSecs } from "../shared/zones";
import { sportHrZonesIn } from "../shared/sportzones";
import { isStrengthType, isTriSport, triSports, type Activity, type Discipline, type Settings, type SportThreshold, type Threshold, type TriSport, type Workout, type ZoneBounds } from "../shared/types";
import { disciplineOf, effortOf, mixedWeek, sportThresholdOn, workoutDiscipline } from "../shared/sports";
import { sportWeek, type PlanRefs } from "../shared/sportweek";
import { bySlot, slotAt } from "../shared/slot";
import type { StepRefs, WorkoutSteps } from "../shared/steps";
import { matchSteps, type StepMatchResult } from "../shared/stepmatch";
import { lapsFit, refineMerged, suggestFromStream, type StreamSuggestion } from "../shared/streamsteps";
import { parseFit } from "./providers/fit";
import { listPowerEfforts } from "./efforts";
import { resolveCp, type DatedPowerEffort, type ResolvedCp } from "../shared/power";

export interface Ctx { db: Db; userId: number; settings: Settings; today: ISODate;
  /** Running's only: what every run is judged on. */
  thresholds: Threshold[];
  /** The bike's and the pool's; empty for a sport that is off, so its load falls back to heart rate as a runner's does. */
  sportThresholds: Record<TriSport, SportThreshold[]> }

/** A clock pinned to a database (the simulator's in-memory one, simulate.ts); every other database reads the real date. */
const pinned = new WeakMap<Db, () => ISODate>();
export const pinToday = (db: Db, today: () => ISODate) => { pinned.set(db, today); };

export function ctxFor(db: Db, userId: number): Ctx {
  const settings = repo.getSettings(db, userId);
  const of = (sport: TriSport) => (triSports(settings.sports).includes(sport) ? repo.listSportThresholds(db, userId, sport) : []);
  return {
    db, userId, settings, today: pinned.get(db)?.() ?? todayIn(settings.timezone), thresholds: repo.listRunThresholds(db, userId),
    sportThresholds: { bike: of("bike"), swim: of("swim") },
  };
}

/** The bike's and the pool's thresholds in force on a date; null for a sport that is off or has none. */
export const sportRefsOn = (ctx: Ctx, date: ISODate): Record<TriSport, SportThreshold | null> =>
  ({ bike: sportThresholdOn(ctx.sportThresholds.bike, date), swim: sportThresholdOn(ctx.sportThresholds.swim, date) });

/** The sport an activity has a threshold and zones of its own in: the bike or the pool while it is turned on, else null. */
const ownSport = (ctx: Ctx, a: Pick<Activity, "typeKey" | "isRun">): TriSport | null => {
  const d = a.isRun ? null : disciplineOf(a.typeKey);
  return isTriSport(d) && ctx.settings.sports.includes(d) ? d : null;
};

/** The heart-rate zones of a sport that is on: the runner's own, else from its threshold heart rate on the day; null with neither. */
const sportHrZones = (ctx: Ctx, sport: TriSport, date: ISODate): ZoneBounds | null =>
  sportHrZonesIn(sport === "bike" ? ctx.settings.sportZones.bikeHr : null, sportThresholdOn(ctx.sportThresholds[sport], date)?.hr)?.bounds ?? null;

/** The heart-rate zones an activity is read in: its sport's, else the runner's (null = the watch's). */
const hrZonesOf = (ctx: Ctx, a: Activity): ZoneBounds | null => {
  const sport = ownSport(ctx, a);
  return (sport && sportHrZones(ctx, sport, a.date)) ?? ctx.settings.zones;
};

/** A ride's or a swim's threshold and zones on `date`; its heart-rate zones come from its own threshold heart rate, never the run's. */
function sportStepRefs(ctx: Ctx, date: ISODate, sport: TriSport): StepRefs {
  const thr = sportThresholdOn(ctx.sportThresholds[sport], date), own = ctx.settings.sportZones;
  return {
    sport, thresholdPace: null, thresholdHr: thr?.hr ?? null, easyPace: null,
    zones: ctx.settings.sports.includes(sport) ? sportHrZones(ctx, sport, date) : null,
    ftp: thr?.ftp ?? null, css: thr?.css ?? null,
    ...(sport === "bike" && own.bikePower ? { powerZones: own.bikePower } : {}), ...(sport === "swim" && own.swimPace ? { swimZones: own.swimPace } : {}),
  };
}

/**
 * What step targets resolve against on `date` (shared/steps.ts): the threshold valid then, the easy
 * band and zones from Settings, and a typical easy pace (median of the last six weeks' easy runs)
 * that is only used to estimate distance from time. A ride or a swim has its own: FTP or CSS, its threshold heart rate and zones.
 */
export function stepRefs(ctx: Ctx, date: ISODate, sport: Discipline = "run"): StepRefs {
  if (sport !== "run") return sportStepRefs(ctx, date, sport);
  const thr = thresholdOn(ctx.thresholds, date);
  const recent = repo.listActivities(ctx.db, ctx.userId, { from: addDays(ctx.today, -42), to: ctx.today })
    .filter((a) => a.isRun && !a.thresholdFlag && a.distanceM >= 3000 && a.durationS < 100 * 60)
    .map((a) => a.durationS / (a.distanceM / 1000))
    .sort((x, y) => x - y);
  return {
    thresholdPace: thr?.paceSecPerKm ?? null,
    thresholdHr: thr?.hr ?? null,
    zones: ctx.settings.zones,
    easyPace: recent.length ? Math.round(recent[Math.floor(recent.length / 2)]) : null,
    repsByKm: ctx.settings.repsByKm,
  };
}

/** The planned session an activity counts for (as the plan pairs them), if any. */
export function sessionForActivity(ctx: Ctx, a: Activity) {
  return weekSummaries(ctx, a.date, a.date).flatMap((w) => w.sessions).find((s) => s.activity?.id === a.id) ?? null;
}

const swimOf = (ctx: Ctx, a: Activity) => (disciplineOf(a.typeKey) === "swim" ? repo.getSwimDetail(ctx.db, ctx.userId, a.id) : null);

/** The activity's laps judged against its workout's steps, with the targets as they were on the workout's date. */
export function stepMatchFor(ctx: Ctx, a: Activity, steps: WorkoutSteps, date: ISODate): StepMatchResult {
  const laps = a.hasDetail ? repo.getLaps(ctx.db, ctx.userId, a.id) : [];
  const stream = a.hasDetail ? repo.getStream(ctx.db, ctx.userId, a.id) : null;
  return matchSteps(steps, laps, stream, stepRefs(ctx, date, disciplineOf(a.typeKey) ?? "run"), repo.getSplits(ctx.db, ctx.userId, a.id), swimOf(ctx, a));
}

/**
 * The step match for the activity page, plus what the stream suggests when the laps don't fit
 * (docs/decisions/fartlek-stream-steps.md). Detection reads a 1 s stream with Garmin's grade-adjusted
 * speed from the kept FIT file, parsed here and never stored; without a kept file the stored stream is used.
 */
export function stepMatchWithStream(ctx: Ctx, a: Activity, steps: WorkoutSteps, date: ISODate): { match: StepMatchResult; suggestion: StreamSuggestion | null } {
  const laps = a.hasDetail ? repo.getLaps(ctx.db, ctx.userId, a.id) : [];
  const stream = a.hasDetail ? repo.getStream(ctx.db, ctx.userId, a.id) : null;
  const refs = stepRefs(ctx, date, disciplineOf(a.typeKey) ?? "run"), splits = repo.getSplits(ctx.db, ctx.userId, a.id);
  const match = matchSteps(steps, laps, stream, refs, splits, swimOf(ctx, a));
  if (lapsFit(match) || !laps.length) return { match, suggestion: null };
  let fine = stream;
  const fit = repo.getFit(ctx.db, ctx.userId, a.id);
  if (fit) { try { fine = parseFit(fit, 1, { gap: true, hint: fitHintOf(ctx.db, ctx.userId, a.id) }).stream ?? stream; } catch { /* a broken file: the stored stream will do */ } }
  return { match: refineMerged(match, fine), suggestion: suggestFromStream(steps, laps, stream, fine, refs, splits) };
}

export function weekStarts(ctx: Ctx, from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let w = weekStartOf(from, ctx.settings.weekStart); w <= to; w = addDays(w, 7)) out.push(w);
  return out;
}

/** Zone seconds per activity: from the stream with the user's own zones when set, else the watch's (cached per request). */
export function zonesGetter(ctx: Ctx): (a: Activity) => ZoneSecs | null {
  const cache = new Map<string, ZoneSecs | null>();
  return (a) => {
    if (!cache.has(a.id)) {
      const zones = hrZonesOf(ctx, a);
      const stream = zones && a.hasDetail ? repo.getStream(ctx.db, ctx.userId, a.id) : null;
      cache.set(a.id, zoneSecsFor(a, stream, { zones }));
    }
    return cache.get(a.id)!;
  };
}

/**
 * Week summaries for every week touching [from, to], with easy-session share and the long-run step
 * check on planned runs. Five extra weeks before are read for the 30-day look-back (`history`).
 */
export interface Summaries { weeks: WeekSummary[]; all: WeekSummary[]; history: RunPoint[]; zonesOf: (a: Activity) => ZoneSecs | null }
export function weekSummariesWithHistory(ctx: Ctx, from: ISODate, to: ISODate): Summaries {
  const starts = weekStarts(ctx, from, to);
  const zonesOf = zonesGetter(ctx);
  if (!starts.length) return { weeks: [], all: [], history: [], zonesOf };
  const all = weekStarts(ctx, addDays(starts[0], -35), to);
  const end = addDays(starts.at(-1)!, 6);
  const workouts = repo.listWorkouts(ctx.db, ctx.userId, all[0], end);
  // Gym sessions logged in Fartlek fill planned gym sessions too, as the Garmin activity of the same day or a stand-in for it.
  const acts = gymLinks(ctx.db, ctx.userId, all[0], end, repo.listActivities(ctx.db, ctx.userId, { from: all[0], to: end })).activities;
  const targets = repo.getTargets(ctx.db, ctx.userId, all[0], end);
  const weeks = all.map((ws) => {
    const we = addDays(ws, 6);
    const inWeek = <T extends { date: string }>(x: T) => x.date >= ws && x.date <= we;
    return summarizeWeek(ws, workouts.filter(inWeek), acts.filter(inWeek), targets.get(ws) ?? null, ctx.today, zonesOf);
  });
  const start = profileStart(ctx.settings);
  const history = [...runPoints(weeks), ...(start ? [assumedPoint(start.longKm, repo.firstRunDate(ctx.db, ctx.userId), ctx.today)] : [])];
  markSpikes(weeks, history);
  return { weeks: weeks.filter((w) => w.weekStart >= starts[0]), all: weeks, history, zonesOf };
}

export function weekSummaries(ctx: Ctx, from: ISODate, to: ISODate): WeekSummary[] {
  return weekSummariesWithHistory(ctx, from, to).weeks;
}

/** What a planned session's time is worked out from on a date, when it only has a distance. */
export const planRefsOn = (ctx: Ctx, date: ISODate): PlanRefs =>
  ({ thresholdPace: thresholdOn(ctx.thresholds, date)?.paceSecPerKm ?? null, css: sportThresholdOn(ctx.sportThresholds.swim, date)?.css ?? null });

/** The week with its time per sport, when it holds a sport the runner has turned on; any other week as it is. */
export function withSportWeek<T extends WeekSummary>(ctx: Ctx, w: T): T {
  if (!mixedWeek(ctx.settings.sports, w)) return w;
  const end = addDays(w.weekStart, 6);
  return { ...w, sportWeek: sportWeek(w, planRefsOn(ctx, end < ctx.today ? end : ctx.today), ctx.today) };
}

/** Where the plan ends: the later of the last block's end and the last planned workout; null if nothing lies ahead. */
export function planEnd(ctx: Ctx, maxDays = 200): ISODate | null {
  const lastBlock = repo.listBlocks(ctx.db, ctx.userId).map(blockEnd).sort().at(-1) ?? null;
  const lastWorkout = repo.lastPlannedDate(ctx.db, ctx.userId);
  let end = [lastBlock, lastWorkout].filter((d): d is string => !!d && d > ctx.today).sort().at(-1) ?? null;
  const cap = addDays(ctx.today, maxDays);
  if (end && end > cap) end = cap;
  return end;
}

export interface RunMetrics { zoneSecs: ZoneSecs | null; easyScore: number | null; load: ActivityLoad; trimp: number | null }

export function runMetrics(ctx: Ctx, a: Activity): RunMetrics {
  const stream = a.hasDetail ? repo.getStream(ctx.db, ctx.userId, a.id) : null;
  const zs = zoneSecsFor(a, stream, { zones: hrZonesOf(ctx, a) });
  return {
    zoneSecs: zs,
    easyScore: a.isRun ? easyScore(zs) : null,
    load: loadOf(ctx, a),
    trimp: edwardsTrimp(zs),
  };
}

const restCache = new WeakMap<Ctx, (date: ISODate) => number | null>();

/**
 * Resting heart rate on a day: the median of Garmin's daily values over the 30 days up to it, so one odd night
 * doesn't move a run's load. Null without wellness data (the load then assumes `REST_HR_DEFAULT`).
 */
export function restingHrOn(ctx: Ctx): (date: ISODate) => number | null {
  let f = restCache.get(ctx);
  if (!f) {
    const rows = repo.listWellness(ctx.db, ctx.userId, "0000-01-01").filter((w) => w.restingHr != null);
    f = (date) => {
      const from = addDays(date, -29);
      const v = rows.filter((w) => w.date >= from && w.date <= date).map((w) => w.restingHr!).sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] : null;
    };
    restCache.set(ctx, f);
  }
  return f;
}

/** An activity's load against the threshold and resting heart rate of its day. */
const rpeCache = new WeakMap<Ctx, Map<string, number>>();
/** Session RPE per activity id, for the load of activities with neither pace against a threshold nor a heart rate. */
function rpesOf(ctx: Ctx): Map<string, number> {
  let m = rpeCache.get(ctx);
  if (!m) { m = repo.rpes(ctx.db, ctx.userId); rpeCache.set(ctx, m); }
  return m;
}

const cpCache = new WeakMap<Ctx, { efforts: DatedPowerEffort[]; tests: ReturnType<typeof repo.listCpTests>; byDate: Map<ISODate, ResolvedCp | null> }>();

/**
 * Critical power in force on a date, by the runner's chosen source (shared/power.ts `resolveCp`); null while the source has no value.
 * Read once per context: the power efforts and tests are loaded the first time, each date resolved once.
 */
export function cpOn(ctx: Ctx): (date: ISODate) => ResolvedCp | null {
  let c = cpCache.get(ctx);
  if (!c) {
    const source = ctx.settings.power.source;
    c = { efforts: source === "auto" ? listPowerEfforts(ctx.db, ctx.userId, "run") : [], tests: source === "test" ? repo.listCpTests(ctx.db, ctx.userId) : [], byDate: new Map() };
    cpCache.set(ctx, c);
  }
  const state = c;
  return (date) => {
    if (!state.byDate.has(date)) state.byDate.set(date, resolveCp(ctx.settings.power, state.efforts, state.tests, date));
    return state.byDate.get(date)!;
  };
}

/**
 * An activity's load against the threshold and resting heart rate of its day. With the runner's choice "Effekt när den finns"
 * a run with power gets a power-based load against the critical power of its day (shared/load.ts `powerBasedLoad`); every
 * other run, and everything while the choice is the default, is judged as always. A ride or a swim of a sport that is on goes by the
 * FTP or CSS of its day, so a new threshold leaves what was done before it alone.
 */
export const loadOf = (ctx: Ctx, a: Activity): ActivityLoad => {
  if (a.segments) return { ...swimrunLoadOf(ctx, a), method: "parts", sport: "other" };
  const sport = ownSport(ctx, a);
  const base = () => activityLoad({ ...a, rpe: rpesOf(ctx).get(a.id) ?? null }, thresholdOn(ctx.thresholds, a.date), restingHrOn(ctx)(a.date), sport && { threshold: sportThresholdOn(ctx.sportThresholds[sport], a.date) });
  if (ctx.settings.power.loadBasis !== "power" || !a.isRun || !(a.normPower ?? a.avgPower)) return base();
  const cp = cpOn(ctx)(a.date);
  return cp ? powerBasedLoad(a, cp.cp) : base();
};

/** A done swimrun's load, stretch by stretch with the thresholds of its day. */
export const swimrunLoadOf = (ctx: Ctx, a: Activity): SwimrunLoad =>
  swimrunLoad(a.segments ?? [], thresholdOn(ctx.thresholds, a.date), sportThresholdOn(ctx.sportThresholds.swim, a.date), restingHrOn(ctx)(a.date));

/** A planned session's load with the thresholds of `date` (a coming session has today's), in what it adds to running fitness and fatigue. */
export const planLoadOn = (ctx: Ctx, date: ISODate) => {
  const thr = thresholdOn(ctx.thresholds, date), refs = sportRefsOn(ctx, date);
  return (w: PlannedLoadInput): DayLoad => plannedDayLoad(w, thr, refs);
};

/**
 * Today's planned sessions that haven't been run yet: a run session while no run is synced today, other
 * sports while no other activity is. Projections treat today as history and start the plan tomorrow, so
 * without these a morning projection drops the day's session (its km and its load).
 *
 * With two sessions of a kind planned today (docs/decisions/fartlek-two-sessions-a-day.md) the morning's run doesn't close
 * the afternoon's: the ones matched to an activity today are done, and an unmatched activity closes one more, but not one
 * whose time of day is later than it started. A planned ride or swim that says what it is (`effort`) is only closed by its own
 * sport: a walk to work is not Saturday's long ride.
 */
export function openToday(ctx: Ctx): Workout[] {
  const acts = repo.listActivities(ctx.db, ctx.userId, { from: ctx.today, to: ctx.today });
  const ranToday = acts.some((a) => a.isRun), gymToday = acts.some((a) => isStrengthType(a.typeKey)), otherToday = acts.some((a) => !a.isRun && !isStrengthType(a.typeKey));
  const planned = repo.listWorkouts(ctx.db, ctx.userId, ctx.today, ctx.today).filter((w) => w.status === "planned" && w.type !== "rest");
  const kindOf = (w: Workout) => (w.type === "strength" || w.type === "cross" ? w.type : "run");
  const actKind = (a: Activity) => (a.isRun ? "run" : isStrengthType(a.typeKey) ? "strength" : "cross");
  const synced = { run: ranToday, strength: gymToday, cross: otherToday };
  const several = (["run", "strength", "cross"] as const).filter((k) => synced[k] && (planned.filter((w) => kindOf(w) === k).length > 1 || (k === "cross" && planned.some(effortOf))));
  if (!several.length) return planned.filter((w) => !synced[kindOf(w)]);

  const sessions = weekSummaries(ctx, ctx.today, ctx.today).flatMap((w) => w.sessions).filter((s) => s.activity?.date === ctx.today);
  const done = new Set(sessions.map((s) => s.workout.id)), used = new Set(sessions.map((s) => s.activity!.id));
  const sameSport = (w: Workout, a: Activity) => !effortOf(w) || workoutDiscipline(w) === disciplineOf(a.typeKey);
  for (const a of acts.filter((x) => !used.has(x.id))) {
    const at = slotAt(a.startTimeLocal);
    const w = [...planned].sort(bySlot).find((x) => !done.has(x.id) && kindOf(x) === actKind(a) && sameSport(x, a) && !(x.slot && at && bySlot(x, { slot: at }) > 0));
    if (w) done.add(w.id);
  }
  return planned.filter((w) => (several.some((k) => k === kindOf(w)) ? !done.has(w.id) : !synced[kindOf(w)]));
}

/** Actual load per day, with today's not-yet-run sessions counted as planned (see openToday). */
export function loadsWithToday(ctx: Ctx): Map<ISODate, DayLoad> {
  const m = dailyLoads(ctx);
  const load = planLoadOn(ctx, ctx.today);
  for (const w of openToday(ctx)) addLoad(m, ctx.today, load(w));
  return m;
}

/** Daily load over all activities (CTL needs the full history), split into fitness and fatigue by sport. */
export function dailyLoads(ctx: Ctx): Map<ISODate, DayLoad> {
  const m = new Map<ISODate, DayLoad>();
  for (const a of repo.listActivities(ctx.db, ctx.userId)) addLoad(m, a.date, loadOf(ctx, a));
  return m;
}

/** CTL/ATL/TSB for the window, optionally projected through planned workouts up to `until` (the plan's end, never past it). */
export function loadSeries(ctx: Ctx, days: number, until?: ISODate): PmcPoint[] {
  const loads = dailyLoads(ctx);
  const from = addDays(ctx.today, -(days - 1));
  let future: Map<ISODate, DayLoad> | undefined;
  if (until && until > ctx.today) {
    future = new Map(range(addDays(ctx.today, 1), until).map((d) => [d, NO_LOAD]));
    const load = planLoadOn(ctx, ctx.today);
    for (const w of repo.listWorkouts(ctx.db, ctx.userId, addDays(ctx.today, 1), until)) addLoad(future, w.date, load(w));
  }
  return pmc(loads, from, ctx.today, future);
}

/** Fitness, fatigue and form per sport and for everything together, beside running's (`loadSeries`), which alone steers the plan and Dagsform. */
export interface SportSeries { sports: Partial<Record<Discipline, PmcPoint[]>>; total: PmcPoint[] }

/**
 * Each sport by its own load in full, for running and the sports that are on; and the total, every activity in full whatever its sport, as
 * a measure of how tired all of it makes. Yoga and the like stay out, being recovery (`SPORT_FACTORS.mobility`).
 */
export function sportSeries(ctx: Ctx, days: number): SportSeries {
  const list: Discipline[] = ["run", ...triSports(ctx.settings.sports)];
  const by = new Map(list.map((s) => [s, new Map<ISODate, DayLoad>()])), all = new Map<ISODate, DayLoad>();
  for (const a of repo.listActivities(ctx.db, ctx.userId)) {
    const l = loadOf(ctx, a);
    if (l.sport === "mobility") continue;
    const full = { fitness: l.load, fatigue: l.load }, d = a.isRun ? "run" : disciplineOf(a.typeKey);
    addLoad(all, a.date, full);
    if (a.segments) {
      // A swimrun's legs count in their own sport's curve.
      const parts = swimrunLoadOf(ctx, a);
      for (const k of ["run", "swim"] as const) { const m = by.get(k); if (m) addLoad(m, a.date, { fitness: parts[k], fatigue: parts[k] }); }
      continue;
    }
    const own = d && by.get(d);
    if (own) addLoad(own, a.date, full);
  }
  const from = addDays(ctx.today, -(days - 1)), series = (m: Map<ISODate, DayLoad>) => pmc(m, from, ctx.today);
  return { sports: Object.fromEntries(list.map((s) => [s, series(by.get(s)!)])), total: series(all) };
}
