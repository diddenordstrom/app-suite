import { blob, integer, primaryKey, real, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { authTables, oauthTables, pushTables } from "@homelab/server-kit";
import { GEAR_KINDS, GEAR_UNITS } from "../../shared/gear";

export const { users, sessions } = authTables();
/** Web Push devices and the VAPID keys (server-kit, docs/decisions/web-push.md). */
export const { pushSubscriptions, pushKeys } = pushTables(users);
/** Clients, codes and tokens of the MCP connection (docs/decisions/fartlek-mcp.md). */
export const { oauthClients, oauthCodes, oauthTokens } = oauthTables(users);

const userRef = () => integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

export const userSettings = sqliteTable("user_settings", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  units: text("units").notNull().default("metric"),
  weekStart: text("week_start").notNull().default("monday"),
  timezone: text("timezone").notNull().default("UTC"),
  runDays: text("run_days").notNull().default("0,2,4,6"),
  longRunDay: integer("long_run_day").notNull().default(0),
  /** The day the week's threshold session goes on (docs/decisions/fartlek-block-planner.md); null = Fartlek picks it. */
  qualityDay: integer("quality_day"),
  /** Gym weekdays, comma-separated ("1"), and other-sport days with minutes and maybe a sport ("4:30,6:60:bike"). */
  gymDays: text("gym_days").notNull().default(""),
  crossDays: text("cross_days").notNull().default(""),
  /** Sports beside running that are turned on, comma-separated ("bike,swim"; docs/decisions/fartlek-triathlon.md). */
  sports: text("sports").notNull().default(""),
  /** Own zones per sport as JSON (`SportZones` in shared/types.ts); null = automatic from each sport's threshold. */
  sportZones: text("sport_zones"),
  /** Minutes of a gym session the planner puts on the gym days: 30, 45 or 60. */
  gymMin: integer("gym_min").notNull().default(60),
  /** "off", "gym" or "all": where a short easy run may go when the run days don't hold the week. */
  doubles: text("doubles").notNull().default("off"),
  maxHr: integer("max_hr"),
  zones: text("zones"),
  /** Own pace zones as JSON (s/km, slowest first); null = automatic from the threshold pace (docs/decisions/fartlek-pace-power-zones.md). */
  paceZones: text("pace_zones"),
  /** Running power settings as JSON (PowerSettings in shared/types.ts); null = the defaults. */
  power: text("power"),
  /** Runner profile from the start wizard: beginner / medium / experienced, null = never chosen; approach careful (2:1) or normal (3:1). */
  level: text("level"),
  approach: text("approach").notNull().default("normal"),
  /** Guided tours this user has finished or closed, comma-separated ids. */
  toursSeen: text("tours_seen").notNull().default(""),
  /** The weather add-on: look up the weather during runs from Open-Meteo (docs/decisions/fartlek-weather.md). Opt-in. */
  weather: integer("weather", { mode: "boolean" }).notNull().default(false),
  /** The planner suggests threshold reps in km (3 x 2 km) instead of minutes. */
  repsByKm: integer("reps_by_km", { mode: "boolean" }).notNull().default(false),
  /** The training style the planner follows (shared/style.ts); an unknown id reads as Fartlek's. */
  style: text("style").notNull().default("fartlek"),
});

/** Garmin personal API key, AES-256-GCM encrypted (D24). Never returned to the client. */
export const garminAccounts = sqliteTable("garmin_accounts", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  keyEnc: text("key_enc").notNull(),
  keyExpiresOn: text("key_expires_on"),
  tokenEnc: text("token_enc"),
  tokenExp: integer("token_exp"),
  connectedAt: integer("connected_at").notNull(),
  lastSyncAt: integer("last_sync_at"),
  lastError: text("last_error"),
  /** After Garmin refuses a token request (5xx), no new one is sent before this (TOKEN_BACKOFF in providers/garmin.ts). */
  tokenBlockedUntil: integer("token_blocked_until"),
  /** When the last token request was sent (for troubleshooting a back-off). */
  tokenTriedAt: integer("token_tried_at"),
});

/**
 * intervals.icu API key (encrypted like the Garmin key), used to send structured workouts on to Garmin
 * (docs/decisions/fartlek-watch-push.md). Never returned to the client.
 */
export const intervalsAccounts = sqliteTable("intervals_accounts", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  keyEnc: text("key_enc").notNull(),
  athleteId: text("athlete_id").notNull(),
  athleteName: text("athlete_name"),
  /** Language of the workout names sent (the UI language when connecting). */
  lang: text("lang").notNull().default("sv"),
  connectedAt: integer("connected_at").notNull(),
  lastPushAt: integer("last_push_at"),
  lastError: text("last_error"),
  /** Message keys (comma-separated) about the intervals.icu account, e.g. no threshold pace set. */
  warnings: text("warnings").notNull().default(""),
  /** Runs and recovery are fetched from intervals.icu instead of Garmin (docs/decisions/fartlek-connectors.md). */
  pull: integer("pull", { mode: "boolean" }).notNull().default(false),
  lastSyncAt: integer("last_sync_at"),
  syncError: text("sync_error"),
});

/** Workouts sent to intervals.icu: what was sent, so unchanged ones aren't resent and removed ones can be deleted there. */
export const intervalsEvents = sqliteTable("intervals_events", {
  userId: userRef(),
  workoutId: integer("workout_id").notNull(),
  date: text("date").notNull(),
  hash: text("hash").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.workoutId] })]);

/**
 * The plan as a calendar subscription (docs/decisions/fartlek-calendar-feed.md). The feed URL carries a
 * secret token, as calendar apps can't sign in: looked up by its SHA-256 and kept encrypted so Settings
 * can show the link again. A new link replaces the old one.
 */
export const calendarFeeds = sqliteTable("calendar_feeds", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  tokenEnc: text("token_enc").notNull(),
  lang: text("lang").notNull().default("sv"),
  createdAt: integer("created_at").notNull(),
  lastFetchAt: integer("last_fetch_at"),
}, (t) => [uniqueIndex("calendar_feeds_token").on(t.tokenHash)]);

/**
 * Apple Health workouts pushed by a Shortcuts automation (docs/decisions/fartlek-apple-health.md): Shortcuts can't
 * sign in, so a secret link is the key, kept like the calendar feed's. The last request is kept as it came, for
 * checking what a phone actually sends.
 */
export const applePush = sqliteTable("apple_push", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  tokenEnc: text("token_enc").notNull(),
  createdAt: integer("created_at").notNull(),
  lastPushAt: integer("last_push_at"),
  lastBody: text("last_body"),
  lastResult: text("last_result"),
}, (t) => [uniqueIndex("apple_push_token").on(t.tokenHash)]);

export const activities = sqliteTable("activities", {
  userId: userRef(),
  id: text("id").notNull(),
  name: text("name").notNull(),
  typeKey: text("type_key").notNull(),
  startTimeLocal: text("start_time_local").notNull(),
  date: text("date").notNull(),
  distanceM: real("distance_m").notNull().default(0),
  durationS: real("duration_s").notNull().default(0),
  avgHr: real("avg_hr"),
  maxHr: real("max_hr"),
  elevationGain: real("elevation_gain"),
  zone1: real("zone1"), zone2: real("zone2"), zone3: real("zone3"), zone4: real("zone4"), zone5: real("zone5"),
  isRun: integer("is_run", { mode: "boolean" }).notNull(),
  thresholdFlag: integer("threshold_flag", { mode: "boolean" }).notNull().default(false),
  /** none = not fetched yet, done, failed, na (not a run). */
  detailStatus: text("detail_status").notNull().default("none"),
  detailError: text("detail_error"),
  /** Which parse of the detail is stored (DETAIL_VERSION in sync.ts); older ones are fetched again, keeping the old detail until that succeeds. */
  detailVersion: integer("detail_version").notNull().default(0),
  /** Which extraction of best efforts is stored (EFFORTS_VERSION in efforts.ts); 0 = not extracted yet. */
  effortsVersion: integer("efforts_version").notNull().default(0),
  /** Heart-rate-to-speed decoupling of a steady long run (shared/racemodels.ts), extracted with the efforts; null otherwise. */
  decoupling: real("decoupling"),
  /** Grade-adjusted metres per metre of the whole run (shared/gap.ts), extracted with the efforts; null without altitude or GAP. rTSS divides the pace by it. */
  gapRatio: real("gap_ratio"),
  /** Running power (W) over moving time and normalized power, extracted with the efforts; null without a power meter (shared/power.ts). */
  avgPower: real("avg_power"),
  normPower: real("norm_power"),
  /** A swim's time in the water, rests at the wall left out (null = not known), and the pool's length in metres (null in open water). */
  swimS: real("swim_s"),
  poolM: real("pool_m"),
  /** A swimrun's stretches as JSON (`Segment[]` in shared/types.ts); null when the file couldn't be parted, and on every other activity. */
  segments: text("segments"),
  /** Garmin's event type (`race`, `training`, `uncategorized`…), null before it was synced. */
  eventType: text("event_type"),
  /** The runner answered "no" to "Was this a race?" (docs/decisions/fartlek-race-results.md). */
  notRace: integer("not_race", { mode: "boolean" }).notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("activities_user_date").on(t.userId, t.date)]);

/**
 * Weather during a run (docs/decisions/fartlek-weather.md): Open-Meteo's model values at the start
 * position, a sample every 10 minutes (`samples`, JSON) and their summary. The position itself is not
 * kept. `status` is ok, none (no position: treadmill, manual) or error (tried `tries` times).
 */
export const activityWeather = sqliteTable("activity_weather", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  status: text("status").notNull(),
  source: text("source"),
  fetchedAt: integer("fetched_at").notNull(),
  tries: integer("tries").notNull().default(1),
  error: text("error"),
  tempC: real("temp_c"),
  tempStartC: real("temp_start_c"),
  tempEndC: real("temp_end_c"),
  dewC: real("dew_c"),
  humidity: integer("humidity"),
  feelsC: real("feels_c"),
  windMs: real("wind_ms"),
  gustMs: real("gust_ms"),
  windDir: integer("wind_dir"),
  precipMm: real("precip_mm"),
  cloudPct: integer("cloud_pct"),
  samples: text("samples"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] })]);

/** Best distance per fixed duration of a run (shared/bestefforts.ts), extracted from its stream. */
export const bestEfforts = sqliteTable("best_efforts", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  date: text("date").notNull(),
  durationS: integer("duration_s").notNull(),
  distanceM: real("distance_m").notNull(),
  startS: integer("start_s").notNull(),
  /** Grade-adjusted speed was used. */
  gap: integer("gap", { mode: "boolean" }).notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.durationS] }), index("best_efforts_user_date").on(t.userId, t.date)]);

/** Best average power per duration in one run or ride (shared/power.ts `extractPowerEfforts`), extracted with `best_efforts`; without power there are none. `sport` keeps the two apart: watts on a bike say nothing about running. */
export const powerEfforts = sqliteTable("power_efforts", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  date: text("date").notNull(),
  durationS: integer("duration_s").notNull(),
  watts: real("watts").notNull(),
  startS: integer("start_s").notNull(),
  sport: text("sport").notNull().default("run"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.durationS] }), index("power_efforts_user_date").on(t.userId, t.date)]);

/** The highest average heart rate per duration in one run (shared/hrcurve.ts `extractHrEfforts`), extracted with `best_efforts`. */
export const hrEfforts = sqliteTable("hr_efforts", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  date: text("date").notNull(),
  durationS: integer("duration_s").notNull(),
  bpm: real("bpm").notNull(),
  startS: integer("start_s").notNull(),
  sport: text("sport").notNull().default("run"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.durationS] }), index("hr_efforts_user_date").on(t.userId, t.date)]);

/**
 * The fastest time per distance in one run (shared/bestefforts.ts `extractDistanceEfforts`): the real time from the
 * recorded speed, and the grade-adjusted one when the stream has GAP. Extracted with `best_efforts`, from the same read.
 */
export const distanceEfforts = sqliteTable("distance_efforts", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  date: text("date").notNull(),
  distanceM: real("distance_m").notNull(),
  timeS: real("time_s").notNull(),
  startS: integer("start_s").notNull(),
  gapTimeS: real("gap_time_s"),
  /** From 1 s samples (the kept FIT file): close enough for 400 m. */
  fine: integer("fine", { mode: "boolean" }).notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.distanceM] }), index("distance_efforts_user_date").on(t.userId, t.date)]);

/**
 * Seconds per measure of one run for the period stats (shared/bands.ts, docs/decisions/fartlek-period-stats.md),
 * with the inputs they were computed from; a row whose inputs no longer match is computed again (server/bands.ts).
 */
export const activityBands = sqliteTable("activity_bands", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  date: text("date").notNull(),
  totalS: real("total_s").notNull(),
  z1: real("z1").notNull(), z2: real("z2").notNull(), z3: real("z3").notNull(), z4: real("z4").notNull(), z5: real("z5").notNull(),
  belowS: real("below_s").notNull(),
  atS: real("at_s").notNull(),
  overS: real("over_s").notNull(),
  targetS: real("target_s").notNull(),
  /** BANDS_VERSION in server/bands.ts. */
  version: integer("version").notNull(),
  /** Threshold pace (s/km) that held on the run's date; null = none. */
  thresholdPace: real("threshold_pace"),
  /** Today's target pace (s/km) when computed; null = none. */
  targetPace: real("target_pace"),
  /** Which zones: the runner's bounds (`u:…`) or the watch's (`g`). */
  zonesKey: text("zones_key").notNull(),
  /** The run's detail when computed (`status/version`), so a stream that arrives later is used. */
  detailKey: text("detail_key").notNull(),
  /** Grade-adjusted speed was used. */
  gap: integer("gap", { mode: "boolean" }).notNull().default(false),
  /** Seconds in the five pace zones and the five power zones (shared/pacezones.ts, shared/power.ts); all 0 without bounds or a stream. */
  pz1: real("pz1").notNull().default(0), pz2: real("pz2").notNull().default(0), pz3: real("pz3").notNull().default(0), pz4: real("pz4").notNull().default(0), pz5: real("pz5").notNull().default(0),
  wz1: real("wz1").notNull().default(0), wz2: real("wz2").notNull().default(0), wz3: real("wz3").notNull().default(0), wz4: real("wz4").notNull().default(0), wz5: real("wz5").notNull().default(0),
  /** The pace and power zone bounds the seconds were computed with (comma-separated; empty = none), so a row is computed again when they change. */
  paceKey: text("pace_key").notNull().default(""),
  powerKey: text("power_key").notNull().default(""),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] }), index("activity_bands_user_date").on(t.userId, t.date)]);

/** Garmin's running VO2max per day, shown as a trend in Trends. */
export const vo2max = sqliteTable("vo2max", {
  userId: userRef(),
  date: text("date").notNull(),
  value: real("value").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);

/**
 * The runner's equipment (docs/decisions/fartlek-equipment.md), named after the shoes it first held. `distanceM` and `limitM` hold
 * metres, seconds or sessions, as `unit` says (shared/gear.ts `UNIT_SIZE`). Rows that aren't `manual` are running shoes from the sync
 * source's gear, replaced as a whole on every sync; `retired` things are kept but not counted as active.
 */
export const shoes = sqliteTable("shoes", {
  userId: userRef(),
  /** `garmin:<gear uuid>` or `icu:<gear id>`. */
  id: text("id").notNull(),
  source: text("source", { enum: ["garmin", "intervals", "demo", "manual"] }).notNull(),
  name: text("name").notNull(),
  /** Make and model when the source has them apart from the name. */
  model: text("model"),
  distanceM: real("distance_m").notNull().default(0),
  /** The runner's own limit for the pair, when set. */
  limitM: real("limit_m"),
  firstUsed: text("first_used"),
  retired: integer("retired", { mode: "boolean" }).notNull().default(false),
  fetchedAt: integer("fetched_at").notNull(),
  kind: text("kind", { enum: GEAR_KINDS }).notNull().default("shoes"),
  unit: text("unit", { enum: GEAR_UNITS }).notNull().default("km"),
  /** Manual rows only (the sync leaves those alone): the sports whose new sessions get it by themselves, comma between. */
  defaultSports: text("default_sports").notNull().default(""),
  /** A part's bike (`shoes.id`). */
  hostId: text("host_id"),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

/**
 * What a session was done with, picked by the runner (Garmin's personal API has no gear). Kept apart from `activities`
 * so a re-sync never touches it; what a manual thing has done is its starting amount plus the sessions linked here.
 */
export const activityShoes = sqliteTable("activity_shoes", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  shoeId: text("shoe_id").notNull(),
  /** The bike a part came along with; null for what was picked itself. */
  via: text("via"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.shoeId] }), index("activity_shoes_shoe").on(t.userId, t.shoeId)]);

export const laps = sqliteTable("laps", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  idx: integer("idx").notNull(),
  distanceM: real("distance_m").notNull(),
  durationS: real("duration_s").notNull(),
  avgHr: real("avg_hr"),
  startS: real("start_s"),
  trigger: text("trigger"),
  maxHr: real("max_hr"),
  cadence: real("cadence"),
  elevGain: real("elev_gain"),
  elevLoss: real("elev_loss"),
  /** Power (W) of a ride's lap; time swum, active lengths (0 = rest at the wall) and stroke of a swim's. */
  avgPower: real("avg_power"),
  normPower: real("norm_power"),
  maxPower: real("max_power"),
  swimS: real("swim_s"),
  activeLengths: integer("active_lengths"),
  stroke: text("stroke"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.idx] })]);

/** A swim's lengths as the watch counted them (`SwimDetail` in shared/types.ts, JSON): one row per swim, as it is only read whole. */
export const activityLengths = sqliteTable("activity_lengths", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  data: text("data").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] })]);

/**
 * Where the runner split a lap (seconds from the activity's start) to fix a forgotten lap press.
 * Only how the activity's steps are judged changes; the laps from Garmin stay as they are.
 */
export const activitySplits = sqliteTable("activity_splits", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  atS: integer("at_s").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId, t.atS] })]);

/** The raw FIT file per activity, gzipped, so a parser change re-reads it locally instead of fetching from Garmin again. */
export const activityFiles = sqliteTable("activity_files", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  fetchedAt: integer("fetched_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] })]);

/** ~5 s HR/speed/altitude samples, gzipped JSON (D25). */
export const streams = sqliteTable("streams", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] })]);

export const workouts = sqliteTable("workouts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  date: text("date").notNull(),
  type: text("type").notNull(),
  distanceKm: real("distance_km"),
  durationMin: real("duration_min"),
  zone2: integer("zone2", { mode: "boolean" }).notNull().default(false),
  /** A cross session's sport (shared/types.ts `CROSS_SPORTS`); null on other types and older cross sessions. */
  sport: text("sport"),
  notes: text("notes"),
  status: text("status").notNull().default("planned"),
  skipReason: text("skip_reason"),
  manualActivityId: text("manual_activity_id"),
  manualUnlinked: integer("manual_unlinked", { mode: "boolean" }).notNull().default(false),
  /** Structured steps as JSON (shared/steps.ts `WorkoutSteps`); null = a plain workout. The planned amount is derived from them. */
  steps: text("steps"),
  /** The race-phase blueprint this session came from, e.g. `mp-long#2` (a trailing `h` = held); see shared/blueprints.ts. */
  blueprint: text("blueprint"),
  /** A base week's rotating quality session (docs/decisions/fartlek-phased-road.md, step 5): tempo, fartlek or hills; null otherwise. */
  focus: text("focus"),
  /** Hill repeats run on a treadmill at an incline (docs/decisions/fartlek-phased-road.md): the same reps; false otherwise. */
  treadmill: integer("treadmill", { mode: "boolean" }).notNull().default(false),
  /** Time of day for days with two sessions (docs/decisions/fartlek-two-sessions-a-day.md): am, noon or pm; null = not said. */
  slot: text("slot"),
  /** What a planned ride or swim is (shared/types.ts `EFFORTS`); null on every other session and on one planned without it. */
  effort: text("effort"),
  /** On a brick's second session: the id of the first, on the same date (docs/decisions/fartlek-triathlon.md). */
  brickOf: integer("brick_of"),
  /** A planned swimrun's legs as JSON (`Course` in shared/types.ts); null on every other session. */
  course: text("course"),
  /** The day a suggested week or block put it in the plan; what was run before that day never fills it. Null = added by hand. */
  plannedOn: text("planned_on"),
}, (t) => [index("workouts_user_date").on(t.userId, t.date)]);

export const weekTargets = sqliteTable("week_targets", {
  userId: userRef(),
  weekStart: text("week_start").notNull(),
  km: real("km"),
  minutes: real("minutes"),
  note: text("note"),
}, (t) => [primaryKey({ columns: [t.userId, t.weekStart] })]);

export const races = sqliteTable("races", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  name: text("name").notNull(),
  date: text("date").notNull(),
  distanceKm: real("distance_km").notNull(),
  goalSeconds: integer("goal_seconds"),
  priority: text("priority").notNull().default("A"),
  /** The finish time of a race that has been run, and the activity it was. */
  resultSeconds: integer("result_seconds"),
  activityId: text("activity_id"),
  /** Race pace (sec/km) the race phase trains at, where it came from and when it was locked (docs/decisions/fartlek-race-specific-phase.md). */
  mpSec: real("mp_sec"),
  hmpSec: real("hmp_sec"),
  paceSource: text("pace_source"),
  paceLockedOn: text("pace_locked_on"),
  /** The runner's cap on a build week's km on the way to this race (docs/decisions/fartlek-long-run-ceiling.md); null = none. */
  peakKm: real("peak_km"),
  /** "run", "tri" with its three legs as JSON (`RaceLegs` in shared/types.ts) or "swimrun" with its course (`RaceCourse`). */
  kind: text("kind").notNull().default("run"),
  legs: text("legs"),
});

/**
 * What Fartlek predicted for a race the day before it, against the result (docs/decisions/fartlek-race-results.md):
 * every model's estimate and the inputs, per model version, so the models can be tuned later.
 */
/**
 * The race plan's weeks (docs/decisions/fartlek-race-plan-skeleton.md): phase, role and km target of every week from the plan's start to the end
 * of the race's recovery. `km` null = the week is in a block, whose week_targets row holds its target. Never read as planned load or tolerance.
 */
export const racePlanWeeks = sqliteTable("race_plan_weeks", {
  userId: userRef(),
  weekStart: text("week_start").notNull(),
  raceId: integer("race_id").notNull(),
  phase: text("phase").notNull(),
  role: text("role").notNull(),
  km: real("km"),
  longKm: real("long_km"),
  computedOn: text("computed_on").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.weekStart] }), index("race_plan_weeks_race").on(t.userId, t.raceId)]);

export const raceChecks = sqliteTable("race_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  raceId: integer("race_id").notNull(),
  modelVersion: integer("model_version").notNull(),
  date: text("date").notNull(),
  distanceKm: real("distance_km").notNull(),
  resultSeconds: integer("result_seconds").notNull(),
  predictedSeconds: integer("predicted_seconds"),
  model: text("model"),
  /** JSON: [{ model, seconds }] for each model that had its inputs. */
  models: text("models").notNull(),
  /** JSON: CS, D′, weekly km, mean pace, decoupling, CTL on the day before. */
  inputs: text("inputs").notNull(),
  createdAt: integer("created_at").notNull(),
}, (t) => [uniqueIndex("race_checks_race_version").on(t.userId, t.raceId, t.modelVersion)]);

/** Training blocks (replaced phases). A block covers `weeks` whole weeks from `startWeek`; workouts belong to it by date. */
export const blocks = sqliteTable("blocks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  kind: text("kind").notNull(),
  name: text("name"),
  startWeek: text("start_week").notNull(),
  weeks: integer("weeks").notNull(),
  note: text("note"),
  /** Run km the block aims at over all its weeks (docs/decisions/fartlek-block-goals.md); null = no goal set. */
  goalKm: real("goal_km"),
  /** Or a goal in minutes: the total, or per sport as JSON ({ bike: 2520 }). At most one of the three is set. */
  goalMin: integer("goal_min"),
  goalSports: text("goal_sports"),
}, (t) => [index("blocks_user_start").on(t.userId, t.startWeek)]);

/** Thresholds with the date they hold from, per sport: pace and heart rate for running, `ftp` and heart rate for the bike, `css` for swimming. */
export const thresholds = sqliteTable("thresholds", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  effectiveDate: text("effective_date").notNull(),
  paceSecPerKm: real("pace_sec_per_km"),
  hr: integer("hr"),
  sport: text("sport").notNull().default("run"),
  /** Functional threshold power, W. */
  ftp: real("ftp"),
  /** Critical swim speed, seconds per 100 m. */
  css: real("css"),
  /** The test it was worked out from, as typed (`ThresholdTest`, JSON); null = typed in as it is. */
  test: text("test"),
}, (t) => [uniqueIndex("thresholds_user_sport_date").on(t.userId, t.sport, t.effectiveDate)]);

export const painEntries = sqliteTable("pain_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  date: text("date").notNull(),
  activityId: text("activity_id"),
  area: text("area").notNull(),
  level: integer("level").notNull(),
  note: text("note"),
});

/** Critical speed tests. `inputs` holds what was typed (JSON), so a test can be shown again; CS and D′ are computed when it is saved. */
export const csTests = sqliteTable("cs_tests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  date: text("date").notNull(),
  /** trials = two or three maximal efforts, three_min = the 3-minute all-out test. */
  kind: text("kind").notNull(),
  inputs: text("inputs").notNull(),
  csMps: real("cs_mps").notNull(),
  dPrimeM: real("d_prime_m").notNull(),
}, (t) => [index("cs_tests_user_date").on(t.userId, t.date)]);

/** Critical power tests, like `cs_tests`: `inputs` holds what was typed (JSON); CP (W) and W′ (J) are computed when saved. */
export const cpTests = sqliteTable("cp_tests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  date: text("date").notNull(),
  /** trials = two to five maximal efforts (watts and time), three_min = the 3-minute all-out test. */
  kind: text("kind").notNull(),
  inputs: text("inputs").notNull(),
  cp: real("cp").notNull(),
  wPrimeJ: real("w_prime_j").notNull(),
}, (t) => [index("cp_tests_user_date").on(t.userId, t.date)]);

/** The runner's own session templates (the session library): steps as JSON, shown as text in their language. */
export const sessionTemplates = sqliteTable("session_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  sport: text("sport"),
  effort: text("effort"),
  steps: text("steps").notNull(),
  /** A swimrun's legs as JSON; its `steps` is then empty. */
  course: text("course"),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("session_templates_user").on(t.userId)]);

/** Known absence marked in advance (docs/decisions/fartlek-life-calendar.md): days, and what can be run on them. */
export const awayPeriods = sqliteTable("away_periods", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  /** off | easy | nolong (shared/away.ts). */
  kind: text("kind").notNull(),
  /** `easy` only: at most this many runs a week on the days; null = every run day. */
  runs: integer("runs"),
  label: text("label"),
  /** A pause (docs/decisions/fartlek-sick-mode.md): sickHead | sickBody | injury | tired (shared/pause.ts); null = a period marked in the life calendar. */
  reason: text("reason"),
  /** The answer to the first week back at 70 % (shared/backweek.ts `BackAnswer`, JSON), with what undo needs; null = not answered. */
  back: text("back"),
}, (t) => [index("away_periods_user").on(t.userId, t.fromDate)]);

/** "Det är inget" on the injury offer (docs/decisions/fartlek-sick-mode.md): the offer stays away until pain is logged after this day. */
export const injuryOffers = sqliteTable("injury_offers", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  dismissedOn: text("dismissed_on").notNull(),
});

/** What the runner writes down per activity. Kept apart from `activities` so a Garmin re-sync never touches it. */
export const activityLogs = sqliteTable("activity_logs", {
  userId: userRef(),
  activityId: text("activity_id").notNull(),
  note: text("note"),
  rpe: integer("rpe"),
  carbsG: integer("carbs_g"),
  nausea: integer("nausea"),
  bloating: integer("bloating"),
  cramps: integer("cramps"),
  feel: integer("feel"),
}, (t) => [primaryKey({ columns: [t.userId, t.activityId] })]);

export const checkins = sqliteTable("checkins", {
  userId: userRef(),
  date: text("date").notNull(),
  soreness: integer("soreness"),
  /** How the body feels before a key session on a low-form day: fresh / normal / heavy (decision fartlek-today). */
  feel: text("feel"),
  note: text("note"),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);

/** Body weight, one row per day it was entered (docs/decisions/fartlek-body-weight.md). Newest on or before a date is the weight on that date. */
export const bodyWeights = sqliteTable("body_weights", {
  userId: userRef(),
  date: text("date").notNull(),
  kg: real("kg").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);

export const wellness = sqliteTable("wellness", {
  userId: userRef(),
  date: text("date").notNull(),
  hrvWeeklyAvg: real("hrv_weekly_avg"),
  hrvLastNight: real("hrv_last_night"),
  hrvBaselineLow: real("hrv_baseline_low"),
  restingHr: real("resting_hr"),
  bodyBatteryMax: real("body_battery_max"),
  sleepScore: real("sleep_score"),
  /** Seconds asleep; Apple Health's export has time asleep but no score. */
  sleepS: integer("sleep_s"),
  fetchedAt: integer("fetched_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);

/** The runner's overrides of the planning engine's tuning table (shared/tuning.ts), as JSON; only an admin writes it. */
export const engineTuning = sqliteTable("engine_tuning", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  overrides: text("overrides").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/**
 * The morning notification (docs/decisions/fartlek-morning-push.md): the local time it goes out, null when off,
 * and the local date it last went out.
 */
export const morningPush = sqliteTable("morning_push", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  time: text("time"),
  sentOn: text("sent_on"),
});

/**
 * A routine of the runner's own next to Fartlek's templates (docs/decisions/fartlek-gym-module.md). `tag` says
 * what it trains (legs, upper, full, other), so the run week can tell when legs are a bad idea.
 */
export const gymRoutines = sqliteTable("gym_routines", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  name: text("name").notNull(),
  tag: text("tag").notNull().default("other"),
  /** JSON `LayoutEntry[]` (shared/gymplan.ts). */
  layout: text("layout").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [index("gym_routines_user").on(t.userId)]);

/** How the runner's own exercise (`x:<name>`) is loaded and trained, so progression and stats treat it right. */
export const gymExercises = sqliteTable("gym_exercises", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  name: text("name").notNull(),
  load: text("load").notNull(),
  pattern: text("pattern").notNull(),
  step: real("step").notNull(),
}, (t) => [uniqueIndex("gym_exercises_user_name").on(t.userId, t.name)]);

/**
 * A gym session logged in Fartlek or imported (docs/decisions/fartlek-gym-module.md). `clientId` is made on
 * the phone when the session starts (or `bolt:<stamp>` for an import), so a resend saves it once.
 */
export const gymSessions = sqliteTable("gym_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  clientId: text("client_id").notNull(),
  date: text("date").notNull(),
  startedAt: integer("started_at"),
  finishedAt: integer("finished_at"),
  /** A, B, C, or null for a free or imported session. */
  template: text("template"),
  /** The name another app gave the session (imports). */
  name: text("name"),
  /** The joint check-in before the session: none, some, pain. */
  feel: text("feel"),
  /** The planned gym session it was started from. */
  workoutId: integer("workout_id"),
  source: text("source").notNull().default("fartlek"),
  /** JSON `LayoutEntry[]`: the session as it stood when finished, skipped exercises included (shared/gymplan.ts). */
  layout: text("layout"),
  /** The runner's own routine it was started from; finishing the session makes its layout the routine's. */
  routineId: integer("routine_id").references(() => gymRoutines.id, { onDelete: "set null" }),
}, (t) => [uniqueIndex("gym_sessions_client").on(t.userId, t.clientId), index("gym_sessions_user_date").on(t.userId, t.date)]);

/** One set of a gym session. `exercise` is a catalogue id (shared/gym.ts) or `x:<name>`. */
export const gymSets = sqliteTable("gym_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userRef(),
  sessionId: integer("session_id").notNull().references(() => gymSessions.id, { onDelete: "cascade" }),
  /** The exercise's place in the session, and the set's place in the exercise. */
  position: integer("position").notNull(),
  setIndex: integer("set_index").notNull(),
  exercise: text("exercise").notNull(),
  slot: text("slot"),
  /** work, warmup, drop. */
  kind: text("kind").notNull().default("work"),
  kg: real("kg"),
  reps: integer("reps"),
  seconds: integer("seconds"),
  /** The comment on the exercise in this session; kept on the exercise's first set (`setIndex` 0). */
  note: text("note"),
}, (t) => [index("gym_sets_session").on(t.sessionId), index("gym_sets_user_exercise").on(t.userId, t.exercise)]);
