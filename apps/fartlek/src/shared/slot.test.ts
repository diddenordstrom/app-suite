import { describe, expect, it } from "vitest";
import { matchWeek } from "./matching";
import { summarizeWeek } from "./compliance";
import { bySlot, slotAt } from "./slot";
import type { Activity, Workout } from "./types";

const DAY = "2026-12-24";
const wo = (id: number, over: Partial<Workout>): Workout => ({ id, date: DAY, type: "threshold", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned",
  skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...over });
const run = (id: string, at: string, km: number, over: Partial<Activity> = {}): Activity => ({ id, name: "Tröskel", typeKey: "running", startTimeLocal: `${DAY} ${at}:00`, date: DAY, distanceM: km * 1000, durationS: km * 300,
  avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null, isRun: true, thresholdFlag: false, hasDetail: false, ...over });
const pairs = (ws: Workout[], as: Activity[]) => Object.fromEntries(matchWeek(ws, as).map((m) => [m.workoutId, m.activityId]));

describe("time of day", () => {
  it("reads the slot from a start time", () => {
    expect(["06:10", "10:59", "11:00", "13:59", "14:00", "21:30"].map((h) => slotAt(`${DAY} ${h}:00`))).toEqual(["am", "am", "noon", "noon", "pm", "pm"]);
    expect(slotAt("")).toBeNull();
  });

  it("orders morning, lunch, afternoon, then the ones without a time", () => {
    expect([{ slot: null }, { slot: "pm" as const }, { slot: "am" as const }, {}, { slot: "noon" as const }].sort(bySlot).map((x) => x.slot)).toEqual(["am", "noon", "pm", null, undefined]);
    const w = summarizeWeek("2026-12-21", [wo(1, { slot: "pm" }), wo(2, { slot: "am" }), wo(3, { date: "2026-12-22" })], [], null, "2026-12-21");
    expect(w.sessions.map((s) => s.workout.id)).toEqual([3, 2, 1]);
  });

  it("gives the morning's run to the morning's session in a double threshold", () => {
    const am = wo(1, { slot: "am", distanceKm: 9.5 }), pm = wo(2, { slot: "pm", distanceKm: 10.8 });
    // Only the morning is run: size alone would give it to the longer afternoon session.
    expect(pairs([am, pm], [run("a", "07:00", 9.6)])).toEqual({ 1: "a" });
    expect(pairs([am, pm], [run("a", "07:00", 10.5), run("b", "17:00", 9.9)])).toEqual({ 1: "a", 2: "b" });
    // Without a time of day the size decides.
    expect(pairs([{ ...am, slot: null }, { ...pm, slot: null }], [run("a", "07:00", 9.6)])).toEqual({ 1: "a" });
    expect(pairs([{ ...am, slot: null }, { ...pm, slot: null }], [run("a", "07:00", 12)])).toEqual({ 2: "a" });
  });

  it("lets size win when the runner clearly ran them the other way round, and never touches a manual link", () => {
    const short = wo(1, { type: "easy", slot: "am", distanceKm: 5 }), long = wo(2, { type: "easy", slot: "pm", distanceKm: 14 });
    expect(pairs([short, long], [run("a", "07:00", 14, { name: "Run" }), run("b", "17:00", 5, { name: "Run" })])).toEqual({ 1: "b", 2: "a" });
    const am = wo(1, { slot: "am", distanceKm: 10, manualActivityId: "b" }), pm = wo(2, { slot: "pm", distanceKm: 10 });
    expect(pairs([am, pm], [run("a", "07:00", 10), run("b", "17:00", 10)])).toEqual({ 1: "b", 2: "a" });
  });

  it("matches two swims on one day by time", () => {
    const swim = (id: number, slot: "am" | "pm") => wo(id, { type: "cross", sport: "swim", durationMin: 30, slot });
    const s = (id: string, at: string) => run(id, at, 1.5, { typeKey: "lap_swimming", isRun: false, name: "Sim", durationS: 1800 });
    expect(pairs([swim(1, "pm"), swim(2, "am")], [s("a", "07:00"), s("b", "18:00")])).toEqual({ 1: "b", 2: "a" });
  });
});
