import { describe, expect, it } from "vitest";
import { GUARDS_NORMAL, guardsFor, PROFILE_NORMAL, type Guards } from "./governor";
import { STYLES } from "./style";
import { parseTuning } from "./tuning";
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

describe("training styles", () => {
  for (const s of Object.values(STYLES)) {
    it(`${s.id}: is whole data the distributor can read`, () => {
      const ids = s.quality.sessions.map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const step of s.quality.steps) for (const id of step.sessions) expect(ids, `${s.id} step ${step.minDays}`).toContain(id);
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
