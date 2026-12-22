import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as t from "./db/schema";
import { feedEvents } from "./calendar";
import { morningText } from "./morning";
import { mcpTools } from "./mcp";
import { exportUserData } from "./export";
import { strFromU8, unzipSync } from "fflate";
import type { Settings, Workout } from "../shared/types";

/** Calendar, morning push and export with rides, swims and a triathlon (docs/decisions/fartlek-triathlon.md). */
const TODAY = "2026-11-19";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });

describe("rides, swims and triathlons elsewhere", () => {
  it("names them in the calendar feed, with metres, the brick and the legs", async () => {
    const db = createDb(":memory:");
    pinToday(db, () => TODAY);
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const call = async <T,>(p: string, init?: RequestInit) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(200); return r.json() as Promise<T>; };
    await call("/settings", json({ ...(await call<Settings>("/settings")), sports: ["bike", "swim"] }, "PUT"));
    const ride = await call<Workout>("/workouts", json({ date: TODAY, type: "cross", sport: "bike", effort: "threshold", durationMin: 75 }));
    await call("/workouts", json({ date: TODAY, type: "easy", distanceKm: 5, brickOf: ride.id }));
    await call("/workouts", json({ date: TODAY, type: "cross", sport: "swim", effort: "easy", distanceKm: 2 }));
    await call("/races", json({ name: "Lake", date: "2027-01-09", priority: "A", kind: "tri", legs: { swim: { m: 1500, goalS: null }, bike: { m: 40000, goalS: null }, run: { m: 10000, goalS: null }, t1: null, t2: null } }));
    const events = feedEvents(db, 1, "sv", "http://localhost:5173");
    const all = events.map((e) => `${e.summary}|${e.description}`).join("\n");
    expect(all).toMatch(/Cykel tröskel 75 min/);
    expect(all).toMatch(/Sim lugnt 2\s000\sm/);
    expect(all).toContain("Brick: direkt efter passet före.");
    expect(events.find((e) => e.uid.startsWith("race-"))!.summary).toMatch(/Sim 1\s500\sm · Cykel 40\skm · Löpning 10\skm/);
  });

  it("says the effort, metres and brick in the morning", () => {
    const msg = morningText({ sessions: [{ type: "cross", sport: "swim", effort: "threshold", km: 2 }, { type: "cross", sport: "bike", effort: "long", km: null }, { type: "easy", km: 5, brick: true }], score: null, verdict: "fine", uncertain: false, suggestion: false }, "sv", "metric");
    expect(msg.title).toMatch(/sim tröskel 2\s000\sm \+ cykel långpass \+ lugnt 5\skm \(brick\)/);
  });

  it("exports a swim's lengths and the new columns", () => {
    const db = createDb(":memory:");
    db.insert(t.users).values({ sub: "x", name: "x", createdAt: 0 } as typeof t.users.$inferInsert).run();
    db.insert(t.activities).values({ userId: 1, id: "s1", name: "Pool", typeKey: "lap_swimming", date: TODAY, startTimeLocal: `${TODAY} 07:00:00`, distanceM: 2000, durationS: 2400, swimS: 2200, poolM: 25, isRun: false, detailStatus: "ok" }).run();
    db.insert(t.activityLengths).values({ userId: 1, activityId: "s1", data: "{}" }).run();
    const doc = JSON.parse(strFromU8(unzipSync(exportUserData(db, 1))["fartlek.json"])) as { tables: Record<string, Record<string, unknown>[]> };
    expect(doc.tables.activity_lengths).toHaveLength(1);
    expect(doc.tables.activities[0]).toMatchObject({ swimS: 2200, poolM: 25 });
  });

  it("answers MCP with the sports and a swim's lengths, and a runner as before", async () => {
    const db = createDb(":memory:");
    pinToday(db, () => TODAY);
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const app = createApp(db, config);
    await app.request("/api/settings");
    const tools = mcpTools(db, config, {} as Parameters<typeof mcpTools>[2]);
    const run = async (name: string, args = {}) => await tools.find((x) => x.name === name)!.run({ id: 1 } as never, args) as Record<string, unknown>;
    expect(await run("get_profile")).not.toHaveProperty("sports");
    expect(await run("get_stats")).not.toHaveProperty("sportFitness");
    await app.request("/api/settings", json({ ...(await (await app.request("/api/settings")).json() as Settings), sports: ["swim"] }, "PUT"));
    expect((await run("get_profile")).sports).toMatchObject([{ sport: "swim", on: true }]);
    expect(await run("get_trends", { range: "3m" })).toHaveProperty("sportFitness.total");
    db.insert(t.activities).values({ userId: 1, id: "s1", name: "Pool", typeKey: "lap_swimming", date: TODAY, startTimeLocal: `${TODAY} 07:00:00`, distanceM: 50, durationS: 100, swimS: 80, poolM: 25, isRun: false, detailStatus: "ok" }).run();
    const length = (active: boolean) => ({ startS: 0, durationS: 40, active, lap: 0, stroke: active ? "freestyle" : null, strokes: null });
    db.insert(t.activityLengths).values({ userId: 1, activityId: "s1", data: JSON.stringify({ poolM: 25, unit: "m", swimS: 80, lengths: [length(true), length(false), length(true)] }) }).run();
    const a = await run("get_activity", { id: "s1" });
    expect(a.swim).toMatchObject({ activeLengths: 2, restS: 40, strokes: { freestyle: 2 } });
    expect(a.detailStatus).toBe("ok");
  });
});
