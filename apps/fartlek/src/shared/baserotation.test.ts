import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { suggestBlock, type BlockSeed, type WeekRole } from "./blockplan";
import { BASE_ROTATION, baseSlotOf, focusSteps, SPICE, spiceSteps, spiceWeek, stepsKm } from "./nextweek";
import type { StepRefs } from "./steps";

// Base rotates its quality (docs/decisions/fartlek-phased-road.md, step 5).
const REFS: StepRefs = { thresholdPace: 255, thresholdHr: 169, zones: null, easyPace: 330 };
const MONDAY = "2027-01-04";

function seed(o: Partial<BlockSeed> = {}): BlockSeed {
  return {
    startWeek: MONDAY, weeks: 5, ctl: 45, atl: 46, kmBefore: [50, 50, 50], past: [],
    tolerance: { km: 50, peakKm: 50, peakWeek: "2026-11-30", weeksAgo: 3 },
    // Four run days: one quality session a week, so the rotation always has the threshold session to take.
    runDays: [2, 4, 6, 0], longRunDay: 0,
    threshold: { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 255, hr: 169 }, refs: REFS,
    crossMin: 0, lighterLast: false, goalKm: null, buildWeeksDone: 0, hardBefore: false,
    longestKm: 18, rung: 1, tempoPace: 275, roles: Array<WeekRole>(5).fill("build"), rotate: true, ...o,
  };
}
const main = (items: { type: string; focus?: string; vo2?: boolean; blueprint?: string | null }[]) => items.find((it) => it.type === "threshold" && !it.blueprint);

describe("base rotation", () => {
  it("goes round threshold, tempo, fartlek, hills and VO2max by the calendar", () => {
    const weeks = Array.from({ length: 10 }, (_, i) => baseSlotOf(addDays(MONDAY, i * 7)));
    expect(new Set(weeks.slice(0, 5))).toEqual(new Set(BASE_ROTATION.order));
    expect(weeks.slice(5)).toEqual(weeks.slice(0, 5));
  });

  it("puts each week's session in the threshold session's place, threshold kept as the way back", () => {
    const s = suggestBlock(seed());
    for (const w of s.weeks) {
      const slot = baseSlotOf(w.weekStart), m = main(w.items)!;
      expect(m, w.weekStart).toBeTruthy();
      if (slot === "threshold") expect(m.focus ?? m.vo2 ?? null, w.weekStart).toBeNull();
      else if (slot === "vo2") expect(m.vo2, w.weekStart).toBe(true);
      else {
        expect(m.focus, w.weekStart).toBe(slot);
        expect((m as { alt?: unknown }).alt, w.weekStart).toBeTruthy();
        expect(!!(m as { swap?: unknown }).swap, w.weekStart).toBe(slot === "hills");
      }
    }
  });

  it("stays out of a plan's build phase, and out of the engine's own blocks unless asked", () => {
    const build = suggestBlock(seed({ buildFrom: MONDAY, raceDate: addDays(MONDAY, 20 * 7) }));
    for (const w of build.weeks) expect(main(w.items)?.focus, w.weekStart).toBeUndefined();
    const plain = suggestBlock(seed({ rotate: undefined }));
    for (const w of plain.weeks) expect(main(w.items)?.focus ?? main(w.items)?.vo2, w.weekStart).toBeUndefined();
  });

  it("sizes each session from the rung it replaces", () => {
    const rung = { reps: 3, min: 10, rest: 2 };
    const tempo = focusSteps(rung, "tempo", REFS).items[1];
    expect(tempo.kind === "step" && tempo.step.min).toBe(30);
    const hills = focusSteps(rung, "hills", REFS).items[1];
    expect(hills.kind === "repeat" && hills.times).toBe(10);
    const fartlek = focusSteps({ reps: 3, min: 8, rest: 2 }, "fartlek", REFS).items[1];
    expect(fartlek.kind === "repeat" && fartlek.times).toBe(10);
  });
});

// Spice the long run (docs/decisions/fartlek-phased-road.md, step 6).
describe("spice offers on the long run", () => {
  it("come every other build week, as an offer: the long run itself stays easy", () => {
    const s = suggestBlock(seed({ weeks: 4, roles: ["build", "build", "build", "lighter"] }));
    for (const w of s.weeks) {
      const long = w.items.find((it) => it.type === "long")!;
      expect(!!long.offers, w.weekStart).toBe(w.role === "build" && spiceWeek(w.weekStart) && long.km >= SPICE.fromKm);
      expect(long.spice, w.weekStart).toBeUndefined();
      if (long.offers) expect(long.steps, w.weekStart).toBeNull();
    }
    expect(s.weeks.some((w) => w.items.some((it) => it.offers))).toBe(true);
  });

  it("never in the race phase, and not in the engine's own blocks unless asked", () => {
    const race = addDays(MONDAY, 7 * 7 + 5);
    const inPhase = suggestBlock(seed({ weeks: 4, raceDate: race, buildFrom: MONDAY,
      phase: { race: { date: race, kind: "marathon" }, paces: { mp: 300, hmp: 285 }, paceSource: "prediction", backOff: false, injury: false, steps: {} as never } }));
    for (const w of inPhase.weeks) expect(w.items.some((it) => it.offers), w.weekStart).toBe(false);
    expect(suggestBlock(seed({ rotate: undefined })).weeks.some((w) => w.items.some((it) => it.offers))).toBe(false);
  });

  it("adds up to the long run, the progressive third stepping down to marathon pace", () => {
    const o = spiceSteps(24, 300);
    expect(stepsKm(o.progressive, REFS)).toBeCloseTo(24, 0);
    expect(stepsKm(o.fastFinish, REFS)).toBeCloseTo(24, 0);
    const paces = o.progressive.items.slice(1).map((x) => (x.kind === "step" && x.step.target?.kind === "pace" ? x.step.target.secPerKm : 0));
    expect(paces).toEqual([330, 315, 300]);
    const fast = o.fastFinish.items.at(-1)!;
    expect(fast.kind === "step" && fast.step.km).toBe(3);
  });
});
