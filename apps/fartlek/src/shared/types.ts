import type { Slot } from "./slot";
import type { ISODate, WeekStart } from "./dates";
import type { Units } from "./format";
import type { WorkoutSteps } from "./steps";

export interface User {
  id: number;
  sub: string;
  email: string | null;
  name: string | null;
}

/** HR zone upper bounds in bpm for zones 1–4 (zone 5 is everything above). */
export type ZoneBounds = [number, number, number, number];

/**
 * Pace zone bounds in seconds per km for zones 1–4, slowest first: zone 1 is slower than the first bound, zone 5 faster
 * than the last (docs/decisions/fartlek-pace-power-zones.md). Always stored per km, shown in the runner's units.
 */
export type PaceZoneBounds = [number, number, number, number];
/** Power zone upper bounds in watts for zones 1–4 (zone 5 is everything above). */
export type PowerZoneBounds = [number, number, number, number];

/** The sports beside running that can be turned on (docs/decisions/fartlek-triathlon.md), and the three together. */
export const TRI_SPORTS = ["bike", "swim"] as const;
export type TriSport = (typeof TRI_SPORTS)[number];
export type Discipline = "run" | TriSport;
/**
 * What the runner picks on "Mina sporter" (docs/decisions/fartlek-swimrun.md). Bike and swim have a threshold, zones and a load
 * formula of their own (`TRI_SPORTS`); swimrun and triathlon are things to plan that are built on them.
 */
export const SPORT_CHOICES = ["bike", "swim", "swimrun", "tri"] as const;
export type SportChoice = (typeof SPORT_CHOICES)[number];
export const SPORT_NEEDS: Record<SportChoice, readonly SportChoice[]> = { bike: [], swim: [], swimrun: ["swim"], tri: ["bike", "swim"] };
export const isSportChoice = (v: unknown): v is SportChoice => (SPORT_CHOICES as readonly unknown[]).includes(v);
/** The choices with everything they need, each once, in the list's order. */
export const withNeeds = (list: readonly SportChoice[]): SportChoice[] => SPORT_CHOICES.filter((c) => list.some((x) => x === c || SPORT_NEEDS[x].includes(c)));
/** The sports with a threshold of their own among the choices: the one place they are read out of them. */
export const triSports = (list: readonly SportChoice[]): TriSport[] => TRI_SPORTS.filter((s) => list.includes(s));

/** A leg of a swimrun: on foot or in the water. */
export type CourseSport = "run" | "swim";
export interface CourseLeg { sport: CourseSport; m: number; name?: string }
/** `times` laps of the same legs; 1 for legs done once. */
export interface CoursePart { times: number; legs: CourseLeg[] }
/** The legs of a planned swimrun or a swimrun race, in order. `totals`: only the run and swim totals were given, so there is no order. */
export interface Course { v: 1; parts: CoursePart[]; totals?: true }
/** One stretch of a done swimrun, read from the watch. A transition is a change over or standing still: time and nothing else. */
export interface Segment { sport: CourseSport | "transition"; startS: number; durationS: number; distanceM: number; avgHr: number | null }

/** What a planned ride or swim is; the type stays `cross`, so everything that reads a type as a run stays right. */
export const EFFORTS = ["easy", "long", "threshold", "intervals"] as const;
export type Effort = (typeof EFFORTS)[number];

/** Own zones per sport; null = automatic from the sport's threshold. `swimPace` is seconds per 100 m, slowest first. */
export interface SportZones { bikePower: PowerZoneBounds | null; bikeHr: ZoneBounds | null; swimPace: PaceZoneBounds | null }
export const NO_SPORT_ZONES: SportZones = { bikePower: null, bikeHr: null, swimPace: null };

export interface Settings {
  units: Units;
  weekStart: WeekStart;
  timezone: string;
  /** Days the runner usually trains, 0 = Sunday. Used to place suggested sessions. */
  runDays: number[];
  /** Day the long run goes on, 0 = Sunday. A preference: when it isn't a run day, the last run day is used. */
  longRunDay: number;
  /**
   * The day the week's threshold session goes on, 0 = Sunday; null = Fartlek picks (the run day furthest from the hard days).
   * A preference like the long-run day: when it isn't a run day, or is the long run's day, Fartlek picks (docs/decisions/fartlek-block-planner.md).
   */
  qualityDay: number | null;
  /** Days the runner gyms (docs/decisions/fartlek-gym-cross-days.md): Skapa block puts gym there and no run. Asked in the block planner. */
  gymDays: number[];
  /** Days and minutes of other sport (swimming, cycling), placed like gym. A day can hold several, one per sport. */
  crossDays: CrossDay[];
  /** How long the runner's gym sessions are, in minutes: what the planner puts on the gym days, and so their planned load. */
  gymMin: GymMin;
  /** A short easy run may go after gym, or after gym and cross-training, when the run days don't hold the week. Off by default. */
  doubles: "off" | "gym" | "all" | "runs";
  maxHr: number | null;
  /** Custom zones; null = use the watch's zones from Garmin. */
  zones: ZoneBounds | null;
  /** Own pace zones (s/km, slowest first); null = automatic, from the threshold pace valid on each run's date. */
  paceZones: PaceZoneBounds | null;
  /** Running power: where critical power comes from, own zones, what load is counted on (docs/decisions/fartlek-pace-power-zones.md). */
  power: PowerSettings;
  /** The runner profile from the start wizard (shared/profile.ts); null = never chosen. Sets the start without history. */
  level: Level | null;
  /**
   * "careful" and "veryCareful" build in 2:1 blocks, "normal" in 3:1 (docs/decisions/fartlek-light-mode.md); the careful levels also
   * tighten the governor's guards (the runner's profile, docs/decisions/fartlek-training-styles.md).
   */
  approach: Approach;
  /** Threshold and undertröskel reps the planner suggests in distance (3 x 2 km), not minutes (3 x 8 min). Off by default. */
  repsByKm: boolean;
  /** The training style the planner follows (shared/style.ts, docs/decisions/fartlek-training-styles.md); Fartlek's own by default. */
  style: StyleId;
  /** What is picked on "Mina sporter" beside running; empty = the app is a runner's. Off keeps what is stored. Read bike and swim through `triSports`. */
  sports: SportChoice[];
  sportZones: SportZones;
}

/** The training styles there are (shared/style.ts `STYLES`; a test holds the two lists the same). */
export const STYLE_IDS = ["fartlek", "norsk"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

/** `sport` missing or null = "Annat" (every day stored before it could be said). */
export interface CrossDay { day: number; min: number; sport?: TriSport | null }

export const POWER_SOURCES = ["auto", "test", "manual"] as const;
export type PowerSource = (typeof POWER_SOURCES)[number];
export const LOAD_BASES = ["pace", "power"] as const;
export type LoadBasis = (typeof LOAD_BASES)[number];
export interface PowerSettings {
  /** Critical power from the runs (default), the newest test, or `manualCp`. */
  source: PowerSource;
  /** Own critical power, W, and W′, J (optional). */
  manualCp: number | null;
  manualWPrime: number | null;
  /** Own power zones; null = automatic from critical power. */
  zones: PowerZoneBounds | null;
  /** "pace": load as today. "power": runs with power get a power-based load. */
  loadBasis: LoadBasis;
  /** Show watts per kilo where weight is known. */
  perKg: boolean;
}
export const DEFAULT_POWER: PowerSettings = { source: "auto", manualCp: null, manualWPrime: null, zones: null, loadBasis: "pace", perKg: false };

export const LEVELS = ["beginner", "medium", "experienced"] as const;
export type Level = (typeof LEVELS)[number];
export const APPROACHES = ["veryCareful", "careful", "normal"] as const;
export type Approach = (typeof APPROACHES)[number];

/** The gym lengths to choose between (docs/decisions/fartlek-gym-cross-days.md). */
export const GYM_MINS = [30, 45, 60] as const;
export type GymMin = (typeof GYM_MINS)[number];

export const DEFAULT_SETTINGS: Settings = {
  units: "metric",
  weekStart: "monday",
  timezone: "UTC",
  runDays: [2, 4, 6, 0],
  longRunDay: 0,
  qualityDay: null,
  gymDays: [],
  crossDays: [],
  gymMin: 60,
  doubles: "off",
  maxHr: null,
  zones: null,
  paceZones: null,
  power: DEFAULT_POWER,
  level: null,
  approach: "normal",
  repsByKm: false,
  style: "fartlek",
  sports: [],
  sportZones: NO_SPORT_ZONES,
};

const isDay = (d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6;
const isHr = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 40 && v <= 240;

const isPaceBound = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 120 && v <= 1200;
const isWatt = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 30 && v <= 1500;

/** Power settings from stored or posted JSON; null when invalid. Missing keys take their default. */
export function parsePower(input: unknown): PowerSettings | null {
  if (input == null) return DEFAULT_POWER;
  if (typeof input !== "object") return null;
  const p = { ...DEFAULT_POWER, ...(input as Record<string, unknown>) };
  if (!(POWER_SOURCES as readonly unknown[]).includes(p.source)) return null;
  if (!(LOAD_BASES as readonly unknown[]).includes(p.loadBasis)) return null;
  if (typeof p.perKg !== "boolean") return null;
  if (p.manualCp !== null && !(isWatt(p.manualCp) && (p.manualCp as number) >= 60)) return null;
  if (p.manualWPrime !== null && !(typeof p.manualWPrime === "number" && p.manualWPrime >= 0 && p.manualWPrime <= 100000)) return null;
  if (p.zones !== null) {
    const z = p.zones;
    if (!Array.isArray(z) || z.length !== 4 || !z.every(isWatt) || !z.every((v, i) => i === 0 || v > z[i - 1])) return null;
  }
  return {
    source: p.source as PowerSource, manualCp: p.manualCp as number | null, manualWPrime: p.manualWPrime as number | null,
    zones: p.zones as PowerZoneBounds | null, loadBasis: p.loadBasis as LoadBasis, perKg: p.perKg as boolean,
  };
}

export const isTriSport = (v: unknown): v is TriSport => (TRI_SPORTS as readonly unknown[]).includes(v);
const isSwimBound = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 40 && v <= 400;
/** Four bounds that rise (`up`) or fall, each valid by `ok`. */
const areBounds = (z: unknown, ok: (v: unknown) => boolean, up: boolean) =>
  Array.isArray(z) && z.length === 4 && z.every(ok) && z.every((v, i) => i === 0 || (up ? v > z[i - 1] : v < z[i - 1]));

/** Own zones per sport from stored or posted JSON; null when invalid. Missing keys are automatic. */
export function parseSportZones(input: unknown): SportZones | null {
  if (input == null) return NO_SPORT_ZONES;
  if (typeof input !== "object") return null;
  const z = { ...NO_SPORT_ZONES, ...(input as Record<string, unknown>) };
  if (z.bikePower !== null && !areBounds(z.bikePower, isWatt, true)) return null;
  if (z.bikeHr !== null && !areBounds(z.bikeHr, isHr, true)) return null;
  if (z.swimPace !== null && !areBounds(z.swimPace, isSwimBound, false)) return null;
  return { bikePower: z.bikePower, bikeHr: z.bikeHr, swimPace: z.swimPace };
}

export function parseSettings(input: unknown): Settings | null {
  if (typeof input !== "object" || input === null) return null;
  const s = { ...DEFAULT_SETTINGS, ...(input as Record<string, unknown>) } as Record<string, unknown>;
  if (s.units !== "metric" && s.units !== "imperial") return null;
  if (s.weekStart !== "monday" && s.weekStart !== "sunday") return null;
  if (typeof s.timezone !== "string") return null;
  try { new Intl.DateTimeFormat("en", { timeZone: s.timezone }); } catch { return null; }
  if (!Array.isArray(s.runDays) || !s.runDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null;
  if (!Number.isInteger(s.longRunDay) || (s.longRunDay as number) < 0 || (s.longRunDay as number) > 6) return null;
  if (s.qualityDay !== null && !isDay(s.qualityDay)) return null;
  if (!Array.isArray(s.gymDays) || !s.gymDays.every(isDay)) return null;
  if (!Array.isArray(s.crossDays) || !s.crossDays.every((c) => c && typeof c === "object" && isDay(c.day) && Number.isInteger(c.min) && c.min >= 5 && c.min <= 600 && (c.sport == null || isTriSport(c.sport)))) return null;
  if (!(GYM_MINS as readonly unknown[]).includes(s.gymMin)) return null;
  if (s.doubles !== "off" && s.doubles !== "gym" && s.doubles !== "all" && s.doubles !== "runs") return null;
  if (s.level !== null && !(LEVELS as readonly unknown[]).includes(s.level)) return null;
  if (!(APPROACHES as readonly unknown[]).includes(s.approach)) return null;
  if (typeof s.repsByKm !== "boolean") return null;
  if (s.paceZones !== null) {
    const z = s.paceZones;
    if (!Array.isArray(z) || z.length !== 4 || !z.every(isPaceBound) || !z.every((v, i) => i === 0 || v < z[i - 1])) return null;
  }
  const power = parsePower(s.power);
  if (!power) return null;
  if (!(STYLE_IDS as readonly unknown[]).includes(s.style)) return null;
  if (!Array.isArray(s.sports) || !s.sports.every(isSportChoice)) return null;
  const sports = s.sports as SportChoice[];
  const sportZones = parseSportZones(s.sportZones);
  if (!sportZones) return null;
  // One entry per day and sport; the sport is left out when there is none, as it was before days could have one.
  const cross = new Map((s.crossDays as CrossDay[]).map((c) => [`${c.day}:${c.sport ?? ""}`, { day: c.day, min: c.min, ...(c.sport ? { sport: c.sport } : {}) }]));
  for (const k of ["maxHr"] as const) if (s[k] !== null && !isHr(s[k])) return null;
  if (s.zones !== null) {
    const z = s.zones;
    if (!Array.isArray(z) || z.length !== 4 || !z.every(isHr) || !z.every((v, i) => i === 0 || v > z[i - 1])) return null;
  }
  return {
    units: s.units,
    weekStart: s.weekStart,
    timezone: s.timezone,
    runDays: [...new Set(s.runDays as number[])].sort(),
    longRunDay: s.longRunDay as number,
    qualityDay: s.qualityDay as number | null,
    gymDays: [...new Set(s.gymDays as number[])].sort(),
    crossDays: [...cross.values()].sort((a, b) => a.day - b.day),
    gymMin: s.gymMin as GymMin,
    doubles: s.doubles,
    maxHr: s.maxHr as number | null,
    zones: s.zones as ZoneBounds | null,
    paceZones: s.paceZones as PaceZoneBounds | null,
    power,
    level: s.level as Level | null,
    approach: s.approach as Approach,
    repsByKm: s.repsByKm,
    style: s.style as StyleId,
    sports: withNeeds(sports),
    sportZones,
  };
}

export const RUN_TYPES = ["running", "trail_running", "treadmill_running", "track_running", "street_running", "indoor_running", "virtual_run"];
/** Garmin's gym activities; they get their own planned type so they never fill a cross-train session. */
export const STRENGTH_TYPES = ["strength_training"];
export const isStrengthType = (typeKey: string) => STRENGTH_TYPES.includes(typeKey);

export const isRunType = (typeKey: string) => RUN_TYPES.includes(typeKey) || typeKey.endsWith("_running");

export interface Activity {
  id: string;
  name: string;
  typeKey: string;
  startTimeLocal: string;
  date: ISODate;
  distanceM: number;
  durationS: number;
  avgHr: number | null;
  maxHr: number | null;
  elevationGain: number | null;
  /** Seconds in the watch's HR zones 1–5. */
  zoneSecs: [number, number, number, number, number] | null;
  isRun: boolean;
  thresholdFlag: boolean;
  hasDetail: boolean;
  /** Grade-adjusted metres per metre of the run (shared/gap.ts): above 1 on a hilly run; null or missing without altitude, then raw pace stands. */
  gapRatio?: number | null;
  /** Running power, W: the average over moving time and the normalized power (shared/power.ts); null or missing without a power meter. */
  avgPower?: number | null;
  normPower?: number | null;
  /** A swim's seconds in the water, without the rests at the wall (`durationS` has them), and its pool's length; missing on other sports. */
  swimS?: number | null;
  poolM?: number | null;
  /** A swimrun's stretches, while swimrun is picked and the file could be read; missing otherwise, and it is then counted as one whole. */
  segments?: Segment[] | null;
  /** A gym activity's planned workout, from the session logged in Fartlek (shared/gymlink.ts); matched to it first. */
  forWorkout?: number | null;
}

/**
 * `fartlek`: a run at any pace the runner likes, varied along the way (docs/decisions/fartlek-training-styles.md): what weeks under
 * 20 km get instead of a threshold session, and a session of one's own. Its load is reckoned as a tempo run's (`PLAN_IF`).
 */
export const WORKOUT_TYPES = ["easy", "long", "threshold", "intervals", "race", "fartlek", "cross", "strength", "rest"] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];
/**
 * What a cross-training session is (docs/decisions/fartlek-cross-sports.md): only a label and icon, except yoga, which
 * carries no load. Null on any other workout type, and on a cross session saved before the choice existed.
 */
export const CROSS_SPORTS = ["swim", "bike", "swimrun", "elliptical", "row", "ski", "yoga", "other"] as const;
export type CrossSport = (typeof CROSS_SPORTS)[number];

export const isSwimrunType = (typeKey: string) => /swim_?run/.test(typeKey);

/** The cross sport of a watch activity type, so a planned swim takes a swim and yoga only yoga. */
export function crossSportOf(typeKey: string): CrossSport {
  // Before swimming: a swimrun is neither a swim nor a run.
  if (isSwimrunType(typeKey)) return "swimrun";
  if (/swim/.test(typeKey)) return "swim";
  if (/yoga|pilates|stretch|breath|meditat|mobility/.test(typeKey)) return "yoga";
  if (/elliptical/.test(typeKey)) return "elliptical";
  if (/row/.test(typeKey)) return "row";
  if (/ski/.test(typeKey)) return "ski";
  if (/cycl|bik|ride/.test(typeKey)) return "bike";
  return "other";
}

export const KEY_TYPES: WorkoutType[] = ["long", "threshold", "intervals", "race"];
export const RUN_WORKOUT_TYPES: WorkoutType[] = ["easy", "long", "threshold", "intervals", "race", "fartlek"];

/** A translatable message: the client turns `key` + `params` into text in the user's language. */
export interface Msg { key: string; params?: Record<string, number | string> }

export const WORKOUT_STATUSES = ["planned", "skipped", "dropped"] as const;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];
export const SKIP_REASONS = ["sick", "injury", "time", "stress", "travel", "work", "tired", "other"] as const;

export interface Workout {
  id: number;
  date: ISODate;
  type: WorkoutType;
  distanceKm: number | null;
  durationMin: number | null;
  /** Long run that should be scored as easy/zone 2. */
  zone2: boolean;
  /** A cross session's sport; null on every other type. */
  sport: CrossSport | null;
  notes: string | null;
  status: WorkoutStatus;
  skipReason: string | null;
  manualActivityId: string | null;
  manualUnlinked: boolean;
  /** Structured steps; when set, distanceKm/durationMin are derived from them. */
  steps: WorkoutSteps | null;
  /** Race-phase blueprint tag such as `mp-long#2` (`h` after the step = held); null for any other session. */
  blueprint: string | null;
  /** A base week's rotating quality session (docs/decisions/fartlek-phased-road.md, step 5); null for any other. */
  focus?: "tempo" | "fartlek" | "hills" | "progressive" | "fastFinish" | "hilly" | null;
  /** Hill repeats on a treadmill at a 6–8 % incline (focus "hills"): the same reps. */
  treadmill?: boolean;
  /** Morning, lunch or afternoon, for days with two sessions (shared/slot.ts); null or missing = not said. */
  slot?: Slot | null;
  /** What a planned ride or swim is; missing on every other session, and on one planned without it. */
  effort?: Effort | null;
  /** On a brick's second session: the id of the first, on the same date and of another discipline. */
  brickOf?: number | null;
  /** A planned swimrun's legs; null or missing when only its time is planned. */
  course?: Course | null;
  /** A planned swimrun while swimrun is picked: its legs are counted in their own sports. */
  split?: true;
  /** The day a suggested plan made it, when that was in its own week: an activity before it never fills it by itself. */
  plannedOn?: ISODate;
}

export interface Race {
  id: number;
  name: string;
  date: ISODate;
  distanceKm: number;
  goalSeconds: number | null;
  priority: "A" | "B" | "C";
  /** Finish time once run, and the run it was (docs/decisions/fartlek-race-results.md). */
  resultSeconds: number | null;
  activityId: string | null;
  /** Race pace (sec/km) the race phase trains at, its source and the date it was locked; null until locked. */
  mpSec: number | null;
  hmpSec: number | null;
  paceSource: string | null;
  paceLockedOn: ISODate | null;
  /** The runner's cap on a build week's km on the way to this race; null = none (docs/decisions/fartlek-long-run-ceiling.md). */
  peakKm: number | null;
  /** Missing = a run race. A triathlon has its legs and a swimrun its course, and `distanceKm`, `goalSeconds` and `resultSeconds` for the whole. */
  kind?: "run" | "tri" | "swimrun";
  legs?: RaceLegs | null;
  course?: RaceCourse | null;
}
export interface RaceLeg { m: number; goalS: number | null }
/** A triathlon's three legs in metres and seconds, the planned transitions, and the splits once it is done. */
export interface RaceLegs {
  swim: RaceLeg; bike: RaceLeg; run: RaceLeg; t1: number | null; t2: number | null;
  results?: { swim: number | null; bike: number | null; run: number | null; t1: number | null; t2: number | null } | null;
}

/** A swimrun race's legs, and each one's time in the order they are done (null where not timed). */
export interface RaceCourse extends Course { results?: (number | null)[] | null }

export const BLOCK_KINDS = ["base", "build", "specific", "taper", "recovery"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];
/** A training block: `weeks` whole weeks from `startWeek` (a week start). Workouts belong to it by date. */
export interface Block {
  id: number; kind: BlockKind; name: string | null; startWeek: ISODate; weeks: number; note: string | null;
  /** Run km the block aims at over all its weeks; null = none set (docs/decisions/fartlek-block-goals.md). */
  goalKm: number | null;
  /** Or a goal in minutes, in total or per sport. At most one of the three kinds is set. */
  goalMin?: number | null;
  goalSports?: Partial<Record<Discipline, number>> | null;
}
/** Sessions a block's "key sessions" count (races are reminders, not part of a block's plan). */
export const BLOCK_KEY_TYPES: WorkoutType[] = ["long", "threshold", "intervals"];

/** One weigh-in. */
export interface BodyWeight { date: ISODate; kg: number }
/** Running's threshold. The bike and the pool have their own (`SportThreshold`), never mixed into a list of these. */
export interface Threshold { id: number; effectiveDate: ISODate; paceSecPerKm: number | null; hr: number | null }
/** The test a threshold was worked out from, as typed: 20 minutes' average watts, or the times (s) of 400 and 200 m. */
export type ThresholdTest = { kind: "ftp20"; watts: number } | { kind: "css"; t400: number; t200: number };
/** The bike's (`ftp`, W) or the pool's (`css`, s per 100 m) threshold from a date; `test` null = typed in. */
export interface SportThreshold { id: number; sport: TriSport; effectiveDate: ISODate; ftp: number | null; css: number | null; hr: number | null; test: ThresholdTest | null }

export const PAIN_AREAS = ["calf", "knee", "shin", "foot", "hip", "achilles", "hamstring", "back", "other"] as const;
/**
 * The check-in's four pain words, stored as levels on the 0–10 pain scale: "Märks knappt" 2, "Känns när jag springer" 4,
 * "Ändrar hur jag springer" 6, "Kan inte springa" 8. 6 meets the engine's repeat limit (READINESS.pain.level = 5, three days
 * lead to the injury offer) and 8 its stop limit (READINESS.painVeto.level = 8).
 */
export const CHECKIN_PAIN_LEVELS = [2, 4, 6, 8] as const;
/** The check-in's four soreness words (None, Stiff, Sore, Very sore), stored on the 1–5 soreness scale. */
export const SORENESS_LEVELS = [1, 2, 3, 5] as const;
/** The nearest of `levels` to a stored value, for showing entries logged with other numbers (ties go to the lower). */
export function nearestLevel<T extends number>(levels: readonly T[], value: number): T {
  return levels.reduce((best, l) => (Math.abs(l - value) < Math.abs(best - value) ? l : best));
}
export interface PainEntry { id: number; date: ISODate; activityId: string | null; area: string; level: number; note: string | null }

/** The daily check-in. Only soreness feeds today's form; sleep comes from Garmin (`Wellness.sleepScore`). */
export interface Checkin { date: ISODate; soreness: number | null; feel: "fresh" | "normal" | "heavy" | null; note: string | null }

export interface Wellness {
  date: ISODate;
  hrvWeeklyAvg: number | null;
  hrvLastNight: number | null;
  hrvBaselineLow: number | null;
  restingHr: number | null;
  bodyBatteryMax: number | null;
  /** Garmin's overall sleep score (0–100) for the night ending on `date`. */
  sleepScore: number | null;
  /** Time asleep in the night ending on `date`, in seconds; from Apple Health, which has no score (docs/decisions/fartlek-apple-health.md). */
  sleepS?: number | null;
}

/** What ended a lap: the lap button, an auto-lap rule, or the end of the activity. */
export type LapTrigger = "manual" | "distance" | "time" | "position" | "end" | "other";

/**
 * A lap as the watch recorded it. The fields after `avgHr` came with the detail rework
 * (docs/decisions/fartlek-structured-workouts.md); laps fetched before it lack them until the
 * activity's detail is fetched again.
 */
export interface Lap {
  index: number;
  distanceM: number;
  durationS: number;
  avgHr: number | null;
  /** Seconds from the start of the activity, on the same clock as `Stream.t`. */
  startS?: number | null;
  trigger?: LapTrigger | null;
  maxHr?: number | null;
  /** Steps per minute (both feet); a ride's is rpm, a swim's strokes per minute. */
  cadence?: number | null;
  elevGain?: number | null;
  elevLoss?: number | null;
  /** A ride's power, W. Left out, not null, on a run, as are the swim fields below. */
  avgPower?: number | null;
  normPower?: number | null;
  maxPower?: number | null;
  /** A swim's time actually swum in the lap and its active lengths (0 = rest at the wall). */
  swimS?: number | null;
  activeLengths?: number | null;
  stroke?: SwimStroke | null;
}

export const SWIM_STROKES = ["freestyle", "backstroke", "breaststroke", "butterfly", "drill", "mixed", "im", "imByRound", "rimo"] as const;
export type SwimStroke = (typeof SWIM_STROKES)[number];
/** One length of a pool swim, or a rest at the wall (`active` false). `strokes` is null when the watch counted none, as in drills. */
export interface SwimLength { startS: number; durationS: number; active: boolean; lap: number | null; stroke: SwimStroke | null; strokes: number | null }
/** A swim beyond its laps: the pool, the time swum and every length. `poolM` null and no lengths = open water, or a watch that didn't say. */
export interface SwimDetail { poolM: number | null; unit: "m" | "yd" | null; swimS: number | null; lengths: SwimLength[] }

/** ~5 s samples. Arrays are parallel; null where the sensor had no value. `cad` (steps per minute; rpm on a ride, strokes per minute in a swim) is missing in streams fetched before it was added. */
export interface Stream {
  t: number[]; hr: (number | null)[]; speed: (number | null)[]; alt: (number | null)[]; cad?: (number | null)[];
  /** Garmin's grade-adjusted speed (m/s); only in the on-demand fine parse for step detection, never stored. */
  gap?: (number | null)[];
  /** Running power (W) from the watch or a pod; only present when the file had it (docs/decisions/fartlek-pace-power-zones.md). */
  power?: (number | null)[];
}
