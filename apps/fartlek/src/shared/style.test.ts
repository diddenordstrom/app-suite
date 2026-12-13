import { describe, expect, it } from "vitest";
import { GUARDS_NORMAL, guardsFor, intensityOf, mayPrecedeLong, PROFILE_NORMAL, type Guards } from "./governor";
import { subSteps, thresholdSteps } from "./nextweek";
import { activeStyle, STYLE_FARTLEK, styleById, STYLES, withStyle, type Style } from "./style";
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
      weekGrowth: COACH.weekGrowth, spike: NEXT.spike, spikeDays: NEXT.spikeDays, longCeiling: NEXT.longCeiling,
      quality: [NEXT.qualityMax, NEXT.qualityMaxTwo, NEXT.qualityMaxThree], formFloor: COACH.floor, reentryGrowth: NEXT.reentryGrowth,
    } satisfies Guards);
  });
  it("never loosens a guard: every profile is at least as strict as normal", () => {
    // Bigger is looser for growth, spike, ceilings and quality; deeper (more negative) is looser for the form floor.
    const strict = (g: Guards) => g.weekGrowth <= GUARDS_NORMAL.weekGrowth && g.spike <= GUARDS_NORMAL.spike
      && g.spikeDays >= GUARDS_NORMAL.spikeDays && g.reentryGrowth <= GUARDS_NORMAL.reentryGrowth && g.formFloor >= GUARDS_NORMAL.formFloor
      && g.longCeiling.km <= GUARDS_NORMAL.longCeiling.km && g.longCeiling.min <= GUARDS_NORMAL.longCeiling.min
      && g.longCeiling.marathonMin <= GUARDS_NORMAL.longCeiling.marathonMin && g.quality.every((q, i) => q <= GUARDS_NORMAL.quality[i]);
    for (const level of ["normal"] as const) expect(strict(guardsFor({ level })), level).toBe(true);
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
      expect(s.rhythm.buildWeeks).toBeGreaterThan(0);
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
      sessions: [{ id: "a", intensity: "controlled", ladder: [{ reps: 6, min: 5, rest: 1 }, { reps: 5, min: 6, rest: 1 }], weight: 0.9 },
        { id: "b", intensity: "controlled", ladder: [{ reps: 10, min: 2, rest: 1 }], weight: 0.9 }],
      steps: [{ minDays: 0, sessions: ["a"] }, { minDays: 4, sessions: ["a", "b"], climb: ["a", "b"], stepDown: ["a"] }],
      lighter: { reps: 4, min: 4, rest: 1 },
    },
  };
  const seed = { rung: 0, subRung: 0, shortRung: 0, refs } as unknown as BlockSeed;
  const week = (role: WeekRole, runDays: number, km = 60) => qualityWeek({ seed, v: { km, cap: km, reentry: false, lighter: role !== "build", role } as Volume,
    fullKm: km, runDays, longKm: 18, maxKm: null, phase: null, gate: { gated: false, short: false }, style: own }, progressOf(seed));
  it("plans the style's own sessions from its own run days", () => {
    expect(week("build", 4)).toMatchObject({ thr: [{ reps: 6, min: 5 }], sub: { reps: 10, min: 2 }, short: null });
    expect(week("build", 3)).toMatchObject({ thr: [{ reps: 6, min: 5 }], sub: null });
    expect(week("lighter", 4)).toMatchObject({ thr: [{ reps: 4, min: 4 }], sub: null });
  });
  it("climbs the style's ladder week by week", () => {
    const p = progressOf(seed);
    const at = () => qualityWeek({ seed, v: { km: 60, cap: 60, reentry: false, lighter: false, role: "build" } as Volume, fullKm: 60, runDays: 3, longKm: 18,
      maxKm: null, phase: null, gate: { gated: false, short: false }, style: own }, p).thr[0];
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
