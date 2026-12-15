import { describe, expect, it } from "vitest";
import { statusesOf, verdictOf, type StepMatch, type StepResult } from "./stepmatch";

const target = { pace: [270, 278] as [number, number], hr: [163, 173] as [number, number], hrRef: 168, hrCeiling: false, judge: "pace" as const };
const rep = (pace: number | null, hr: number | null, missing = false) => ({
  flat: { item: 1, role: "work", def: { min: 8, km: null, target: { kind: "threshold" } }, rep: 1, of: 3 },
  pace, gapPace: null, hr, target, status: missing ? "missing" : "in",
}) as unknown as StepResult;
const m = (...steps: StepResult[]) => ({ steps }) as unknown as StepMatch;

describe("pass verdict", () => {
  it("judges pace and HR on their own ranges, near within 5", () => {
    expect(statusesOf(rep(274, 168))).toEqual({ pace: { status: "in", delta: 0 }, hr: { status: "in", delta: 0 } });
    expect(statusesOf(rep(266, 177)).pace.status).toBe("near");
    expect(statusesOf(rep(266, 177)).hr).toEqual({ status: "near", delta: 4 });
  });
  it("orders short, hard, HR high, easy, ok; near is fine", () => {
    expect(verdictOf(m(rep(274, 168), rep(null, null, true)))).toBe("short");
    expect(verdictOf(m(rep(260, 168), rep(290, 160)))).toBe("hard");
    expect(verdictOf(m(rep(274, 180), rep(290, 160)))).toBe("hrHigh");
    expect(verdictOf(m(rep(290, 160)))).toBe("easy");
    expect(verdictOf(m(rep(266, 177), rep(282, 159)))).toBe("ok");
  });
});

describe("plan so far", () => {
  it("counts a week's sessions once their day has passed, or today once done", async () => {
    const { summarizeWeek, summarizeMonth } = await import("./compliance");
    const w = (id: number, date: string, km: number, type = "easy") => ({ id, date, type, distanceKm: km, status: "planned" }) as never;
    const week = summarizeWeek("2026-12-14", [w(1, "2026-12-14", 6), w(2, "2026-12-16", 10, "threshold"), w(3, "2026-12-20", 14, "long")], [], null, "2026-12-17");
    expect(week.soFarKm).toBe(16);
    expect(week.keySoFar).toBe(1);
    const morning = summarizeWeek("2026-12-14", [w(1, "2026-12-14", 6)], [], null, "2026-12-14");
    expect(morning.soFarKm).toBe(0);
    const month = summarizeMonth([week], false);
    expect(month).toMatchObject({ soFarKm: 16, keySoFar: 1, keyPlanned: 2, keyDone: 0 });
  });
});
