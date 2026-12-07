import { describe, expect, it } from "vitest";
import { exercise } from "./gym";
import { gymStats, heavyLegs, type StatsSession } from "./gymstats";
import type { GymEntry } from "./gymplan";
import type { Workout } from "./types";

const entry = (id: string, sets: [number | null, number | null, number | null][], kind: "work" | "warmup" = "work"): GymEntry =>
  ({ exercise: id, slot: null, sets: sets.map(([kg, reps, seconds]) => ({ kind, kg, reps, seconds })) });
const session = (id: number, date: string, entries: GymEntry[]): StatsSession => ({ id, date, startedAt: null, finishedAt: null, entries });
const plan = (date: string, type: Workout["type"], status: Workout["status"] = "planned"): Workout => ({ id: 1, date, type, distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status, skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null });

describe("gym statistics", () => {
  it("counts only weighted work on heavy leg patterns as legs", () => {
    expect(heavyLegs([entry("bulgarian_split_squat", [[16, 8, null]])], exercise)).toBe(true);
    expect(heavyLegs([entry("bulgarian_split_squat", [[16, 8, null]], "warmup")], exercise)).toBe(false);
    expect(heavyLegs([entry("seated_calf_raise", [[40, 12, null]]), entry("bench_press", [[60, 8, null]])], exercise)).toBe(false);
    expect(heavyLegs([entry("wall_sit", [[null, null, 45]])], exercise)).toBe(false);
  });

  it("follows the run week: legs the day before a key session, dropped sessions ignored, days after kept easy", () => {
    const sessions = [
      session(1, "2026-11-30", [entry("stiff_leg_deadlift", [[60, 8, null]])]),
      session(2, "2026-12-02", [entry("stiff_leg_deadlift", [[62.5, 8, null]]), entry("plank", [[null, null, 40]])]),
      session(3, "2026-12-04", [entry("bench_press", [[60, 8, null]]), entry("plank", [[null, null, 50]])]),
    ];
    const workouts = [plan("2026-12-01", "threshold", "dropped"), plan("2026-12-03", "intervals"), plan("2026-12-05", "long"), plan("2026-11-30", "strength"), plan("2026-12-02", "strength", "dropped")];
    const s = gymStats(sessions, workouts, "2026-12-06", 1, "monday", exercise);
    expect(s).toMatchObject({ sessions: 3, legSessions: 2, legsBeforeKey: 1, easyAfter: 1, minutes: null });
    // Three done against one planned: the week counts as fully planned.
    expect(s.weeks).toEqual([{ start: "2026-11-30", done: 3, planned: 3, volume: 480 + 500 + 480 }]);
    expect(s.lifts.map((l) => [l.exercise, l.first, l.last])).toEqual([["plank", 40, 50], ["stiff_leg_deadlift", 60, 62.5]]);
  });
});
