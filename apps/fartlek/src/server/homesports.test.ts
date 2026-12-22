import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as t from "./db/schema";
import type { HomeTri } from "../shared/triday";
import type { SessionView, WeekSummary } from "../shared/compliance";

/** What Home answers with rides and swims in the week (docs/decisions/fartlek-triathlon.md). Thursday of the week. */
const TODAY = "2026-11-19";
interface Home { week: WeekSummary; tri?: HomeTri; missed: SessionView[]; tooHard: unknown; keyFixes: unknown[]; lastRun: { id: string } | null }
async function setup(sports: string[]) {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, body?: unknown, method = "POST") => {
    const r = await app.request(`/api${p}`, body ? { method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } } : undefined);
    expect(r.status, `${p} ${await r.clone().text()}`).toBe(200);
    return r.json() as Promise<T>;
  };
  await call("/settings", { ...(await call<object>("/settings")), sports }, "PUT");
  const act = (id: string, typeKey: string, date: string, min: number, m: number, at = "07:00") =>
    db.insert(t.activities).values({ userId: 1, id, name: id, typeKey, date, startTimeLocal: `${date} ${at}:00`, distanceM: m, durationS: min * 60, isRun: typeKey === "running", avgHr: 150, detailStatus: "na" }).run();
  return { call, act, home: () => call<Home>("/home") };
}

describe("Home with rides and swims", () => {
  it("gives the day, the bars, the month and the latest session in time", async () => {
    const { call, act, home } = await setup(["bike", "swim"]);
    await call("/workouts", { date: TODAY, type: "cross", sport: "bike", effort: "easy", durationMin: 60, slot: "am" });
    await call("/workouts", { date: TODAY, type: "easy", distanceKm: 8, slot: "pm" });
    act("run", "running", "2026-11-10", 50, 9000); act("ride", "road_biking", TODAY, 61, 29000);
    const { week, tri, lastRun } = await home();
    expect(week.sportWeek?.doneS).toBe(3660);
    expect(tri!.day!.rows.map((r) => [r.sport, r.state, r.load > 0])).toEqual([["bike", "done", true], ["run", "planned", true]]);
    expect(tri!.days!.find((d) => d.date === TODAY)!.parts).toHaveLength(2);
    // The month's run week counts in time beside this one.
    expect(tri!.month!.weeks.find((w) => w.weekStart === "2026-11-09")).toMatchObject({ doneS: 3000 });
    expect(tri!.month!.doneS).toBe(6660);
    expect([tri!.last?.id, lastRun?.id]).toEqual(["ride", "run"]);
  });

  it("says nothing new to a runner, whatever the runner has planned or done beside", async () => {
    const { call, act, home } = await setup([]);
    await call("/workouts", { date: TODAY, type: "cross", sport: "bike", durationMin: 60 });
    act("ride", "road_biking", TODAY, 61, 29000);
    const h = await home();
    expect(h.tri).toBeUndefined();
    expect(h.week.sportWeek).toBeUndefined();
  });

  it("leaves a run week to its km, but still knows the latest ride", async () => {
    const { call, act, home } = await setup(["bike"]);
    await call("/workouts", { date: TODAY, type: "easy", distanceKm: 8 });
    act("ride", "road_biking", "2026-10-20", 61, 29000);
    const { week, tri } = await home();
    expect([week.sportWeek, tri!.day, tri!.days, tri!.month]).toEqual([undefined, undefined, undefined, undefined]);
    expect(tri!.last?.id).toBe("ride");
  });

  it("offers to move a missed run, never a missed ride, and lets no ride set off the advice about runs", async () => {
    const { call, act, home } = await setup(["bike", "swim"]);
    await call("/workouts", { date: "2026-11-17", type: "cross", sport: "swim", effort: "easy", distanceKm: 2 });
    await call("/workouts", { date: "2026-11-17", type: "easy", distanceKm: 8 });
    await call("/workouts", { date: "2026-11-18", type: "cross", sport: "bike", effort: "easy", durationMin: 60 });
    await call("/workouts", { date: "2026-11-21", type: "easy", distanceKm: 10 });
    act("long", "road_biking", "2026-11-18", 300, 150_000);
    const { missed, tooHard, week } = await home();
    expect(missed.map((s) => s.workout.type)).toEqual(["easy"]);
    expect(week.sessions.find((s) => s.workout.sport === "bike")?.outcome).toBe("done");
    expect(tooHard).toBeNull();
  });
});
