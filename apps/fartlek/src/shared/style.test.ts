import { describe, expect, it } from "vitest";
import { activeGuards, guardsFor, intensityOf, mayPrecedeLong, normalGuards, PROFILE_LEVELS, PROFILE_NORMAL, withProfile, type Guards } from "./governor";
import { LOAD_WEIGHT, qualityShareFor } from "./guards";
import { subSteps, thresholdSteps } from "./nextweek";
import { activeStyle, rhythmsFor, STYLE_FARTLEK, styleById, STYLES, withStyle, type Style } from "./style";
import { STYLE_IDS } from "./types";
import { parseTuning, resolveTuning, TUNE, tune, withTuning } from "./tuning";
import { progressOf, qualityWeek } from "./distribute";
import type { BlockSeed, WeekRole } from "./blockplan";
import type { Volume } from "./governor";
import { COACH } from "./coach";
import { NEXT } from "./nextweek";

// The governor and training styles (docs/decisions/fartlek-training-styles.md), step 1: the shapes hold today's values.
describe("governor", () => {
  it("gives today's guards for the normal profile", () => {
    expect(guardsFor(PROFILE_NORMAL)).toEqual({
      weekGrowth: COACH.weekGrowth, marathonGrowth: COACH.marathonGrowth, spike: NEXT.spike, spikeDays: NEXT.spikeDays, longCeiling: NEXT.longCeiling,
      quality: [NEXT.qualityMax, NEXT.qualityMaxTwo, NEXT.qualityMaxThree], floorShift: 0, reentryGrowth: NEXT.reentryGrowth, lowStepKm: NEXT.lowStepKm,
    } satisfies Guards);
  });
  it("never loosens a guard: every profile is at least as strict as normal, and each level stricter than the one before", () => {
    // Bigger is looser for growth, spike, ceilings and quality; a floor shift lifts the floor (shallower is stricter).
    const atMost = (g: Guards, n: Guards) => g.weekGrowth <= n.weekGrowth && g.marathonGrowth <= n.marathonGrowth && g.spike <= n.spike
      && g.spikeDays >= n.spikeDays && g.reentryGrowth <= n.reentryGrowth && g.floorShift >= n.floorShift && g.lowStepKm <= n.lowStepKm
      && g.longCeiling.km <= n.longCeiling.km && g.longCeiling.min <= n.longCeiling.min
      && g.longCeiling.marathonMin <= n.longCeiling.marathonMin && g.quality.every((q, i) => q <= n.quality[i]);
    const levels = PROFILE_LEVELS.map((level) => guardsFor({ level }));
    for (let i = 1; i < levels.length; i++) expect(atMost(levels[i], levels[i - 1]), PROFILE_LEVELS[i]).toBe(true);
  });
  it("tightens as agreed: careful +8 % a week and 8 % over the longest run, very careful +6 % and 5 %", () => {
    expect(guardsFor({ level: "careful" }).spike).toBeCloseTo(0.08);
    expect(guardsFor({ level: "careful" }).floorShift).toBe(5);
    expect(guardsFor({ level: "careful" }).weekGrowth).toBeCloseTo(1.08);
    expect(guardsFor({ level: "veryCareful" }).weekGrowth).toBeCloseTo(1.06);
    expect(guardsFor({ level: "veryCareful" }).spike).toBeCloseTo(0.05);
  });
  it("puts a profile's guards in force only while a plan is made", () => {
    withProfile({ level: "careful" }, () => expect(activeGuards().spike).toBeCloseTo(0.08));
    expect(activeGuards()).toEqual(normalGuards());
  });
});

describe("the governor's spacing rule", () => {
  it("reads a session's intensity class from its type and steps", () => {
    expect(intensityOf({ type: "long", steps: null })).toBe("easy");
    expect(intensityOf({ type: "threshold", steps: thresholdSteps(3, 8) })).toBe("hard");
    expect(intensityOf({ type: "threshold", steps: subSteps({ reps: 6, min: 5, rest: 1 }) })).toBe("controlled");
  });
  it("lets only a controlled session be the day before an all-easy long run, from three quality sessions", () => {
    expect(mayPrecedeLong("controlled", "easy", 3)).toBe(true);
    expect(mayPrecedeLong("controlled", "easy", 2)).toBe(false);
    expect(mayPrecedeLong("hard", "easy", 3)).toBe(false);
    expect(mayPrecedeLong("controlled", "steady", 3)).toBe(false);
  });
});

describe("training styles", () => {
  for (const s of Object.values(STYLES)) {
    it(`${s.id}: is whole data the distributor can read`, () => {
      const ids = s.quality.sessions.map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const step of s.quality.steps) {
        for (const id of [...step.sessions, ...(step.climb ?? []), ...(step.stepDown ?? [])]) expect(ids, `${s.id} step ${step.minDays}`).toContain(id);
        // The climb order holds every session of the step once.
        if (step.climb) expect([...step.climb].sort()).toEqual([...step.sessions].sort());
      }
      expect(s.quality.steps[0].sessions, "the first step is the one-session week").toHaveLength(1);
      const days = s.quality.steps.map((x) => x.minDays);
      expect(days).toEqual([...days].sort((a, b) => a - b));
      for (const q of s.quality.sessions) expect(q.ladder.length, q.id).toBeGreaterThan(0);
      expect(s.rhythm.buildWeeks).toBeGreaterThanOrEqual(0);
      expect(s.rhythm.options.length).toBeGreaterThan(0);
      // The knobs are tuning values inside their ranges: parseTuning refuses any outside.
      expect(parseTuning(s.knobs)).not.toBeNull();
      // Plain data: survives a round trip through JSON, so a runner's own style can be stored.
      expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    });
  }
});

describe("the distributor reads a style, not code", () => {
  const refs = { thresholdPace: 285, thresholdHr: 170, zones: null, easyPace: 340 };
  // A made-up style: two controlled sessions from four run days, its own ladders, both climbing together.
  const own: Style = {
    ...STYLE_FARTLEK, id: "own",
    quality: {
      sessions: [{ id: "a", intensity: "controlled", ladder: [{ reps: 6, min: 5, rest: 1 }, { reps: 5, min: 6, rest: 1 }] },
        { id: "b", intensity: "controlled", ladder: [{ reps: 10, min: 2, rest: 1 }] }],
      steps: [{ minDays: 0, sessions: ["a"] }, { minDays: 4, sessions: ["a", "b"], climb: ["a", "b"], stepDown: ["a"] }],
      lighter: { reps: 4, min: 4, rest: 1 }, small: null,
    },
  };
  const seed = { rung: 0, subRung: 0, shortRung: 0, refs } as unknown as BlockSeed;
  const week = (role: WeekRole, runDays: number, km = 60) => qualityWeek({ seed, v: { km, cap: km, reentry: false, lighter: role !== "build", role } as Volume,
    fullKm: km, runDays, longKm: 18, maxKm: null, phase: null, gate: { gated: false, short: false }, style: own }, progressOf(seed));
  it("plans the style's own sessions from its own run days", () => {
    // Controlled sessions are planned as undertröskel, in the style's order.
    expect(week("build", 4)).toMatchObject({ thr: [], sub: { reps: 6, min: 5 }, short: { reps: 10, min: 2 } });
    expect(week("build", 3)).toMatchObject({ thr: [], sub: { reps: 6, min: 5 }, short: null });
    expect(week("lighter", 4)).toMatchObject({ thr: [{ reps: 4, min: 4 }], sub: null });
  });
  it("climbs the style's ladder week by week", () => {
    const p = progressOf(seed);
    const at = () => qualityWeek({ seed, v: { km: 60, cap: 60, reentry: false, lighter: false, role: "build" } as Volume, fullKm: 60, runDays: 3, longKm: 18,
      maxKm: null, phase: null, gate: { gated: false, short: false }, style: own }, p).sub!;
    expect([at(), at(), at()].map((x) => `${x.reps}x${x.min}`)).toEqual(["6x5", "5x6", "5x6"]);
  });
});

describe("a runner's style in force", () => {
  it("knows every style by id, and reads an unknown id as Fartlek's", () => {
    expect([...STYLE_IDS].sort()).toEqual(Object.keys(STYLES).sort());
    expect(styleById("nope")).toBe(STYLE_FARTLEK);
  });
  it("puts a style in force while a plan is made, and its knobs under the runner's overrides", () => {
    const own: Style = { ...STYLE_FARTLEK, id: "own", knobs: resolveTuning({ easy: { ofLong: 0.6 } }) };
    withStyle(own, () => withTuning({ ramp: { to: 1.05 } }, () => {
      expect(activeStyle().id).toBe("own");
      expect(tune().easy.ofLong).toBe(0.6);
      expect(tune().ramp.to).toBe(1.05);
    }, own.knobs));
    expect(activeStyle()).toBe(STYLE_FARTLEK);
    expect(tune()).toEqual(TUNE);
  });
});

describe("rhythms offered", () => {
  it("offers 4:1 only to a normal profile at a steady, high volume", () => {
    const steady = [48, 50, 52, 50, 49, 51];
    expect(rhythmsFor(STYLE_FARTLEK, true, steady)).toEqual([1, 2, 3, 4]);
    expect(rhythmsFor(STYLE_FARTLEK, false, steady)).toEqual([1, 2, 3]);
    // Too low, too uneven, or too little history.
    expect(rhythmsFor(STYLE_FARTLEK, true, [30, 31, 30, 29, 30, 31])).toEqual([1, 2, 3]);
    expect(rhythmsFor(STYLE_FARTLEK, true, [40, 60, 45, 55, 50, 50])).toEqual([1, 2, 3]);
    expect(rhythmsFor(STYLE_FARTLEK, true, [50, 50, 50])).toEqual([1, 2, 3]);
  });
});

describe("the governor's quality budget (step 9)", () => {
  it("gives the first session 15 %, each further controlled one a step more, a further hard one nothing", () => {
    expect(qualityShareFor(["hard"])).toBe(0.15);
    expect(qualityShareFor(["hard", "controlled"])).toBe(0.2);
    expect(qualityShareFor(["hard", "controlled", "controlled"])).toBe(0.25);
    // A Norwegian-style week of three controlled sessions, and two hard ones sharing the first budget.
    expect(qualityShareFor(["controlled", "controlled", "controlled"])).toBe(0.25);
    expect(qualityShareFor(["hard", "hard"])).toBe(0.15);
  });
  it("weighs a controlled minute by its load, and tightens with the profile", () => {
    expect(LOAD_WEIGHT.controlled).toBeCloseTo(0.9216);
    withProfile({ level: "veryCareful" }, () => expect(qualityShareFor(["hard"])).toBeCloseTo(0.105));
  });
});
