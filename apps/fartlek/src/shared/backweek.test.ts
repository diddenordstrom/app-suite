import { describe, expect, it } from "vitest";
import { backAfter, easeBack } from "./backweek";
import { floorDone, floorOf, usualMinutes } from "./floor";
import type { AwayPeriod } from "./away";
import type { Workout } from "./types";

const wo = (id: number, date: string, type: Workout["type"], distanceKm: number): Workout => ({
  id, date, type, distanceKm, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null,
  manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null,
});
const refs = { units: "metric" as const, longCapKm: null, steps: () => ({ thresholdPace: 285, thresholdHr: null, zones: [], easyPace: 360 }) as never };
const pause = (reason: AwayPeriod["reason"], from: string, to: string): AwayPeriod => ({ id: 1, from, to, kind: "easy", reason });

describe("the first week back (docs/decisions/fartlek-sick-mode.md)", () => {
  it("is on for seven days after a pause long enough to matter", () => {
    const cold = pause("sickHead", "2026-03-02", "2026-03-05");
    expect(backAfter([cold], "2026-03-05")).toBeNull();
    expect(backAfter([cold], "2026-03-06")).toBe(cold);
    expect(backAfter([cold], "2026-03-12")).toBe(cold);
    expect(backAfter([cold], "2026-03-13")).toBeNull();
    // Three days of a head cold take nothing; two days of fever do.
    expect(backAfter([pause("sickHead", "2026-03-02", "2026-03-04")], "2026-03-05")).toBeNull();
    expect(backAfter([pause("sickBody", "2026-03-02", "2026-03-03")], "2026-03-04")).not.toBeNull();
    // Paused again, and a plain holiday.
    expect(backAfter([cold, pause("sickBody", "2026-03-07", "2026-03-10")], "2026-03-08")).toBeNull();
    expect(backAfter([{ from: "2026-03-02", to: "2026-03-05", kind: "off" }], "2026-03-06")).toBeNull();
  });

  it("keeps about 70 % and makes the hard sessions of the first three days easy", () => {
    const week = [wo(1, "2026-03-06", "easy", 8), wo(2, "2026-03-07", "threshold", 10), wo(3, "2026-03-10", "intervals", 8), wo(4, "2026-03-12", "long", 16)];
    const items = easeBack(week, "2026-03-06", refs);
    expect(items.find((x) => x.id === 2)!.to).toMatchObject({ type: "easy", steps: null });
    expect(items.find((x) => x.id === 3)!.to.type).toBe("intervals");
    const share = items.reduce((s, x) => s + x.to.distanceKm!, 0) / 42;
    expect(share).toBeGreaterThan(0.65);
    expect(share).toBeLessThan(0.75);
    for (const x of items) expect(x.to.distanceKm!).toBeLessThan(x.from.distanceKm!);
  });
});

describe("the floor", () => {
  it("is a third of the usual time with a little speed, and rest with a fever", () => {
    expect(floorOf("sickBody", 300)).toMatchObject({ kind: "rest", sessions: 0, brisk: null });
    expect(floorOf("sickHead", 300)).toMatchObject({ kind: "walk", brisk: null });
    expect(floorOf("tired", 200)).toEqual({ kind: "run", sessions: 2, min: 35, brisk: { times: 4, min: 2 } });
    expect(floorOf("injury", 0)).toEqual({ kind: "cross", sessions: 2, min: 20, brisk: { times: 4, min: 1 } });
    expect(floorOf("tired", 900).min).toBe(40);
  });

  it("counts what was done, never a run while injured", () => {
    const act = (date: string, isRun: boolean, min: number) => ({ date, isRun, durationS: min * 60 });
    const acts = [act("2026-02-10", true, 60), act("2026-02-18", true, 120), act("2026-03-03", true, 30), act("2026-03-04", false, 30), act("2026-03-04", false, 5)];
    expect(usualMinutes(acts, "2026-03-02")).toBe(90);
    expect(floorDone(floorOf("injury", 90), acts, "2026-03-02", "2026-03-05")).toBe(1);
    expect(floorDone(floorOf("tired", 90), acts, "2026-03-02", "2026-03-05")).toBe(2);
    expect(floorDone(floorOf("sickBody", 90), acts, "2026-03-02", "2026-03-05")).toBe(0);
  });
});
