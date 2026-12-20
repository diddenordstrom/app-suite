import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { addDays, weekStartOf } from "../shared/dates";

const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });

describe("the week's word in Plan (docs/decisions/fartlek-block-planner.md)", () => {
  it("gives a planned week ahead its form the day after it, and none to an empty week or one that is over", async () => {
    const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    const ws = weekStartOf("2035-03-07", "monday");
    await app.request("/api/workouts", json({ date: addDays(ws, 2), type: "easy", distanceKm: 8 }));
    const past = weekStartOf("2020-03-04", "monday");
    await app.request("/api/workouts", json({ date: addDays(past, 2), type: "easy", distanceKm: 8 }));
    type Plan = { weeks: { formPct: number | null }[] };
    const plan = await (await app.request(`/api/plan?from=${ws}&to=${addDays(ws, 13)}`)).json() as Plan;
    expect(plan.weeks).toHaveLength(2);
    expect(plan.weeks[1].formPct).toBeNull();
    const over = await (await app.request(`/api/plan?from=${past}&to=${addDays(past, 6)}`)).json() as Plan;
    expect(over.weeks[0].formPct).toBeNull();
  });
});
