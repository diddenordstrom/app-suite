import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { ctxFor, openToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import * as repo from "./repo";
import { addDays, todayIn, weekStartOf } from "../shared/dates";
import { plannedLoad } from "../shared/load";
import type { Settings, Workout } from "../shared/types";

/** Two sessions a day (docs/decisions/fartlek-two-sessions-a-day.md) and the length of a gym session. */
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
const setup = async () => {
  const db = createDb(":memory:"), app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const settings = await (await app.request("/api/settings")).json() as Settings;
  const today = todayIn(settings.timezone);
  const post = async (p: string, body: unknown, method = "POST") => { const r = await app.request(`/api${p}`, json(body, method)); expect(r.status, await r.clone().text()).toBe(200); return r.json(); };
  return { db, app, settings, today, next: addDays(weekStartOf(today, "monday"), 7), post };
};

describe("time of day", () => {
  it("is saved, changed, cleared and copied with the session; anything else is refused", async () => {
    const { db, app, next, post } = await setup();
    const w = await post("/workouts", { date: next, type: "threshold", distanceKm: 10, slot: "am" }) as Workout;
    expect(w.slot).toBe("am");
    expect((await post(`/workouts/${w.id}`, { distanceKm: 11 }, "PATCH") as Workout).slot).toBe("am");
    expect((await post(`/workouts/${w.id}/copy`, { date: addDays(next, 1) }) as Workout).slot).toBe("am");
    await post("/weeks/copy", { from: next, to: addDays(next, 7), count: 1 });
    expect(repo.listWorkouts(db, 1, addDays(next, 7), addDays(next, 13)).map((x) => x.slot)).toEqual(["am", "am"]);
    expect((await post(`/workouts/${w.id}`, { slot: null }, "PATCH") as Workout).slot).toBeNull();
    expect((await app.request("/api/workouts", json({ date: next, type: "easy", slot: "midnight" }))).status).toBe(400);
  });

  it("orders the day in the plan, and is kept through a written week and its undo", async () => {
    const { db, app, next, post } = await setup();
    const pm = await post("/workouts", { date: next, type: "threshold", distanceKm: 9, slot: "pm" }) as Workout;
    const am = await post("/workouts", { date: next, type: "threshold", distanceKm: 10, slot: "am" }) as Workout;
    const plan = await (await app.request(`/api/plan?from=${next}&to=${addDays(next, 6)}`)).json() as { weeks: { sessions: { workout: Workout }[] }[] };
    expect(plan.weeks[0].sessions.map((s) => s.workout.id)).toEqual([am.id, pm.id]);
    const items = [{ date: next, type: "threshold", km: 10, slot: "am" }, { date: next, type: "easy", km: 6, slot: "pm" }, { date: addDays(next, 1), type: "strength", durationMin: 45, slot: "noon" }];
    const done = await post("/plan/next-week", { weekStart: next, items, replace: [am.id, pm.id] }) as { ids: number[]; removed: Workout[] };
    const planned = () => repo.listWorkouts(db, 1, next, addDays(next, 6)).map((x) => [x.type, x.slot]);
    expect(planned()).toEqual([["threshold", "am"], ["easy", "pm"], ["strength", "noon"]]);
    await post("/plan/next-week/undo", { weekStart: next, ids: done.ids, restore: done.removed });
    expect(planned()).toEqual([["threshold", "pm"], ["threshold", "am"]]);
  });

  it("the morning's run leaves the afternoon's session open today", async () => {
    const { db, today, post } = await setup();
    const am = await post("/workouts", { date: today, type: "threshold", distanceKm: 9, slot: "am" }) as Workout;
    const pm = await post("/workouts", { date: today, type: "threshold", distanceKm: 10, slot: "pm" }) as Workout;
    const open = () => openToday(ctxFor(db, 1)).map((w) => w.id);
    const run = (id: string, at: string, km: number) => db.insert(schema.activities).values({ userId: 1, id, name: "Tröskel", typeKey: "running", startTimeLocal: `${today} ${at}`, date: today, distanceM: km * 1000, durationS: km * 300, isRun: true }).run();
    expect(open()).toEqual([am.id, pm.id]);
    run("a", "07:00:00", 9.8);
    expect(open()).toEqual([pm.id]);
    // A cool-down saved as its own run doesn't close the afternoon.
    run("c", "07:50:00", 1.5);
    expect(open()).toEqual([pm.id]);
    run("b", "17:00:00", 9.9);
    expect(open()).toEqual([]);
  });
});

describe("gym length", () => {
  it("sets the minutes, and so the load, of the gym sessions the planner suggests; 60 until the runner says otherwise", async () => {
    const { app, settings, next, post } = await setup();
    expect(settings.gymMin).toBe(60);
    const gym = async (gymMin?: number) => {
      await post("/settings", { ...settings, gymDays: [1], ...(gymMin ? { gymMin } : {}) }, "PUT");
      const s = await (await app.request(`/api/plan/next-week?weekStart=${next}`)).json() as { suggestion: { items: { type: string; durationMin: number }[] } };
      return s.suggestion.items.filter((x) => x.type === "strength").map((x) => x.durationMin);
    };
    expect(await gym()).toEqual([60]);
    expect(await gym(45)).toEqual([45]);
    expect(await gym(30)).toEqual([30]);
    expect((await app.request("/api/settings", json({ ...settings, gymMin: 50 }, "PUT"))).status).toBe(400);
    const load = (durationMin: number) => plannedLoad({ type: "strength", status: "planned", distanceKm: null, durationMin, steps: null }, null);
    expect(load(30) * 2).toBe(load(60));
  });
});
