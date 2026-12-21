import { EXERCISES, type Exercise, type Pattern } from "./gym";
import { workSets, type GymEntry } from "./gymplan";

/*
 * Which muscles an exercise trains, and what a session adds up to (docs/decisions/fartlek-muscle-map.md).
 * Pure, so the server, the MCP tool and the maps (2D and 3D) count the same way.
 *
 * The tags come from free-exercise-db (https://github.com/yuhonas/free-exercise-db, public domain under
 * the Unlicense), kept in its own words so they can be checked against the source. What it lacks is ours:
 * the exercises in `own(...)`, which part of the shoulder, and the obliques.
 */

/** The muscles the maps can show. */
export const MUSCLES = [
  "quads", "hams", "glutes", "abd", "add", "calves", "tib", "abs", "obl", "lowback",
  "chest", "fdelt", "sdelt", "rdelt", "biceps", "triceps", "fore", "upback", "lats",
] as const;
export type Muscle = (typeof MUSCLES)[number];

type DbMuscle =
  | "quadriceps" | "hamstrings" | "glutes" | "abductors" | "adductors" | "calves" | "abdominals" | "lower back"
  | "chest" | "shoulders" | "biceps" | "triceps" | "forearms" | "middle back" | "traps" | "lats";
/** The source has one shoulder; an exercise that uses it says which part. */
type Refine = Partial<Record<"shoulders" | "abdominals", Muscle[]>>;

const FROM_DB: Record<Exclude<DbMuscle, "shoulders">, Muscle[]> = {
  quadriceps: ["quads"], hamstrings: ["hams"], glutes: ["glutes"], abductors: ["abd"], adductors: ["add"], calves: ["calves"],
  abdominals: ["abs"], "lower back": ["lowback"], chest: ["chest"], biceps: ["biceps"], triceps: ["triceps"], forearms: ["fore"],
  "middle back": ["upback"], traps: ["upback"], lats: ["lats"],
};

/** `main` does the work, `help` assists. `source` is the entry in free-exercise-db, null when the tag is ours. */
export interface MuscleTag { main: Muscle[]; help: Muscle[]; source: string | null }

const tag = (main: Muscle[], help: Muscle[], source: string | null): MuscleTag => {
  const m = [...new Set(main)];
  return { main: m, help: [...new Set(help)].filter((x) => !m.includes(x)), source };
};
const own = (main: Muscle[], help: Muscle[]) => tag(main, help, null);
function db(source: string, primary: DbMuscle[], secondary: DbMuscle[], refine: Refine = {}): MuscleTag {
  const map = (d: DbMuscle): Muscle[] => {
    if (d !== "shoulders") return (d === "abdominals" && refine.abdominals) || FROM_DB[d];
    if (!refine.shoulders) throw new Error(`${source}: say which part of the shoulder`);
    return refine.shoulders;
  };
  return tag(primary.flatMap(map), secondary.flatMap(map), source);
}

export const MUSCLE_TAGS: Record<string, MuscleTag> = {
  bulgarian_split_squat: db("Split_Squat_with_Dumbbells", ["quadriceps"], ["glutes", "hamstrings"]),
  step_up: db("Dumbbell_Step_Ups", ["quadriceps"], ["calves", "glutes", "hamstrings"]),
  single_leg_press: db("Leg_Press", ["quadriceps"], ["calves", "glutes", "hamstrings"]),
  reverse_lunge: db("Dumbbell_Rear_Lunge", ["quadriceps"], ["calves", "glutes", "hamstrings"]),
  leg_press: db("Leg_Press", ["quadriceps"], ["calves", "glutes", "hamstrings"]),
  hack_squat: db("Hack_Squat", ["quadriceps"], ["calves", "glutes", "hamstrings"]),
  squat_machine: db("Smith_Machine_Squat", ["quadriceps"], ["calves", "glutes", "hamstrings", "lower back"]),
  squat: db("Barbell_Squat", ["quadriceps"], ["calves", "glutes", "hamstrings", "lower back"]),
  goblet_squat: db("Goblet_Squat", ["quadriceps"], ["calves", "glutes", "hamstrings", "shoulders"], { shoulders: ["fdelt"] }),
  stiff_leg_deadlift: db("Stiff-Legged_Barbell_Deadlift", ["hamstrings"], ["glutes", "lower back"]),
  rdl_dumbbell: db("Stiff-Legged_Dumbbell_Deadlift", ["hamstrings"], ["glutes", "lower back"]),
  rdl: db("Romanian_Deadlift", ["hamstrings"], ["calves", "glutes", "lower back"]),
  single_leg_rdl: db("Kettlebell_One-Legged_Deadlift", ["hamstrings"], ["glutes", "lower back"]),
  hip_thrust: db("Barbell_Hip_Thrust", ["glutes"], ["calves", "hamstrings"]),
  cable_pull_through: db("Pull_Through", ["glutes"], ["hamstrings", "lower back"]),
  seated_leg_curl: db("Seated_Leg_Curl", ["hamstrings"], []),
  lying_leg_curl: db("Lying_Leg_Curls", ["hamstrings"], []),
  single_seated_leg_curl: db("Seated_Leg_Curl", ["hamstrings"], []),
  single_lying_leg_curl: db("Lying_Leg_Curls", ["hamstrings"], []),
  nordic_curl: db("Natural_Glute_Ham_Raise", ["hamstrings"], ["calves", "glutes", "lower back"]),
  leg_extension: db("Leg_Extensions", ["quadriceps"], []),
  single_leg_extension: db("Single-Leg_Leg_Extension", ["quadriceps"], []),
  spanish_squat: own(["quads"], []),
  wall_sit: own(["quads"], []),
  seated_calf_raise: db("Seated_Calf_Raise", ["calves"], []),
  single_leg_calf_raise: db("Dumbbell_Seated_One-Leg_Calf_Raise", ["calves"], []),
  standing_calf_raise: db("Standing_Calf_Raises", ["calves"], []),
  hip_abduction: db("Thigh_Abductor", ["abductors"], ["glutes"]),
  side_plank_leg_lift: own(["abd"], ["obl"]),
  monster_walk: db("Monster_Walk", ["abductors"], []),
  copenhagen_plank: own(["add"], ["obl"]),
  hip_adduction: db("Thigh_Adductor", ["adductors"], ["glutes", "hamstrings"]),
  pallof_press: db("Pallof_Press", ["abdominals"], ["chest", "shoulders", "triceps"], { shoulders: ["fdelt"], abdominals: ["obl", "abs"] }),
  dead_bug: db("Dead_Bug", ["abdominals"], []),
  plank: db("Plank", ["abdominals"], []),
  tibialis_raise: own(["tib"], []),
  step_down: own(["quads"], ["glutes", "abd"]),
  glute_bridge_single: db("Single_Leg_Glute_Bridge", ["glutes"], ["hamstrings"]),
  bench_press: db("Barbell_Bench_Press_-_Medium_Grip", ["chest"], ["shoulders", "triceps"], { shoulders: ["fdelt"] }),
  incline_bench_smith: db("Smith_Machine_Incline_Bench_Press", ["chest"], ["shoulders", "triceps"], { shoulders: ["fdelt"] }),
  incline_db_press: db("Incline_Dumbbell_Press", ["chest"], ["shoulders", "triceps"], { shoulders: ["fdelt"] }),
  db_bench_press: db("Dumbbell_Bench_Press", ["chest"], ["shoulders", "triceps"], { shoulders: ["fdelt"] }),
  push_up: db("Pushups", ["chest"], ["shoulders", "triceps"], { shoulders: ["fdelt"] }),
  chest_fly_machine: db("Butterfly", ["chest"], []),
  chest_fly_db: db("Dumbbell_Flyes", ["chest"], []),
  pull_up: db("Pullups", ["lats"], ["biceps", "middle back"]),
  lat_pulldown: db("Wide-Grip_Lat_Pulldown", ["lats"], ["biceps", "middle back", "shoulders"], { shoulders: ["rdelt"] }),
  seated_row: db("Seated_Cable_Rows", ["middle back"], ["biceps", "lats", "shoulders"], { shoulders: ["rdelt"] }),
  one_arm_db_row: db("One-Arm_Dumbbell_Row", ["middle back"], ["biceps", "lats", "shoulders"], { shoulders: ["rdelt"] }),
  shoulder_press: db("Dumbbell_Shoulder_Press", ["shoulders"], ["triceps"], { shoulders: ["fdelt", "sdelt"] }),
  seated_db_press: db("Seated_Dumbbell_Press", ["shoulders"], ["triceps"], { shoulders: ["fdelt", "sdelt"] }),
  overhead_press: db("Standing_Military_Press", ["shoulders"], ["triceps"], { shoulders: ["fdelt", "sdelt"] }),
  lateral_raise: db("Side_Lateral_Raise", ["shoulders"], [], { shoulders: ["sdelt"] }),
  cable_lateral_raise: db("Cable_Seated_Lateral_Raise", ["shoulders"], ["middle back", "traps"], { shoulders: ["sdelt"] }),
  upright_row_cable: db("Upright_Cable_Row", ["traps"], ["shoulders"], { shoulders: ["sdelt"] }),
  face_pull: db("Face_Pull", ["shoulders"], ["middle back"], { shoulders: ["rdelt"] }),
  reverse_fly: db("Reverse_Flyes", ["shoulders"], [], { shoulders: ["rdelt"] }),
  db_curl: db("Dumbbell_Bicep_Curl", ["biceps"], ["forearms"]),
  cable_curl: db("Standing_Biceps_Cable_Curl", ["biceps"], []),
  hammer_curl: db("Hammer_Curls", ["biceps"], []),
  triceps_pushdown: db("Triceps_Pushdown", ["triceps"], []),
  triceps_extension_db: db("Standing_Dumbbell_Triceps_Extension", ["triceps"], []),
};

/** An own exercise the runner described by pattern gets the tags of a typical exercise with that pattern. */
const TYPICAL: Record<Pattern, string> = {
  knee_single: "bulgarian_split_squat", knee_double: "squat", hinge: "stiff_leg_deadlift", hamstring: "seated_leg_curl",
  quad: "leg_extension", calf: "standing_calf_raise", hip_abd: "hip_abduction", hip_add: "hip_adduction", core: "plank",
  shin: "tibialis_raise", knee_control: "step_down", push: "bench_press", chest: "chest_fly_machine", pull_v: "lat_pulldown",
  pull_h: "seated_row", shoulder: "shoulder_press", lateral: "lateral_raise", rear_delt: "face_pull", biceps: "db_curl", triceps: "triceps_pushdown",
};

const CATALOGUE = new Map(EXERCISES.map((e) => [e.id, e]));

/** A set counts in full for a main muscle and half for one that helps (the "fractional" way of counting sets). */
export const HELP_SHARE = 0.5;
/** A hold or slow knee control counts half again: worth showing, but not heavy work. */
export const GENTLE_SHARE = 0.5;

export interface MusclePart { exercise: string; sets: number; main: boolean; gentle: boolean; weighted: number }
export interface MuscleLoad { weighted: number; from: MusclePart[] }
export interface SessionMuscles {
  load: Partial<Record<Muscle, MuscleLoad>>;
  /** Exercises with work sets that nobody has described: shown as unknown, never guessed. */
  unknown: string[];
}

/**
 * Weighted work sets per muscle, and the exercises behind them (the heaviest share first). `ownOf` gives an own
 * exercise as the runner described it, or null; one that is not described falls back on the slot it was logged in.
 */
export function sessionMuscles(entries: GymEntry[], ownOf: (id: string) => Exercise | null = () => null): SessionMuscles {
  const load: SessionMuscles["load"] = {};
  const unknown = new Set<string>();
  for (const e of entries) {
    const sets = workSets(e.sets).length;
    if (!sets) continue;
    const ex = CATALOGUE.get(e.exercise) ?? ownOf(e.exercise);
    const pattern = ex?.pattern ?? e.slot;
    const t = MUSCLE_TAGS[e.exercise] ?? (pattern ? MUSCLE_TAGS[TYPICAL[pattern]] : null);
    if (!t) { unknown.add(e.exercise); continue; }
    const gentle = ex?.load === "time" || pattern === "knee_control";
    for (const main of [true, false]) for (const m of main ? t.main : t.help) {
      const weighted = sets * (main ? 1 : HELP_SHARE) * (gentle ? GENTLE_SHARE : 1);
      const l = (load[m] ??= { weighted: 0, from: [] });
      l.weighted += weighted;
      const same = l.from.find((p) => p.exercise === e.exercise);
      if (same) { same.sets += sets; same.weighted += weighted; } else l.from.push({ exercise: e.exercise, sets, main, gentle, weighted });
    }
  }
  for (const l of Object.values(load)) l.from.sort((a, b) => b.weighted - a.weighted);
  return { load, unknown: [...unknown] };
}

/** 0 rest, 1 helped, 2 some, 3 a lot, for one session. A fixed scale, so two sessions can be compared. */
export type MuscleLevel = 0 | 1 | 2 | 3;
export const LEVEL_FROM = { some: 2, much: 6 } as const;
export const muscleLevel = (weighted: number): MuscleLevel =>
  weighted >= LEVEL_FROM.much ? 3 : weighted >= LEVEL_FROM.some ? 2 : weighted > 0 ? 1 : 0;

/**
 * The same for a week. "Some" starts at the lowest weekly dose found to build muscle (about 4 sets counted this
 * way), "a lot" where the usual advice of at least 10 starts; sources in docs/decisions/fartlek-muscle-map.md.
 */
export const WEEK_LEVEL_FROM = { some: 4, much: 10 } as const;
export const weekLevel = (weighted: number): MuscleLevel =>
  weighted >= WEEK_LEVEL_FROM.much ? 3 : weighted >= WEEK_LEVEL_FROM.some ? 2 : weighted > 0 ? 1 : 0;

export interface MuscleWeeks {
  /** Weighted sets per muscle, week by week (the same weeks as the statistics). */
  weeks: Partial<Record<Muscle, number>>[];
  /** Weeks the average is over: whole weeks from the first with a session; only this week when there is no other. */
  averaged: number;
  /** The average week per muscle, and the exercises behind it over those weeks (`sets` is their total). */
  load: SessionMuscles["load"];
  unknown: string[];
}

/** Sets per muscle and week. `weeks` holds each week's entries, oldest first; the last one is still going on. */
export function muscleWeeks(weeks: GymEntry[][], ownOf?: (id: string) => Exercise | null): MuscleWeeks {
  const perWeek = weeks.map((entries) => sessionMuscles(entries, ownOf).load);
  const first = weeks.findIndex((w) => w.length > 0);
  // The week that is going on would pull the average down, so it only counts when it is all there is.
  const whole = first < 0 ? [] : weeks.slice(first, -1);
  const counted = whole.length ? whole : weeks.slice(-1);
  const { load } = sessionMuscles(counted.flat(), ownOf);
  for (const l of Object.values(load)) l.weighted /= counted.length;
  return {
    weeks: perWeek.map((w) => Object.fromEntries(Object.entries(w).map(([m, l]) => [m, l.weighted]))),
    averaged: counted.length, load, unknown: sessionMuscles(weeks.flat(), ownOf).unknown,
  };
}
