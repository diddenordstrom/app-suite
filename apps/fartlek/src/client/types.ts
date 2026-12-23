import type { ActivityGear } from "@/shared/gear";
import type { SwimrunPage } from "@/shared/sportpage";
import type { PauseReason } from "@/shared/pause";
import type { Floor } from "@/shared/floor";
import type { BackFields } from "@/shared/backweek";
import type { GymSessionFull } from "@/shared/gymplan";
import type { Feel, KeyFix, LowFormPlan, MovePlan, TooHard } from "@/shared/today";
import type { HomeTri } from "@/shared/triday";
import type { InjuryStop } from "@/shared/racephase";
import type { CatchUp, Overload, WeekReview } from "@/shared/weekreview";
import type { MonthStatus, SessionView, WeekStatus, WeekSummary } from "@/shared/compliance";
import type { ActivityLoad, PmcPoint } from "@/shared/load";
import type { AreaTrend, Countdown, Readiness } from "@/shared/recovery";
import type { ThresholdPoint, ThresholdProposal } from "@/shared/threshold";
import type { ZoneSecs } from "@/shared/zones";
import type { ActivityLog, Durability, FuelAdvice } from "@/shared/activitylog";
import type { CsZones, ThresholdComparison } from "@/shared/criticalspeed";
import type { Activity, BodyWeight, Block, Checkin, Lap, Msg, PainEntry, Race, Threshold, Wellness, Workout } from "@/shared/types";
import type { BlockSummary, RaceHints } from "@/shared/blocks";
import type { QualityView, SpiceOffer } from "@/shared/nextweek";
import type { StepMatchResult } from "@/shared/stepmatch";
import type { StreamSuggestion } from "@/shared/streamsteps";
import type { CurvePoint, Estimate, Period, TrainingContext } from "@/shared/bestefforts";

export type { WeekSummary, SessionView };

export interface GarminInfo { connected: boolean; source?: "garmin" | "intervals" | null; light?: boolean; lastSyncAt?: number | null; lastError?: string | null; daysLeft?: number | null; keyExpiresOn?: string | null; connectedAt?: number; retryAt?: number | null; syncing?: boolean; autoSyncDue?: boolean }

export interface HomeData {
  today: string;
  /** Sick mode: the pause today falls in, with what the week held before it (docs/decisions/fartlek-sick-mode.md). */
  pause: { id: number; reason: PauseReason; from: string; to: string; day: number; before: { sessions: number; km: number };
    /** The least that keeps fitness meanwhile, and how much of it the last seven days hold (shared/floor.ts). */
    floor: Floor & { done: number };
    /** The morning push is on and silenced while paused. */
    pushOff: boolean;
    /** An injury's area (shared/types.ts PAIN_AREAS) and its way back; null for illness. */
    area: string | null;
    way: { step: 1 | 2 | 3; lowDays: number; today: number | null; yesterday: number | null } | null } | null;
  floors: Record<PauseReason, Floor>;
  /** The first week back after a pause at 70 % (shared/backweek.ts): offered, or taken and still possible to undo. */
  back: { id: number; state: "offer" | "eased"; to: string; sessions: (Workout & { was: BackFields })[]; km: { from: number; to: number } | null; stamp: string } | null;
  /** The engine's offer of injury mode (shared/racephase.ts `injuryStop`), with the pain of the last days; null when paused or dismissed. */
  injuryOffer: { reason: "severe" | "repeated"; level: number; dates: string[]; area: string | null; days: { date: string; level: number | null }[] } | null;
  hasData: boolean;
  week: WeekSummary;
  /** The day, the bars and the month in time, when rides or swims are part of them (docs/decisions/fartlek-triathlon.md). */
  tri?: HomeTri;
  ringGoal: number | null;
  ringGoalSource: "plan" | "average" | null;
  remaining: SessionView[];
  month: { plannedKm: number; actualKm: number; soFarKm: number; runs: number; status: MonthStatus; reasons: Msg[]; weeks: { weekStart: string; actualKm: number; targetKm: number | null; status: WeekStatus }[] };
  readiness: Readiness;
  painTrends: AreaTrend[];
  /** The "Idag" card: today's sessions, runs left behind this week, the low-form suggestion and today's feel answer. */
  todaySessions: SessionView[];
  /** Monday's check-in: last week's review, in the first days of a week. */
  review: (WeekReview & { weekEnd: string; catchUp: CatchUp | null }) | null;
  /** Form run under the governor's floor two weeks in a row (or far under it last week): the check-in suggests a lighter week. */
  overload?: Overload | null;
  missed: (SessionView & { moveTo: string | null; swap: Extract<MovePlan, { kind: "swap" }> | null })[];
  /** A session much harder than planned in the last days, and the first step of the dial; easy runs run too fast. */
  tooHard: TooHard | null;
  tooFast: Workout[];
  lowForm: LowFormPlan | null;
  keyFixes: KeyFix[];
  /** The week's easy long run on an offer week, with the spice choices (docs/decisions/fartlek-phased-road.md, step 6). */
  spice?: SpiceOffer | null;
  feel: Feel | null;
  /** Today's check-in answers, to prefill the sheet: soreness (1–5) and the day's logged pain not tied to a run. */
  checkin: { soreness: number | null; pain: { area: string; level: number } | null };
  bodyBattery: Wellness | null;
  races: (Race & { countdown: Countdown; goalPace: number | null; neededThreshold: number | null; prediction: HomePrediction | null })[];
  threshold: Threshold | null;
  proposal: ThresholdProposal | null;
  lastRun: (Activity & { zoneSecs: ZoneSecs | null; easyScore: number | null; load: ActivityLoad }) | null;
  fitness: PmcPoint | null;
  /** Last 42 days of fitness and fatigue, for the small chart on Home. */
  loadTrend: { date: string; ctl: number; atl: number }[];
  block: Block | null;
  garmin: GarminInfo;
  /** The intervals.icu add-on, when connected: workouts already sent on to the watch. */
  watch: { sent: number[] } | null;
}

/** A week of the plan, with its form the day after it as a share of fitness (null for a week with nothing done or planned). */
export type PlanWeek = WeekSummary & { formPct?: number | null };
export interface PlanData { today: string; weeks: PlanWeek[]; races: Race[]; blocks: Block[];
  /** The race plan's targets for weeks not in a block yet (docs/decisions/fartlek-race-plan-skeleton.md). */
  skeleton?: Record<string, { phase: string; km: number; longKm: number | null }> }

/** Form (fitness − fatigue) into the block and out of it, or today while it runs; null before it starts. */
export interface FormPoint { value: number; pct: number }
export type BlockWithSummary = Block & { summary: BlockSummary; form: { start: FormPoint | null; end: FormPoint | null; running: boolean } | null };
export interface BlocksData { today: string; blocks: BlockWithSummary[]; races: Race[]; /** Real injury while an A race's phase is on (shared/recovery.ts `injuryStop`); null otherwise. */ injury: InjuryStop | null; /** Minutes trained a week over the last four whole weeks; only when another sport is on. */ recentMin?: number }
export interface RaceHintsData { today: string; hints: Record<string, RaceHints> }

/** `planned`: the planned session the activity filled, for its icon; null when it filled none. */
export type ActivityRow = Activity & { kcal: number | null; easyScore: number | null; load: ActivityLoad; suggestedThreshold: boolean; pain: PainEntry[]; planned: Pick<Workout, "type" | "sport" | "effort"> | null; /** A ride or swim whose file hasn't come, or couldn't be fetched. */ detail?: "pending" | "failed" };

export interface ActivityDetail {
  /** On a swimrun while swimrun is picked. */
  swimrun?: SwimrunPage;
  activity: Activity;
  /** The gym session logged in Fartlek that is this Garmin gym activity. */
  gymSession: GymSessionFull | null;
  /** Estimated kcal of a run from the weight on its day; null for other sports or without a weigh-in. */
  kcal: number | null;
  /** The weight the kcal estimate used. */
  kcalKg: number | null;
  metrics: { zoneSecs: ZoneSecs | null; easyScore: number | null; load: ActivityLoad; trimp: number | null };
  /** Seconds in the pace zones and, when the run had power, the power zones; null without detail. */
  zoneTimes: { pace: ZoneSecs; power: ZoneSecs | null } | null;
  detailStatus: string;
  detailError: string | null;
  laps: (Lap & { pace: number | null; gapPace: number | null; isInterval: boolean; range: "in" | "above" | "below" | null })[];
  estimate: Threshold | null;
  histogram: { bpm: number; secs: number }[];
  series: { t: number; hr: number | null; pace: number | null; alt: number | null; cad: number | null; /** Share left (%) of the reserve above critical speed or power. */ res?: number | null; /** A ride's watts. */ w?: number | null }[];
  reserve: (import("@/shared/reserve").ReserveLimit & Pick<import("@/shared/reserve").Reserve, "low" | "overdrawn">) | null;
  avgCadence: number | null;
  pain: PainEntry[];
  suggestedThreshold: boolean;
  log: ActivityLog;
  logMetrics: { srpe: number | null; gPerH: number | null; gi: number | null };
  durability: Durability | null;
  /** The weather during the run (the weather add-on); null when it is off or has none. */
  weather: import("./weatheraddon").RunWeather | null;
  /** The pair the run was done in, and the pairs to choose from (the runner's own, not retired, plus the run's own) with their km. */
  /** What the session was done with; null for a session of a sport that isn't on. */
  gear: ActivityGear | null;
  /** The run's best efforts (fastest time per distance, best distance per duration) with where each starts, s into the activity. */
  /** Personal bests and a long-run badge this run earned (docs/decisions/fartlek-race-bid-reveal.md). */
  changes: { pbs: import("@/shared/runchanges").Pb[]; longest: import("@/shared/runchanges").Longest | null } | null;
  efforts: { distances: { distanceM: number; timeS: number; startS: number; gapTimeS: number | null; fine: boolean }[]; durations: { durationS: number; distanceM: number; startS: number }[] };
  /** The workout this run counts for; `match` when it has steps. */
  planned: { workout: Workout; match: StepMatchResult | null; suggestion: StreamSuggestion | null } | null;
  /** "Was this a race?" (raceresults.tsx), and the race this run was the result of. */
  candidate: import("./raceresults").RaceCandidate | null;
  race: Race | null;
  /** A ride or a swim of a sport that is on (pages/RideDetail.tsx, pages/SwimDetail.tsx); left out for everything else. */
  sport?: import("@/shared/sportpage").SportDetail;
  /** The other half of a brick; left out when it isn't one. */
  brick?: import("@/shared/sportpage").BrickLink;
}

export interface FuelRow { id: string; date: string; name: string; minutes: number; carbsG: number; gPerH: number; gi: number | null; nausea: number | null; bloating: number | null; cramps: number | null; feel: number | null }
export interface DurabilityRow { id: string; date: string; name: string; km: number; driftPct: number; thirds: { pace: number; hr: number }[] }

export interface CsTest { id: number; date: string; kind: "trials" | "three_min"; inputs: unknown; csMps: number; dPrimeM: number; paceSecPerKm: number }

export interface TrendsData {
  today: string;
  /** First day of the window the curves cover. */
  from: string;
  /** Km per week; not on Fartlek's pages any more, kept for the portfolio's Fartlek landing. */
  weekly: { weekStart: string; actualKm: number; plannedKm: number | null; runs: number; minutes: number; status: WeekStatus; future: boolean }[];
  load: { series: PmcPoint[]; race: Race | null; planEnd: string | null };
  /** Ramp and Variation i veckan: the last 12 weeks (shared/rhythm.ts), whatever the range. */
  rhythm: { ramp: import("@/shared/rhythm").RampWeek[]; mean: { mean: number; pct: number | null } | null; ctlNow: number; weeks: import("@/shared/rhythm").WeekRhythm[] };
  /** Seconds in heart rate zones 1–5 over the range, runs only (Fördelning). */
  zoneSecs: import("@/shared/zones").ZoneSecs;
  /** The same in pace zones, and in power zones (null when no run in the range had power). */
  paceZoneSecs: import("@/shared/zones").ZoneSecs;
  powerZoneSecs: import("@/shared/zones").ZoneSecs | null;
  easy: { id: string; date: string; km: number; hr: number | null; pace: number | null; rawPace: number | null; score: number | null; cadence: number | null }[];
  threshold: { points: (ThresholdPoint & { activityId: string; name: string; inRange: number | null })[]; estimates: Threshold[]; current: Threshold | null; proposal: ThresholdProposal | null };
  cs: { tests: CsTest[]; latest: CsView | null; olderTest: CsTest | null };
  /** The bid for the next race, null without a race ahead (docs/decisions/fartlek-race-bid-reveal.md). */
  bid: { race: { id: number; name: string; date: string; distanceKm: number } | null; raceKey: string | null; items: { key: string; distanceKm: number; seconds: number; history: { date: string; seconds: number | null }[] }[] } | null;
  best: BestEffortsData;
  hrCurve: import("./hrcurve").HrCurveData;
  vo2max: Vo2maxData;
  log: { fuel: FuelRow[]; fuelAdvice: FuelAdvice; durability: DurabilityRow[] };
  pain: { trends: AreaTrend[]; entries: PainEntry[] };
  /** Daily, or one row a week (the week's mean) when the window is longer than a year and a half. */
  wellness: Wellness[];
  checkins: Checkin[];
  /** Weigh-ins over the window. */
  weights: BodyWeight[];
  /** Run km per calendar month over the window; the current month is `partial`. */
  monthly: { month: string; km: number; partial: boolean }[];
  /** "Kvalitetspass i veckan" (server/quality.ts). */
  quality: QualityView;
  /** Värme (shared/heat.ts): easy runs with weather over the last 12 months from `from`; null without any. */
  heat: (import("@/shared/heat").HeatView & { from: string }) | null;
  /** Blocks over the window and the plan ahead, for the bands behind the curves. */
  blocks: Block[];
  races: { id: number; name: string; date: string; priority: Race["priority"] }[];
}

export interface HomePrediction { seconds: number | null; trendPerWeek: number | null }

/** Critical speed as Trends shows it: automatic from best efforts unless a newer test wins. */
export interface CsView {
  source: "auto" | "test";
  csMps: number; dPrimeM: number; paceSecPerKm: number; r2: number | null;
  testDate: string | null;
  auto: { csMps: number; dPrimeM: number; paceSecPerKm: number; r2: number | null; efforts: CurvePoint[]; newest: string } | null;
  before: { paceSecPerKm: number; date: string } | null;
  zones: CsZones;
  comparison: ThresholdComparison | null;
}

export interface CurveCompare {
  kind: "block" | "rolling";
  current: Period; previous: Period;
  currentName?: string | null; previousName?: string | null; currentKind?: string; previousKind?: string;
  currentCurve: CurvePoint[]; previousCurve: CurvePoint[];
}
export interface BestEffortsData { pending: number; allTime: CurvePoint[]; distances: import("@/shared/bestefforts").DistanceBestRow[]; block: CurveCompare | null; rolling: CurveCompare; gapShare: number | null }

export interface RacePredictionData {
  raceId: number;
  current: { seconds: number; model: "cs" | "riegel" | "marathon" | "between"; from: CurvePoint | null; estimates: Estimate[] | null } | null;
  trendPerWeek: number | null;
  history: { date: string; seconds: number | null }[];
  training: TrainingContext;
}

export interface Vo2maxData { points: { date: string; value: number }[]; latest: { date: string; value: number } | null; change8w: number | null }
