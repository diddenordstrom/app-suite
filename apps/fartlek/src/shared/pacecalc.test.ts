import { describe, expect, it } from "vitest";
import { clock, pacePlan, splitMarks, splits } from "./pacecalc";

const MARA = 42.195;

describe("pacePlan", () => {
  it("gives 4:16/km for a 3-hour marathon", () => {
    const p = pacePlan(3 * 3600, MARA);
    expect(clock(p.paceS)).toBe("4:16");
    expect(clock(p.at(MARA))).toBe("3:00:00");
  });

  it("splits even halves 2 % negative", () => {
    const p = pacePlan(10800, MARA, 0.02, "halves");
    expect(clock(p.half1S)).toBe("1:30:55");
    expect(clock(p.half2S)).toBe("1:29:05");
    expect(p.half2S / p.half1S).toBeCloseTo(0.98, 6);
    expect(p.at(MARA / 2)).toBeCloseTo(p.half1S, 6);
  });

  it("quickens steadily with the same half times and total", () => {
    const h = pacePlan(10800, MARA, 0.02, "halves");
    const p = pacePlan(10800, MARA, 0.02, "progressive");
    expect(p.at(MARA)).toBeCloseTo(10800, 6);
    expect(p.at(MARA / 2)).toBeCloseTo(h.half1S, 6);
    expect(p.startPaceS).toBeGreaterThan(h.half1PaceS);
    expect(p.endPaceS).toBeLessThan(h.half2PaceS);
    // The pace is linear, so the mean of start and finish is the mean pace.
    expect((p.startPaceS + p.endPaceS) / 2).toBeCloseTo(p.paceS, 6);
  });

  it("is even with no negative split in either mode", () => {
    const p = pacePlan(3000, 10, 0, "progressive");
    expect(p.startPaceS).toBe(300);
    expect(p.endPaceS).toBe(300);
  });
});

describe("splits", () => {
  it("marks every 5 km in a marathon and the half when the halves differ", () => {
    expect(splitMarks(MARA, false)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, MARA]);
    expect(splitMarks(MARA, true)).toContain(MARA / 2);
    expect(splitMarks(10, false)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("ends at the total time", () => {
    const s = splits(pacePlan(10800, MARA, 0.03, "progressive"), true);
    expect(s.at(-1)!.kind).toBe("finish");
    expect(s.at(-1)!.elapsedS).toBeCloseTo(10800, 6);
    expect(s.find((x) => x.kind === "half")).toBeTruthy();
    // Each stretch is faster than the one before.
    for (let i = 1; i < s.length; i++) expect(s[i].paceS).toBeLessThanOrEqual(s[i - 1].paceS + 1e-9);
  });
});
