import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { ensureEfforts, EFFORTS_VERSION, listHrEfforts } from "./efforts";
import * as repo from "./repo";
import { DETAIL_VERSION } from "./sync";
import { addDays, todayIn } from "../shared/dates";

/** The reserve on a run's page and the heart-rate curve on Utveckling (docs/decisions/fartlek-reserve-and-hr-curve.md). */
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });

async function setup() {
  const db = createDb(":memory:"), app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  await app.request("/api/settings");
  const today = todayIn("UTC");
  const run = (id: string, daysAgo: number, parts: [number, number, number][]) => {
    const rows = parts.flatMap(([s, v, hr]) => Array<[number, number]>(s / 5).fill([v, hr]));
    const date = addDays(today, -daysAgo);
    db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run)
      values (1, ?, 'Run', 'running', ?, ?, ?, ?, 150, 1)`).run(id, `${date} 07:00:00`, date, rows.reduce((a, r) => a + r[0] * 5, 0), rows.length * 5);
    repo.saveDetail(db, 1, id, { laps: [], stream: { t: rows.map((_, i) => i * 5), speed: rows.map((r) => r[0]), hr: rows.map((r) => r[1]), alt: rows.map(() => null) } }, DETAIL_VERSION);
  };
  const detail = async (id: string) => (await app.request(`/api/activities/${id}`)).json() as Promise<{ reserve: { kind: string; critical: number; full: number; low: { pct: number; t: number } } | null; series: { res: number | null }[] }>;
  return { db, app, today, run, detail };
}

describe("reserve on the run", () => {
  it("is measured against the critical speed on the run's date, and left out on an easy run or without an estimate", async () => {
    const { app, today, run, detail } = await setup();
    run("reps", 1, [[600, 3, 140], ...Array.from({ length: 5 }, (): [number, number, number][] => [[60, 5.5, 175], [60, 2, 160]]).flat(), [300, 3, 145]]);
    run("easy", 2, [[1800, 3, 140]]);
    expect((await detail("easy")).reserve).toBeNull();
    // CS 4 m/s with D′ 200 m, from two trials: 1000 m in 200 s, 3080 m in 720 s.
    const r = await app.request("/api/cs-tests", json({ date: addDays(today, -1), kind: "trials", efforts: [{ distanceM: 1000, durationS: 200 }, { distanceM: 3080, durationS: 720 }] }));
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await detail("reps");
    expect(d.reserve).toMatchObject({ kind: "speed", critical: 4, full: 200 });
    expect(d.reserve!.low.pct).toBeLessThan(55);
    expect(Math.min(...d.series.map((p) => p.res!))).toBeCloseTo(d.reserve!.low.pct, -1);
    const easy = await detail("easy");
    expect(easy.reserve).toBeNull();
    expect(easy.series.every((p) => p.res == null)).toBe(true);
  });
});

describe("heart-rate curve", () => {
  it("is read from stored runs, also ones extracted before it existed, and follows a run that gets a new id", async () => {
    const { db, app, run } = await setup();
    run("a", 3, [[1200, 3, 150], [300, 4, 180], [600, 3, 150]]);
    ensureEfforts(db, 1, 10_000);
    db.$client.exec("delete from hr_efforts");
    db.$client.prepare("update activities set efforts_version = ?").run(EFFORTS_VERSION - 1);
    const trends = await (await app.request("/api/trends?range=3m")).json() as { hrCurve: { recent: { durationS: number; bpm: number; activityId: string }[] } };
    expect(trends.hrCurve.recent.find((e) => e.durationS === 300)).toMatchObject({ bpm: 180, activityId: "a" });
    repo.renameActivity(db, 1, "a", "b");
    expect(new Set(listHrEfforts(db, 1, "run").map((e) => e.activityId))).toEqual(new Set(["b"]));
  });
});
