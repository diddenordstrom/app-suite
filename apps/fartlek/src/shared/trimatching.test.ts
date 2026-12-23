import { describe, expect, it } from "vitest";
import { inDayOrder, liveBricks } from "./brick";
import { summarizeWeek } from "./compliance";
import { matchWeek } from "./matching";
import type { Activity, Workout } from "./types";

/** Which activity fills which session when a day holds several sports (docs/decisions/fartlek-triathlon.md). */
const MON = "2026-11-02", WED = "2026-11-04", SAT = "2026-11-07";
const act = (id: string, typeKey: string, date: string, at: string, min: number, km = 0, name = "x"): Activity => ({
  id, name, typeKey, date, startTimeLocal: `${date} ${at}:00`, distanceM: km * 1000, durationS: min * 60, avgHr: 140, maxHr: 160, elevationGain: null, zoneSecs: null, isRun: typeKey === "running", thresholdFlag: false, hasDetail: false,
});
const wo = (id: number, date: string, p: Partial<Workout>): Workout => ({
  id, date, type: "cross", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...p,
});
const ride = (id: number, date: string, min: number, p: Partial<Workout> = {}) => wo(id, date, { sport: "bike", effort: "easy", durationMin: min, ...p });
const of = (ws: Workout[], as: Activity[]) => Object.fromEntries(matchWeek(ws, as).map((m) => [m.workoutId, m.activityId]));

describe("rides and swims", () => {
  it("fill a session of their own sport only", () => {
    const ws = [ride(1, MON, 60), wo(2, MON, { sport: "swim", effort: "easy", distanceKm: 2 })];
    expect(of(ws, [act("s", "lap_swimming", MON, "07:00", 45, 2)])).toEqual({ 2: "s" });
    expect(of(ws, [act("w", "walking", MON, "07:00", 60, 5), act("row", "rowing", MON, "08:00", 60)])).toEqual({});
  });

  it("the hard ride goes to the day's hard session, by size", () => {
    const ws = [ride(1, WED, 45), ride(2, WED, 90, { effort: "threshold" })];
    const long = act("long", "cycling", WED, "07:00", 88), short = act("short", "cycling", WED, "17:00", 47);
    expect(of(ws, [long, short])).toEqual({ 1: "short", 2: "long" });
    expect(of(ws, [long])).toEqual({ 2: "long" });
    expect(of([ride(1, WED, 60), ride(2, WED, 67)], [act("a", "cycling", WED, "18:00", 66)])).toEqual({ 2: "a" });
    // Alike in size: the time of day, else what it was called.
    const like = [ride(1, WED, 60, { slot: "am" }), ride(2, WED, 60, { slot: "pm", effort: "intervals" })];
    expect(of(like, [act("eve", "cycling", WED, "18:00", 58)])).toEqual({ 2: "eve" });
    const bare = [ride(1, WED, 60), ride(2, WED, 65, { effort: "intervals" })];
    expect(of(bare, [act("i", "cycling", WED, "18:00", 60, 0, "Intervaller")])).toEqual({ 2: "i" });
  });

  it("the nearest day comes first, but a short ride is not another day's long one", () => {
    const ws = [ride(1, WED, 60), ride(2, SAT, 180, { effort: "long" })];
    expect(of(ws, [act("a", "cycling", WED, "17:00", 55), act("b", "cycling", WED, "07:00", 20)])).toEqual({ 1: "a" });
    expect(of(ws, [act("a", "cycling", WED, "17:00", 55), act("b", "cycling", "2026-11-08", "07:00", 170)])).toEqual({ 1: "a", 2: "b" });
  });

  it("a swim is measured in metres, its rests aside", () => {
    const ws = [wo(1, MON, { sport: "swim", effort: "easy", distanceKm: 1.5, durationMin: 60 }), wo(2, MON, { sport: "swim", effort: "threshold", distanceKm: 3, durationMin: 60 })];
    expect(of(ws, [act("s", "lap_swimming", MON, "07:00", 75, 3)])).toEqual({ 2: "s" });
  });
});

describe("a brick", () => {
  const plan = [ride(1, SAT, 180, { effort: "long" }), wo(2, SAT, { type: "easy", distanceKm: 5, brickOf: 1 }), wo(3, SAT, { type: "easy", distanceKm: 8 })];
  const bike = act("bike", "cycling", SAT, "08:00", 175);

  it("its run is the one started right after the ride, whatever its size", () => {
    // By size alone the run off the bike (8 km) would be the ordinary one.
    const ws = plan, off = act("off", "running", SAT, "11:10", 40, 8), eve = act("eve", "running", SAT, "18:00", 27, 5);
    expect(of(ws, [bike, off, eve])).toEqual({ 1: "bike", 2: "off", 3: "eve" });
    expect(of(ws, [bike, act("late", "running", SAT, "12:26", 40, 8), eve])).toEqual({ 1: "bike", 2: "eve", 3: "late" });
  });

  it("without the ride, or on another day, the parts match as ordinary sessions", () => {
    expect(of(plan, [act("r", "running", SAT, "18:00", 40, 8)])).toEqual({ 3: "r" });
    const early = [ride(5, WED, 60), wo(6, WED, { type: "easy", distanceKm: 8 }), ...plan];
    expect(of(early, [act("b", "cycling", WED, "07:00", 60), act("r", "running", WED, "08:05", 40, 8)])).toEqual({ 5: "b", 6: "r" });
  });

  it("keeps a half the runner linked by hand", () => {
    const two = act("two", "cycling", SAT, "14:00", 60), off = act("off", "running", SAT, "15:05", 40, 8), noon = act("noon", "running", SAT, "11:05", 27, 5);
    expect(of([{ ...plan[0], manualActivityId: "two" }, plan[1]], [bike, two, off, noon])).toMatchObject({ 1: "two", 2: "off" });
  });

  it("sorts its second right after its first, and is hidden when it doesn't hold", () => {
    const day = [wo(1, SAT, { type: "easy", brickOf: 3 }), wo(2, SAT, { type: "strength", slot: "noon" }), ride(3, SAT, 60, { slot: "am" }), wo(4, MON, { type: "easy" })];
    expect(inDayOrder(day).map((w) => w.id)).toEqual([4, 3, 1, 2]);
    expect(liveBricks(day)[0].brickOf).toBe(3);
    for (const p of [{ date: MON }, { status: "dropped" as const }, { sport: "row" as const }, { brickOf: 2 }, { id: 9 }]) {
      expect(liveBricks([day[0], { ...day[2], ...p }])[0]).not.toHaveProperty("brickOf");
    }
    // Two after the same first: only one of them can be right after it.
    expect(liveBricks([day[2], day[0], { ...day[0], id: 8 }]).map((w) => w.brickOf)).toEqual([undefined, 3, undefined]);
  });
});

describe("the week's summary", () => {
  it("counts rides and swims as key sessions and done, never as run km", () => {
    const ws = [wo(1, MON, { type: "easy", distanceKm: 10 }), ride(2, WED, 75, { effort: "threshold", distanceKm: 40 }), wo(3, SAT, { sport: "swim", effort: "easy", distanceKm: 2 })];
    const w = summarizeWeek(MON, ws, [act("r", "running", MON, "07:00", 55, 10), act("b", "cycling", WED, "07:00", 50, 25)], null, "2026-11-12");
    expect(w).toMatchObject({ plannedKm: 10, actualKm: 10, keyPlanned: 1, keyDone: 1, missed: 1, status: "on_track" });
    expect(w.sessions.map((s) => s.outcome)).toEqual(["done", "done", "missed"]);
  });

  it("a missed ride doesn't turn a run week that is on track into one behind", () => {
    const runs = [wo(1, MON, { type: "easy", distanceKm: 8 }), wo(2, WED, { type: "easy", distanceKm: 4 })];
    const as = [act("r", "running", MON, "07:00", 55, 8)];
    const status = (ws: Workout[]) => summarizeWeek(MON, ws, as, null, "2026-11-12").status;
    expect(status(runs)).toBe("on_track");
    expect(status([...runs, ride(3, SAT, 60)])).toBe("on_track");
  });

  it("a week of rides and swims is judged on its sessions", () => {
    const ws = [ride(1, MON, 60), ride(2, WED, 60), ride(3, SAT, 60)];
    const status = (as: Activity[]) => summarizeWeek(MON, ws, as, null, "2026-11-12").status;
    const did = [MON, WED].map((d, i) => act(`b${i}`, "cycling", d, "07:00", 60));
    expect(status(did)).toBe("on_track");
    expect(status(did.slice(0, 1))).toBe("behind");
  });
});
