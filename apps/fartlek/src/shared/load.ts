import { range, type ISODate } from "./dates";
import { plannedKmOf } from "./compliance";
import { crossSportOf, isRunType, isStrengthType, type Activity, type Course, type CrossSport, type Discipline, type Effort, type Segment, type SportThreshold, type Threshold, type TriSport, type Workout, type WorkoutType } from "./types";
import { disciplineOf, effortOf, EFFORT_IF, swimrunEffort, workoutDiscipline, ZONE_IF } from "./sports";
import { courseLegs } from "./swimrun";
import { BIKE_KMH_DEFAULT, bikeLoad, isOpenWater, plannedBikeLoad, plannedSwimLoad, swimHourly, swimLoad, SWIM_PACE_DEFAULT, type SportRef } from "./sportload";
import type { ZoneSecs } from "./zones";
import { stepMetres, stepSecs } from "./sportsteps";
import { flattenSteps, type StepTarget, type WorkoutSteps } from "./steps";
import { trustedRatio } from "./gap";
import { r1 } from "./num";
import { powerLoad } from "./power";

const NO_PACE_TYPES = ["trail_running", "treadmill_running", "indoor_running", "virtual_run"];

/**
 * Load per activity, best available (D12): rTSS (pace vs threshold pace) for road runs,
 * else a heart-rate load, else a duration fallback. Labelled "Load" in the UI.
 *
 * rTSS is judged on grade-adjusted pace (GAP) when the run has altitude: the average pace divided by the run's
 * `gapRatio` (shared/gap.ts), so a hilly run scores what it was worth on the flat. Without one it is raw pace.
 *
 * The heart-rate load ("hrTSS") is judged on heart-rate reserve: (avg − resting) / (threshold − resting),
 * squared, × 100 per hour. Plain avg / threshold gave resting heart rate a load of its own (about 9 an hour
 * at 55 bpm), which a 9-hour hike turned into a week's worth (docs/decisions/fartlek-load-other-sports.md).
 *
 * Without pace against a threshold or a heart rate, the session RPE the runner logged sets the intensity
 * (`rpeIntensity`), so a run logged by hand without a watch still counts for what it was
 * (docs/decisions/fartlek-light-mode.md). Only without that too does the duration fallback apply.
 */
/** `parts`: a swimrun, each stretch by its own method and added up. */
export type LoadMethod = "rTSS" | "hrTSS" | "pTSS" | "sTSS" | "sRPE" | "duration" | "parts";
/** How a day's load feeds fitness (CTL) and fatigue (ATL); the two differ for other sports. */
export interface DayLoad { fitness: number; fatigue: number }
/**
 * `load` is the activity's own load; `fitness` and `fatigue` are what it adds to the two after its sport's factors.
 * `gap`: rTSS was judged on grade-adjusted pace. `rough`: a swim's pace was judged on something shaky, the distance of open water or a
 * time that has the rests at the wall in it.
 */
export interface ActivityLoad extends DayLoad { load: number; method: LoadMethod; sport: Sport; gap?: boolean; rough?: "openWater" | "rests" }

/**
 * How much of each sport's load counts towards a runner's fitness and fatigue. Other sports build the engine but
 * not running economy, tendons or speed, while the legs still get tired: a hike counts half towards fitness and
 * 70 % towards fatigue. Strength has a fixed load per minute (`STRENGTH_PER_HOUR`) that counts the same in both, as
 * in TrainingPeaks: a sport done every week that counts only as fatigue would keep form below zero for as long as the
 * runner keeps doing it (docs/decisions/fartlek-load-other-sports.md). Yoga, pilates and stretching ("mobility") count
 * nothing: they are recovery, not training load (docs/decisions/fartlek-cross-sports.md).
 */
export const SPORT_FACTORS = {
  run: { fitness: 1, fatigue: 1 },
  bike: { fitness: 0.7, fatigue: 0.7 },
  swim: { fitness: 0.7, fatigue: 0.7 },
  hike: { fitness: 0.5, fatigue: 0.7 },
  walk: { fitness: 0, fatigue: 0.3 },
  mobility: { fitness: 0, fatigue: 0 },
  strength: { fitness: 1, fatigue: 1 },
  other: { fitness: 0.7, fatigue: 0.7 },
} as const satisfies Record<string, DayLoad>;
export type Sport = keyof typeof SPORT_FACTORS;

export function sportOf(typeKey: string): Sport {
  if (isRunType(typeKey)) return "run";
  if (isStrengthType(typeKey)) return "strength";
  if (/walk/.test(typeKey)) return "walk";
  if (crossSportOf(typeKey) === "yoga") return "mobility";
  if (/hik|mountaineer/.test(typeKey)) return "hike";
  if (/cycl|bik|ride/.test(typeKey)) return "bike";
  return "other";
}

/** The sport an activity's load is counted in: `sportOf`, with swimming on its own. Its factors are "other"'s, so no number moves. */
export const loadSportOf = (typeKey: string): Sport => (disciplineOf(typeKey) === "swim" ? "swim" : sportOf(typeKey));

/** A gym session's load per hour, whatever the heart rate (it says little in the gym); a planned one has the same. */
export const STRENGTH_PER_HOUR = 30;

/** Resting heart rate assumed when none is known (no Garmin wellness on or before the day). */
export const REST_HR_DEFAULT = 50;

const tss = (hours: number, intensity: number) => hours * Math.min(intensity, 1.2) ** 2 * 100;
const split = (load: number, sport: Sport): DayLoad => ({ fitness: load * SPORT_FACTORS[sport].fitness, fatigue: load * SPORT_FACTORS[sport].fatigue });

/** Intensity of a heart rate against threshold, on heart-rate reserve: resting is 0, threshold is 1. */
export function hrIntensity(hr: number, thresholdHr: number, restingHr: number | null): number {
  const rest = restingHr ?? REST_HR_DEFAULT;
  if (thresholdHr <= rest) return hr / thresholdHr;
  return Math.max(0, (hr - rest) / (thresholdHr - rest));
}

/** Intensity (share of threshold) of a session RPE 0–10: 3 easy ≈ 0.68, 5 steady ≈ 0.80, 8 threshold ≈ 0.98, 10 = 1.1. */
export const rpeIntensity = (rpe: number) => 0.5 + 0.06 * Math.min(Math.max(rpe, 0), 10);

type LoadInput = Pick<Activity, "typeKey" | "isRun" | "distanceM" | "durationS" | "avgHr" | "gapRatio" | "avgPower" | "normPower" | "swimS"> & { rpe?: number | null };

/** A ride against FTP or a swim against CSS; null when the threshold or what it is compared with is missing. */
function sportScore(a: LoadInput, s: SportThreshold | null): { load: number; method: LoadMethod; rough?: ActivityLoad["rough"] } | null {
  const d = a.isRun ? null : disciplineOf(a.typeKey), watts = a.normPower ?? a.avgPower;
  if (d === "bike" && s?.ftp && watts) return { load: bikeLoad(a.durationS, watts, s.ftp), method: "pTSS" };
  if (d !== "swim" || !s?.css || !(a.distanceM > 0) || !(a.durationS > 0)) return null;
  const rough = isOpenWater(a.typeKey) ? "openWater" : a.swimS ? null : "rests";
  return { load: swimLoad(a.swimS || a.durationS, a.distanceM, s.css), method: "sTSS", ...(rough ? { rough } : {}) };
}

/**
 * `bySport`: the bike's or the pool's threshold on the activity's day, for a sport that is turned on. A ride with power is then judged
 * against FTP and a swim against CSS, else heart rate against the sport's own threshold heart rate. Without any of them, and for every
 * other sport, the load is worked out as it always was.
 */
export function activityLoad(
  a: LoadInput, t: Threshold | null, restingHr: number | null = null, bySport: { threshold: SportThreshold | null } | null = null,
): ActivityLoad {
  const hours = a.durationS / 3600;
  const sport: Sport = a.isRun ? "run" : loadSportOf(a.typeKey);
  const out = (load: number, method: LoadMethod): ActivityLoad => {
    const l = split(load, sport);
    return { load, method, sport, fitness: Math.round(l.fitness), fatigue: Math.round(l.fatigue) };
  };
  if (sport === "strength") return out(Math.round(hours * STRENGTH_PER_HOUR), "duration");
  if (a.isRun && !NO_PACE_TYPES.includes(a.typeKey) && a.distanceM > 0 && a.durationS > 0 && t?.paceSecPerKm) {
    const r = trustedRatio(a.gapRatio);
    const pace = a.durationS / ((a.distanceM * (r ?? 1)) / 1000);
    return { ...out(Math.round(tss(hours, t.paceSecPerKm / pace)), "rTSS"), ...(r != null ? { gap: true } : {}) };
  }
  const own = sportScore(a, bySport?.threshold ?? null), thresholdHr = (!a.isRun && bySport?.threshold?.hr) || t?.hr;
  // Open water goes by heart rate first: its distance is the shakiest number a watch gives.
  if (own && !(own.rough === "openWater" && a.avgHr && thresholdHr)) return { ...out(own.load, own.method), ...(own.rough ? { rough: own.rough } : {}) };
  if (a.avgHr && thresholdHr) return out(Math.round(tss(hours, hrIntensity(a.avgHr, thresholdHr, restingHr))), "hrTSS");
  if (a.rpe != null) return out(Math.round(tss(hours, rpeIntensity(a.rpe))), "sRPE");
  return out(Math.round(hours * (a.isRun ? 55 : 40)), "duration");
}

/**
 * A run's load from its power (docs/decisions/fartlek-pace-power-zones.md), the choice "Effekt när den finns": 100 for an hour at
 * critical power, (hours × (NP ÷ CP)²) × 100, with NP the normalized power (else the average) and the intensity held to 1.2 like the other loads.
 */
export function powerBasedLoad(a: Pick<Activity, "durationS" | "avgPower" | "normPower">, cp: number): ActivityLoad {
  const load = powerLoad(a.durationS, (a.normPower ?? a.avgPower)!, cp);
  const l = split(load, "run");
  return { load, method: "pTSS", sport: "run", fitness: Math.round(l.fitness), fatigue: Math.round(l.fatigue) };
}

/** A done swimrun's load by sport. `legs` holds each stretch's own, in order; `estimated` when a swim in it was judged on its pace. */
export interface SwimrunLoad { load: number; run: number; swim: number; fitness: number; fatigue: number; legs: number[]; estimated: boolean }

/**
 * Each stretch by its own sport's formula, then added up, never the whole session's distance over its whole time: a run leg as any
 * run against running's threshold, a swim leg as open water (heart rate against the swim's threshold first, else pace against CSS),
 * and a change over nothing. Pace with a pull buoy, paddles and shoes is not quite CSS's, so a load from it is an estimate.
 */
export function swimrunLoad(segments: readonly Segment[], t: Threshold | null, swim: SportThreshold | null, restingHr: number | null = null): SwimrunLoad {
  let run = 0, water = 0, estimated = false;
  const legs = segments.map((s) => {
    if (s.sport === "transition" || !(s.durationS > 0)) return 0;
    const leg = { distanceM: s.distanceM, durationS: s.durationS, avgHr: s.avgHr };
    if (s.sport === "run") {
      const l = activityLoad({ ...leg, typeKey: "running", isRun: true }, t, restingHr).load;
      run += l;
      return l;
    }
    const l = activityLoad({ ...leg, typeKey: "open_water_swimming", isRun: false }, t, restingHr, { threshold: swim });
    estimated ||= l.method === "sTSS";
    water += l.load;
    return l.load;
  });
  const part = Math.round(run * SPORT_FACTORS.run.fitness + water * SPORT_FACTORS.swim.fitness);
  return { load: run + water, run, swim: water, fitness: part, fatigue: part, legs, estimated };
}

/** Threshold pace (sec/km, 5:00/km) a planned load assumes when the runner has none set yet. */
export const FALLBACK_THRESHOLD_PACE = 300;

/** Intensity (share of threshold) a planned session of each type is loaded at; `cross` also loads the weekly other-sports habit. */
export const PLAN_IF: Record<WorkoutType, number> = { easy: 0.72, long: 0.75, threshold: 0.9, intervals: 0.92, race: 1.0, fartlek: 0.88, cross: 0.6, strength: 0.55, rest: 0 };

/** A ride's or swim's step as a share of FTP (power) or CSS (speed); a target that needs a number nobody has set reads as easy. */
function sportStepIntensity(target: StepTarget | null, sport: TriSport, ref: SportRef | null): number {
  const easy = EFFORT_IF[sport].easy;
  switch (target?.kind) {
    case "rest": return 0;
    case "jog": return ZONE_IF[sport][0];
    case "threshold": return 1.0;
    case "sub": return 0.96;
    case "strides": return 1.1;
    case "zone": return ZONE_IF[sport][target.zone - 1] ?? easy;
    case "pct": return target.pct / 100;
    case "ftp": return (target.lo + target.hi) / 200;
    case "watts": return ref?.ftp ? (target.lo + target.hi) / 2 / ref.ftp : easy;
    case "css": return ref?.css ? ref.css / (ref.css + (target.lo + target.hi) / 2) : 1.0;
    case "pace100": return ref?.css ? ref.css / target.sec : easy;
    case "hr": {
      if (!ref?.hr) return easy;
      const i = hrIntensity(target.bpm, ref.hr, null);
      // Heart rate gives a load squared: the swim speed that is worth the same, cubed.
      return sport === "swim" ? i ** (2 / 3) : i;
    }
    default: return easy;
  }
}

/** Intensity of one step's target relative to threshold (1.0 = threshold), for planned load. `ref`: the sport's own threshold, on a ride or swim. */
export function stepIntensity(target: StepTarget | null, t: Threshold | null, sport: Discipline = "run", ref: SportRef | null = null): number {
  if (sport !== "run") return sportStepIntensity(target, sport, ref);
  switch (target?.kind) {
    case "jog": return 0.65;
    case "threshold": return 1.0;
    case "sub": return 0.96;
    case "strides": return 1.1;
    case "zone": return [0.65, 0.75, 0.85, 0.95, 1.05][target.zone - 1] ?? 0.75;
    case "pct": return target.pct / 100;
    case "pace": return (t?.paceSecPerKm ?? FALLBACK_THRESHOLD_PACE) / target.secPerKm;
    case "hr": return t?.hr ? hrIntensity(target.bpm, t.hr, null) : 0.8;
    default: return PLAN_IF.easy;
  }
}

/** Load of a structured workout, step by step: warm-up and jog at their own intensity, reps at theirs. */
export function stepsLoad(s: WorkoutSteps, t: Threshold | null, sport: Discipline = "run", ref: SportRef | null = null): number {
  if (sport !== "run") return sportStepsLoad(s, sport, ref);
  const thrPace = t?.paceSecPerKm ?? FALLBACK_THRESHOLD_PACE;
  let load = 0;
  for (const f of flattenSteps(s)) {
    const intensity = stepIntensity(f.def.target, t);
    const min = f.def.min ?? ((f.def.km ?? 0) * (thrPace / intensity)) / 60;
    load += tss(min / 60, intensity);
  }
  return Math.round(load);
}

/** A ride's or swim's steps: a timed one is time in the saddle or in the water, the rests at the wall being steps of their own. */
function sportStepsLoad(s: WorkoutSteps, sport: TriSport, ref: SportRef | null): number {
  let load = 0;
  for (const { def } of flattenSteps(s)) {
    const intensity = sportStepIntensity(def.target, sport, ref);
    if (intensity <= 0) continue; // standing still
    const km = (stepMetres(def) ?? 0) / 1000, secs = stepSecs(def);
    const hours = secs != null ? secs / 3600 : sport === "bike" ? km / BIKE_KMH_DEFAULT : (km * 10 * (ref?.css ? ref.css / intensity : SWIM_PACE_DEFAULT)) / 3600;
    load += sport === "bike" ? tss(hours, intensity) : hours * swimHourly(intensity) * 100;
  }
  return Math.round(load);
}

/** A planned workout as the load needs it; `sport` and `effort` only matter for a cross session (yoga carries none). */
export type PlannedLoadInput = Pick<Workout, "type" | "status" | "distanceKm" | "durationMin" | "steps" | "effort"> & { sport?: CrossSport | null; course?: Course | null; split?: true };
/** The bike's and the pool's thresholds a plan is judged on (server/analysis.ts `sportRefsOn`); a sport that is off or has none is missing or null. */
export type SportRefs = Partial<Record<TriSport, SportRef | null>>;

/**
 * A planned ride or swim that says what it is. Without FTP or CSS it is loaded as any other cross session, on its time. Null for a session that says nothing: that one is counted as before there were sports.
 */
function plannedSportLoad(w: PlannedLoadInput, refs: SportRefs): number | null {
  const sport = workoutDiscipline({ type: w.type, sport: w.sport ?? null }), effort = effortOf({ type: w.type, sport: w.sport ?? null, effort: w.effort });
  if (!sport || sport === "run" || !(effort || w.steps)) return null;
  const ref = refs[sport] ?? null, km = w.distanceKm ?? 0;
  if (sport === "bike") {
    const hours = w.durationMin != null ? w.durationMin / 60 : km / BIKE_KMH_DEFAULT;
    return !ref?.ftp ? Math.round(tss(hours, PLAN_IF.cross)) : w.steps ? sportStepsLoad(w.steps, sport, ref) : plannedBikeLoad(hours, effort!);
  }
  const hours = w.durationMin != null ? w.durationMin / 60 : (km * 10 * SWIM_PACE_DEFAULT) / 3600;
  return !ref?.css ? Math.round(tss(hours, PLAN_IF.cross)) : w.steps ? sportStepsLoad(w.steps, sport, ref) : plannedSwimLoad(w, effort!, ref.css);
}

/** Seconds a planned swimrun's run and swim legs are expected to take; the change overs are not guessed. */
export function courseSecs(course: Course | null | undefined, effort: Effort, thresholdPace: number | null, css: number | null): { runS: number; swimS: number } {
  let runS = 0, swimS = 0;
  for (const l of course ? courseLegs(course) : []) {
    if (l.sport === "run") runS += (l.m / 1000) * ((thresholdPace ?? FALLBACK_THRESHOLD_PACE) / PLAN_IF[effort]);
    else swimS += (l.m / 100) * (css ? css / EFFORT_IF.swim[effort] : SWIM_PACE_DEFAULT);
  }
  return { runS, swimS };
}

/**
 * A planned swimrun leg by leg: the run at its effort's share of running's threshold, the swim of CSS (without one, as any other
 * cross session on its time). Null when there are no legs to part, or swimrun isn't picked: it is then one cross session.
 */
export function plannedSwimrunLoad(w: PlannedLoadInput, t: Threshold | null, refs: SportRefs = {}): { run: number; swim: number } | null {
  const effort = swimrunEffort({ type: w.type, sport: w.sport ?? null, effort: w.effort });
  if (!effort || !w.split || !w.course) return null;
  const css = refs.swim?.css ?? null;
  const { runS, swimS } = courseSecs(w.course, effort, t?.paceSecPerKm ?? null, css);
  return {
    run: Math.round(tss(runS / 3600, PLAN_IF[effort])),
    swim: Math.round(css ? (swimS / 3600) * swimHourly(EFFORT_IF.swim[effort]) * 100 : tss(swimS / 3600, PLAN_IF.cross)),
  };
}

/** A planned swimrun counted as one: on its time, else what its legs would take. */
function wholeSwimrunLoad(w: PlannedLoadInput, t: Threshold | null): number | null {
  const effort = swimrunEffort({ type: w.type, sport: w.sport ?? null, effort: w.effort });
  if (!effort) return null;
  const { runS, swimS } = courseSecs(w.course, effort, t?.paceSecPerKm ?? null, null);
  return Math.round(tss(w.durationMin != null ? w.durationMin / 60 : (runS + swimS) / 3600, PLAN_IF.cross));
}

/** Expected load of a planned workout, for projecting fitness to race day. A workout with steps is loaded per step. */
export function plannedLoad(w: PlannedLoadInput, t: Threshold | null, refs: SportRefs = {}): number {
  if (w.type === "rest" || w.status === "dropped" || (w.type === "cross" && w.sport === "yoga")) return 0;
  const legs = plannedSwimrunLoad(w, t, refs);
  if (legs) return legs.run + legs.swim;
  const own = wholeSwimrunLoad(w, t) ?? plannedSportLoad(w, refs);
  if (own != null) return own;
  if (w.steps) return stepsLoad(w.steps, t);
  if (w.type === "strength") return Math.round(((w.durationMin ?? 60) / 60) * STRENGTH_PER_HOUR);
  const intensity = PLAN_IF[w.type];
  const thrPace = t?.paceSecPerKm ?? FALLBACK_THRESHOLD_PACE;
  const hours = w.durationMin != null ? w.durationMin / 60 : (plannedKmOf(w as Workout) * (thrPace / intensity)) / 3600;
  return Math.round(tss(hours, intensity));
}

const WORKOUT_SPORT: Partial<Record<WorkoutType, Sport>> = { cross: "other", strength: "strength" };

/** A planned workout's load split into fitness and fatigue by its sport (cross-training as "other"). */
export function plannedDayLoad(w: PlannedLoadInput, t: Threshold | null, refs: SportRefs = {}): DayLoad {
  const legs = w.type !== "rest" && w.status !== "dropped" ? plannedSwimrunLoad(w, t, refs) : null;
  if (legs) {
    const part = legs.run * SPORT_FACTORS.run.fitness + legs.swim * SPORT_FACTORS.swim.fitness;
    return { fitness: part, fatigue: part };
  }
  return split(plannedLoad(w, t, refs), WORKOUT_SPORT[w.type] ?? "run");
}

export const NO_LOAD: DayLoad = { fitness: 0, fatigue: 0 };
export const plusLoad = (a: DayLoad, b: DayLoad): DayLoad => ({ fitness: a.fitness + b.fitness, fatigue: a.fatigue + b.fatigue });
/** Adds `l` to the day's load in `m`. */
export function addLoad(m: Map<ISODate, DayLoad>, d: ISODate, l: DayLoad) {
  m.set(d, plusLoad(m.get(d) ?? NO_LOAD, l));
}
/** One day of the fitness (42 d) and fatigue (7 d) averages. */
export function stepLoad(ctl: number, atl: number, l: DayLoad): { ctl: number; atl: number } {
  return { ctl: ctl + (l.fitness - ctl) / 42, atl: atl + (l.fatigue - atl) / 7 };
}

/** `formPct`: form as a share of fitness (see `formPct`). `load` is what the day added to fatigue. */
export interface PmcPoint { date: ISODate; load: number; ctl: number; atl: number; tsb: number; formPct: number; projected?: boolean }

/** CTL (42 d) / ATL (7 d) / TSB = yesterday's CTL − ATL. Starts from 0 at the first load. */
export function pmc(loads: Map<ISODate, DayLoad>, from: ISODate, to: ISODate, future?: Map<ISODate, DayLoad>): PmcPoint[] {
  const dates = [...loads.keys()].sort();
  const start = dates[0] && dates[0] < from ? dates[0] : from;
  let ctl = 0, atl = 0;
  const out: PmcPoint[] = [];
  const end = future?.size ? [...future.keys()].sort().pop()! : to;
  for (const d of range(start, end > to ? end : to)) {
    const projected = d > to;
    const load = (projected ? future?.get(d) : loads.get(d)) ?? NO_LOAD;
    const tsb = ctl - atl, pct = formPct(tsb, ctl);
    ({ ctl, atl } = stepLoad(ctl, atl, load));
    if (d >= from) out.push({ date: d, load: Math.round(load.fatigue), ctl: r1(ctl), atl: r1(atl), tsb: r1(tsb), formPct: r1(pct), ...(projected ? { projected } : {}) });
  }
  return out;
}


/**
 * Form bands, in % of fitness (`formPct`): above `fresh` is rested, down to `building` is normal training,
 * below `heavy` is overload (docs/decisions/fartlek-form-relative.md). Judged on the share and not on
 * fitness − fatigue as such, because the absolute −10 to −30 (Joe Friel's TSB zones, from cyclists near a
 * fitness of 100) is a third of a club runner's fitness of 30: only reachable by load the safe-volume rules forbid.
 */
export const FORM = { fresh: 5, building: -10, heavy: -30, minFitness: 40 } as const;
export type FormState = "fresh" | "balanced" | "building" | "heavy";

/**
 * Form as a share of fitness: (fitness − fatigue) × 100 / fitness, the way intervals.icu shows it. Fitness
 * under `FORM.minFitness` (40) counts as 40: a pure share is too strict at low fitness (−7.6 on a fitness of
 * 23 would be −33 %, "too hard", for a normal week), so up to 40 the bands are those of a fitness of 40:
 * building −4 to −10, too hard under −12.
 */
export function formPct(tsb: number, ctl: number): number {
  return (tsb * 100) / Math.max(ctl, FORM.minFitness);
}

/**
 * Whether a form share is under a floor, judged on the whole percent the runner reads (−30,4 shows as −30 %): −30 % is not too hard,
 * −31 % is. The engine and every screen use this, so a block is never suggested and then flagged as too hard on a number that reads the same.
 */
export const underFloor = (pct: number, floor: number): boolean => Math.round(pct) < floor;

/** Form in words, from its share of fitness: positive is rested, a little negative is normal while training. */
export function formState(tsb: number, ctl: number): FormState {
  const p = formPct(tsb, ctl);
  return p > FORM.fresh ? "fresh" : p >= FORM.building ? "balanced" : p >= FORM.heavy ? "building" : "heavy";
}

/**
 * Edwards TRIMP: minutes in each heart-rate zone times the zone number (1–5). It needs only the
 * zone seconds every activity already has, no resting HR or sex factor. Zone edges are hard, so a run
 * sitting on a boundary can score quite differently from one just inside it.
 */
export function edwardsTrimp(zs: ZoneSecs | null): number | null {
  if (!zs || zs.reduce((a, b) => a + b, 0) <= 0) return null;
  return Math.round(zs.reduce((a, secs, i) => a + (secs / 60) * (i + 1), 0));
}
