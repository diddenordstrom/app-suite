import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { addDays, weekStartOf } from "../shared/dates";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

type W = { id: number; date: string; type: string; keep: string | null; distanceKm: number | null };
type Item = { date: string; type: string; km: number };

describe("keeping a session through a block's re-plan (docs/decisions/fartlek-block-planner.md)", () => {
  it("keeps every Thursday, re-plans around it, never writes over it, and lets go again", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const get = async <T,>(p: string) => (await app.request(p)).json() as Promise<T>;
    await app.request("/api/settings");
    const ws = weekStartOf("2035-01-10", "monday");
    const thu = (i: number) => addDays(ws, i * 7 + 3);
    const block = db.insert(schema.blocks).values({ userId: 1, kind: "build", name: null, startWeek: ws, weeks: 3 }).returning().get();
    const post = async (b: Record<string, unknown>) => (await app.request("/api/workouts", json(b))).json() as Promise<W>;
    const club = await post({ date: thu(0), type: "intervals", distanceKm: 10 });
    await post({ date: thu(1), type: "easy", distanceKm: 6 });
    await post({ date: addDays(thu(1), -3), type: "strength", durationMin: 45 });

    // Every Thursday: the easy run in week 2 makes way, week 3 gets a copy, the gym session (another kind) stays.
    const res = await (await app.request(`/api/workouts/${club.id}/keep`, json({ keep: "weekly" }, "PUT"))).json() as { copied: number };
    expect(res.copied).toBe(2);
    const all = () => get<{ weeks: { sessions: { workout: W }[]; formPct: number | null }[] }>(`/api/plan?from=${ws}&to=${addDays(ws, 20)}`);
    const sessions = (await all()).weeks.flatMap((w) => w.sessions.map((s) => s.workout));
    const thursdays = sessions.filter((w) => [thu(0), thu(1), thu(2)].includes(w.date));
    expect(thursdays.map((w) => [w.type, w.keep])).toEqual([["intervals", "weekly"], ["intervals", "weekly"], ["intervals", "weekly"]]);
    expect(sessions.some((w) => w.type === "strength")).toBe(true);

    // The re-plan lists the kept sessions apart, puts them in the weeks as they are, and keeps hard sessions off the days next to them.
    type Re = { ok: boolean; suggestion: { weeks: { items: Item[]; lighter: boolean }[] }; replaces: W[]; kept: W[] };
    const re = await get<Re>(`/api/blocks/${block.id}/replan`);
    expect(re.ok).toBe(true);
    expect(re.kept.map((w) => w.date)).toEqual([thu(0), thu(1), thu(2)]);
    expect(re.replaces.some((w) => w.keep)).toBe(false);
    const items = re.suggestion.weeks.flatMap((w) => w.items);
    for (const d of [thu(0), thu(1), thu(2)]) {
      expect(items.filter((it) => it.date === d && it.type !== "strength" && it.type !== "cross")).toEqual([expect.objectContaining({ type: "threshold", km: 10 })]);
      for (const near of [addDays(d, -1), addDays(d, 1)]) expect(items.some((it) => it.date === near && (it.type === "threshold" || it.type === "long"))).toBe(false);
    }

    // Writing it leaves the kept sessions as they were: the same rows, nothing added on their days.
    const w = await app.request(`/api/blocks/${block.id}/replan`, json({ weeks: re.suggestion.weeks.map((x) => x.items), lighter: re.suggestion.weeks.map((x) => x.lighter), replace: re.replaces.map((x) => x.id) }));
    expect(w.status).toBe(200);
    const after = (await all()).weeks.flatMap((x) => x.sessions.map((s) => s.workout));
    for (const k of re.kept) expect(after.filter((x) => x.date === k.date && x.type !== "strength" && x.type !== "cross")).toEqual([expect.objectContaining({ id: k.id, keep: "weekly" })]);

    // Letting go of the first lets go of the copies; they stay as ordinary sessions.
    expect((await app.request(`/api/workouts/${club.id}/keep`, json({ keep: null }, "PUT"))).status).toBe(200);
    const freed = (await all()).weeks.flatMap((x) => x.sessions.map((s) => s.workout)).filter((x) => [thu(0), thu(1), thu(2)].includes(x.date) && x.type === "intervals");
    expect(freed.map((x) => x.keep)).toEqual([null, null, null]);

    // A session outside a block can be kept on its own but not every week; a done or race session can't be kept.
    const loose = await post({ date: addDays(ws, 60), type: "easy", distanceKm: 5 });
    expect((await app.request(`/api/workouts/${loose.id}/keep`, json({ keep: "weekly" }, "PUT"))).status).toBe(400);
    expect((await app.request(`/api/workouts/${loose.id}/keep`, json({ keep: "one" }, "PUT"))).status).toBe(200);
    const race = await post({ date: addDays(ws, 61), type: "race", distanceKm: 10 });
    expect((await app.request(`/api/workouts/${race.id}/keep`, json({ keep: "one" }, "PUT"))).status).toBe(400);
  });

  it("gives each planned week its form the day after it, and none to an empty week", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    const ws = weekStartOf("2035-03-07", "monday");
    await app.request("/api/workouts", json({ date: addDays(ws, 2), type: "easy", distanceKm: 8 }));
    const plan = await (await app.request(`/api/plan?from=${ws}&to=${addDays(ws, 13)}`)).json() as { weeks: { formPct: number | null }[] };
    expect(plan.weeks).toHaveLength(2);
    expect(plan.weeks[1].formPct).toBeNull();
  });
});
