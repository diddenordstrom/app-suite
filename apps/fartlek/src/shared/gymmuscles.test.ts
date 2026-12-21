import { describe, expect, it } from "vitest";
import { EXERCISES, GYM_TEMPLATES, ownToExercise, PATTERNS, type TemplateId } from "./gym";
import { MUSCLE_TAGS, muscleLevel, muscleWeeks, sessionMuscles, weekLevel, type Muscle } from "./gymmuscles";
import { templateEntries, type GymEntry, type GymSet } from "./gymplan";

const work: GymSet = { kind: "work", kg: 40, reps: 10, seconds: null };
const entry = (exercise: string, sets = 3, slot: GymEntry["slot"] = null): GymEntry => ({ exercise, slot, sets: Array.from({ length: sets }, () => work) });
const template = (id: TemplateId) => sessionMuscles(templateEntries(id).map((e) => entry(e.exercise, e.scheme.sets, e.slot))).load;
const sets = (load: ReturnType<typeof template>) => Object.fromEntries(Object.entries(load).map(([m, l]) => [m, l.weighted]));

describe("muscle tags", () => {
  it("every exercise in the catalogue has a main muscle, and no tag is left over", () => {
    expect(Object.keys(MUSCLE_TAGS).sort()).toEqual(EXERCISES.map((e) => e.id).sort());
    for (const [id, t] of Object.entries(MUSCLE_TAGS)) {
      expect(t.main.length, id).toBeGreaterThan(0);
      expect(t.help.filter((m) => t.main.includes(m)), id).toEqual([]);
    }
  });

  it("only what the source lacks is tagged by hand", () => {
    expect(Object.keys(MUSCLE_TAGS).filter((id) => !MUSCLE_TAGS[id].source).sort())
      .toEqual(["copenhagen_plank", "side_plank_leg_lift", "spanish_squat", "step_down", "tibialis_raise", "wall_sit"]);
  });
});

describe("one-leg variants", () => {
  it("train the same main muscles as with two legs", () => {
    for (const e of EXERCISES) if (e.oneLegOf) expect(MUSCLE_TAGS[e.id].main, e.id).toEqual(MUSCLE_TAGS[e.oneLegOf].main);
  });
});

describe("a session's muscles", () => {
  it("counts a set in full for a main muscle and half for a helper, and says where it came from", () => {
    const { load } = sessionMuscles([entry("stiff_leg_deadlift"), entry("seated_leg_curl")]);
    expect(sets(load)).toEqual({ hams: 6, glutes: 1.5, lowback: 1.5 });
    expect(load.hams!.from.map((p) => [p.exercise, p.sets, p.main])).toEqual([["stiff_leg_deadlift", 3, true], ["seated_leg_curl", 3, true]]);
    expect(load.glutes!.from).toEqual([{ exercise: "stiff_leg_deadlift", sets: 3, main: false, gentle: false, weighted: 1.5 }]);
  });

  it("leaves out warm-ups, cool-downs and exercises without work sets", () => {
    expect(sessionMuscles([{ ...entry("squat"), sets: [{ ...work, kind: "warmup" }] }, entry("bench_press", 0)])).toEqual({ load: {}, unknown: [] });
  });

  it("adds up an exercise logged twice as one line", () => {
    expect(sessionMuscles([entry("db_curl", 2), entry("db_curl", 1)]).load.biceps).toEqual({ weighted: 3, from: [{ exercise: "db_curl", sets: 3, main: true, gentle: false, weighted: 3 }] });
  });

  it("counts holds and slow knee control half", () => {
    expect(sets(sessionMuscles([entry("wall_sit"), entry("step_down")]).load)).toEqual({ quads: 3, glutes: 0.75, abd: 0.75 });
  });

  it("an own exercise follows its description, else its slot, else is unknown", () => {
    const hold = ownToExercise({ name: "Vadhåll", load: "time", pattern: "calf", step: 0 });
    expect(sets(sessionMuscles([entry("x:Vadhåll")], (id) => (id === hold.id ? hold : null)).load)).toEqual({ calves: 1.5 });
    expect(sets(sessionMuscles([entry("x:Ny", 2, "biceps")]).load)).toEqual({ biceps: 2, fore: 1 });
    expect(sessionMuscles([entry("x:Ny")])).toEqual({ load: {}, unknown: ["x:Ny"] });
  });

  it("knows every pattern an own exercise can have", () => {
    for (const pattern of PATTERNS) {
      const o = ownToExercise({ name: "x", load: "kg", pattern, step: 1 });
      expect(sessionMuscles([entry(o.id)], () => o).unknown, pattern).toEqual([]);
    }
  });

  it("the templates train what they are for", () => {
    const top = (id: TemplateId) => Object.entries(template(id)).filter(([, l]) => muscleLevel(l.weighted) === 3).map(([m]) => m as Muscle);
    expect(top("A")).toEqual(["hams"]);
    expect(top("C")).toEqual([]);
    const b = sets(template("B"));
    expect(b.chest).toBe(3);
    expect(Object.keys(b)).not.toContain("quads");
    for (const id of Object.keys(GYM_TEMPLATES) as TemplateId[]) expect(sessionMuscles(templateEntries(id).map((e) => entry(e.exercise, 3))).unknown).toEqual([]);
  });

  it("levels start at any work, 2 and 6 weighted sets", () => {
    expect([0, 0.5, 2, 5.5, 6].map(muscleLevel)).toEqual([0, 1, 2, 2, 3]);
  });
});

describe("sets per muscle and week", () => {
  const bench = (n: number): GymEntry => ({ exercise: "bench_press", slot: null, sets: Array.from({ length: n }, () => ({ kind: "work", kg: 60, reps: 8, seconds: null })) });
  it("averages whole weeks from the first session, a week off included and the one going on left out", () => {
    const w = muscleWeeks([[], [bench(6)], [], [bench(3), bench(3)], [bench(1)]]);
    expect(w.averaged).toBe(3);
    expect(w.load.chest).toMatchObject({ weighted: 4, from: [{ exercise: "bench_press", sets: 12, main: true }] });
    expect(w.load.triceps?.weighted).toBe(2);
    expect(w.weeks.map((x) => x.chest ?? 0)).toEqual([0, 6, 0, 6, 1]);
  });
  it("uses this week when it is all there is, and names what it can't count", () => {
    const w = muscleWeeks([[], [bench(3), { ...bench(2), exercise: "x:Sled" }]]);
    expect(w).toMatchObject({ averaged: 1, unknown: ["x:Sled"], load: { chest: { weighted: 3 } } });
    expect(muscleWeeks([[], []]).load).toEqual({});
  });
  it("has limits of its own", () => {
    expect([0, 0.5, 4, 9.5, 10].map(weekLevel)).toEqual([0, 1, 2, 2, 3]);
  });
});
