import { describe, expect, it } from "vitest";
import { linkGym, gymSessionIdOf, type GymSessionRef } from "./gymlink";
import { matchWeek } from "./matching";
import type { Activity, Workout } from "./types";

const act = (id: string, date: string, time: string, typeKey = "strength_training"): Activity => ({
  id, name: "Strength", typeKey, startTimeLocal: `${date} ${time}`, date, distanceM: 0, durationS: 3000,
  avgHr: 110, maxHr: 140, elevationGain: null, zoneSecs: null, isRun: false, thresholdFlag: false, hasDetail: false,
});
const sess = (id: number, date: string, startedAt: number | null = null, workoutId: number | null = null): GymSessionRef => ({ id, date, startedAt, finishedAt: startedAt && startedAt + 45 * 60_000, workoutId, name: "Gym B" });
const timeOf = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const wo = (id: number, date: string): Workout => ({ id, date, type: "strength", distanceKm: null, durationMin: 30, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null });

describe("gym sessions logged in Fartlek and Garmin", () => {
  it("a session is the Garmin gym activity of the same day; one without stands in for it", () => {
    const l = linkGym([sess(1, "2026-12-03"), sess(2, "2026-12-04", Date.UTC(2026, 11, 4, 11))], [act("g1", "2026-12-03", "18:00:00"), act("run", "2026-12-04", "07:00:00", "running")], timeOf);
    expect([...l.activityOf]).toEqual([[1, "g1"]]);
    expect(l.sessionOf.get("g1")).toBe(1);
    const stand = l.activities.find((a) => a.id === "gym:2")!;
    expect(stand).toMatchObject({ date: "2026-12-04", typeKey: "strength_training", startTimeLocal: "2026-12-04 11:00:00", durationS: 2700, isRun: false });
    expect(gymSessionIdOf(stand.id)).toBe(2);
    expect(gymSessionIdOf("g1")).toBeNull();
    expect(l.activities.map((a) => a.id)).toEqual(["g1", "run", "gym:2"]);
  });
  it("two sessions on a day pair with Garmin's in the order they started", () => {
    const l = linkGym([sess(5, "2026-12-04", Date.UTC(2026, 11, 4, 17)), sess(4, "2026-12-04", Date.UTC(2026, 11, 4, 7))], [act("late", "2026-12-04", "17:05:00"), act("early", "2026-12-04", "07:02:00")], timeOf);
    expect(Object.fromEntries(l.activityOf)).toEqual({ 4: "early", 5: "late" });
  });
  it("fills the planned gym session nearest in the week, or the one it was started from", () => {
    // Logged on Friday, planned for Saturday: Friday's session counts for Saturday's plan.
    const { activities } = linkGym([sess(1, "2026-12-04")], [], timeOf);
    expect(matchWeek([wo(10, "2026-12-05")], activities)).toEqual([{ workoutId: 10, activityId: "gym:1", matchedBy: "cross" }]);
    // Two planned, the session started from the later one: it fills that one, whatever the day.
    const two = linkGym([sess(1, "2026-12-01", null, 11)], [act("g", "2026-12-01", "18:00:00")], timeOf).activities;
    expect(matchWeek([wo(10, "2026-11-30"), wo(11, "2026-12-03")], two)).toEqual([{ workoutId: 11, activityId: "g", matchedBy: "cross" }]);
  });
});
