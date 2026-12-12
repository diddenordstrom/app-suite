import { describe, expect, it } from "vitest";
import { NEXT, nextRung, repsByKm, shortRungOf, stepsKm, subRungOf, thresholdReps, thresholdSteps, subSteps, type Thr } from "./nextweek";
import type { StepRefs } from "./steps";
import { suggestBlock } from "./blockplan";

const refsAt = (thresholdPace: number): StepRefs => ({ thresholdPace, thresholdHr: 169, zones: null, easyPace: Math.round(thresholdPace * 1.25), repsByKm: true });
const PACES = [235, 255, 275, 300, 330];

describe("threshold reps by distance", () => {
  it("turns the minutes of a rep into a round distance at the runner's threshold pace", () => {
    const s = repsByKm(thresholdSteps(3, 8, 2), refsAt(240));
    const rep = s.items.find((x) => x.kind === "repeat");
    expect(rep && rep.kind === "repeat" && rep.work).toMatchObject({ km: 2, target: { kind: "threshold" } });
    expect(rep && rep.kind === "repeat" && rep.work.min).toBeUndefined();
    expect(rep && rep.kind === "repeat" && rep.rest?.km).toBe(0.4); // 2 min jog
    // the warm-up and cool-down stay in minutes
    expect(s.items[0]).toMatchObject({ kind: "step", step: { min: 10 } });
  });

  it("is a no-op without the setting or without a threshold pace", () => {
    const s = thresholdSteps(3, 8, 2);
    expect(repsByKm(s, { ...refsAt(240), repsByKm: false })).toEqual(s);
    expect(repsByKm(s, { ...refsAt(240), thresholdPace: null })).toEqual(s);
  });

  it("keeps the session's km within 6 % of the timed one", () => {
    for (const pace of PACES) for (const r of NEXT.ladder) {
      const timed = thresholdSteps(r.reps, r.min, r.rest), refs = refsAt(pace);
      expect(Math.abs(stepsKm(repsByKm(timed, refs), refs) / stepsKm(timed, refs) - 1)).toBeLessThan(0.06);
    }
  });

  it("is read back as the same rung: the next rung is the one after, at any pace", () => {
    for (const pace of PACES) for (const [i, r] of NEXT.ladder.entries()) {
      const refs = refsAt(pace);
      const km = repsByKm(thresholdSteps(r.reps, r.min, r.rest), refs);
      expect(thresholdReps(km, pace)?.reps).toBe(r.reps);
      expect(nextRung(km, pace), `rung ${i} (${r.reps}x${r.min}) at ${pace}`).toBe(Math.min(i + 1, NEXT.ladder.length - 1));
    }
  });

  it("keeps the undertröskel ladders readable", () => {
    for (const pace of PACES) {
      const refs = refsAt(pace);
      for (const [name, L, of] of [["sub", NEXT.subLadder, subRungOf], ["short", NEXT.shortLadder, shortRungOf]] as const) {
        for (const [i, r] of (L as readonly Thr[]).entries()) {
          const km = repsByKm(subSteps(r), refs);
          expect(of(km, pace), `${name} rung ${i} at ${pace}`).toBe(i);
        }
      }
    }
  });
});

describe("a block planned with reps by distance", () => {
  const MONDAY = "2026-11-16";
  const refs = (repsByKm: boolean): StepRefs => ({ thresholdPace: 255, thresholdHr: 169, zones: null, easyPace: 330, repsByKm });
  const plan = (repsByKm: boolean) => suggestBlock({
    startWeek: MONDAY, weeks: 4, ctl: 45, atl: 48, kmBefore: [38, 40, 42], past: [],
    tolerance: { km: 45, peakKm: 45, peakWeek: "2026-10-05", weeksAgo: 6 },
    runDays: [1, 3, 5, 0], longRunDay: 0,
    threshold: { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 255, hr: 169 }, refs: refs(repsByKm),
    crossMin: 0, lighterLast: true, goalKm: null, buildWeeksDone: 0, hardBefore: false,
    longestKm: 18, rung: 0, tempoPace: 275,
  });
  const thr = (b: ReturnType<typeof plan>) => b.weeks.flatMap((w) => w.items).filter((it) => it.type === "threshold" && it.steps);

  it("climbs the same ladder as the minute plan, in distance", () => {
    const min = thr(plan(false)), km = thr(plan(true));
    expect(min.length).toBeGreaterThan(1);
    expect(km).toHaveLength(min.length);
    const reps = (b: typeof km) => b.map((it) => { const r = thresholdReps(it.steps, 255); return `${r?.reps}x${Math.round(r?.min ?? 0)}`; });
    expect(reps(km)).toEqual(reps(min));
    // and really is distance: no minutes in the reps
    for (const it of km) { const rep = it.steps!.items.find((x) => x.kind === "repeat"); expect(rep && rep.kind === "repeat" && rep.work.km).toBeGreaterThan(0); expect(rep && rep.kind === "repeat" && rep.work.min).toBeUndefined(); }
  });
});
