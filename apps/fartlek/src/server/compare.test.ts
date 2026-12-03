import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { loadConfig } from "./config";
import { ctxFor, pinToday } from "./analysis";
import { simInputFromUser } from "./compare";
import { addDays } from "../shared/dates";

// The scenario comparison (docs/decisions/fartlek-scenarios.md): the simulator from the runner's own data.
const ORIGIN = "http://localhost:5173";
const TODAY = "2027-01-01"; // a Friday: the plan starts Monday 2027-01-04

async function runner() {
  const db = createDb(":memory:");
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  pinToday(db, () => TODAY);
  const req = (p: string, method = "GET", b?: unknown) => app.request(`/api${p}`, { method, ...(b !== undefined ? { body: JSON.stringify(b) } : {}), headers: { "content-type": "application/json", origin: ORIGIN } });
  const settings = await (await req("/settings")).json() as Record<string, unknown>;
  await req("/settings", "PUT", { ...settings, runDays: [1, 2, 4, 6, 0], longRunDay: 0, gymDays: [1], doubles: "gym", maxHr: 190 });
  await req("/thresholds", "POST", { effectiveDate: "2026-06-01", paceSecPerKm: 290, hr: 165 });
  await req("/thresholds", "POST", { effectiveDate: "2026-11-01", paceSecPerKm: 270, hr: 170 });
  // Ten weeks of four runs, 40 km a week, from Monday 2026-10-19; nothing before.
  let n = 0;
  for (let w = 0; w < 11; w++) {
    for (const [d, km] of [[1, 8], [3, 10], [5, 8], [6, 14]] as const) {
      const date = addDays("2026-10-19", w * 7 + d);
      if (date > TODAY) continue;
      db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run)
        values (1, ?, 'run', 'running', ?, ?, ?, ?, 140, 1)`).run(`a${++n}`, `${date} 07:00:00`, date, km * 1000, km * 330);
    }
  }
  await req("/races", "POST", { name: "Halvmaran", date: "2027-02-27", priority: "B", distanceKm: 21.0975 });
  await req("/races", "POST", { name: "Maran", date: "2027-04-25", priority: "A", distanceKm: 42.195, goalSeconds: 3 * 3600 + 30 * 60, peakKm: 65 });
  await req("/away", "POST", { from: "2026-10-01", to: "2026-10-03", kind: "off" });
  await req("/away", "POST", { from: "2027-02-08", to: "2027-02-14", kind: "easy", runs: 3, label: "semester" });
  const races = await (await req("/races")).json() as { id: number; name: string }[];
  return { db, req, races };
}

describe("simInputFromUser", () => {
  it("builds the simulator's input from the runner's own data", async () => {
    const { db, races } = await runner();
    const input = simInputFromUser(ctxFor(db, 1));
    expect(input.start).toBe("2027-01-04");
    // From the first week with a run; the current week (Dec 28 – Jan 3) holds what was run by Friday.
    expect(input.history).toHaveLength(11);
    expect(input.history).toEqual([...Array(10).fill(40), 18]);
    expect(input).toMatchObject({
      runDays: [0, 2, 4, 6], longRunDay: 0, gymDays: [1], doubles: "gym", maxHr: 190, threshold: { pace: 270, hr: 170 },
      race: { inWeeks: 16, distanceKm: 42.195, goalSeconds: 12600, peakKm: 65, day: 0, priority: "A" },
    });
    // Only the absence that touches the road (the October one is long past).
    expect(input.away).toEqual([expect.objectContaining({ from: "2027-02-08", to: "2027-02-14", kind: "easy", runs: 3 })]);
    const half = races.find((r) => r.name === "Halvmaran")!;
    expect(simInputFromUser(ctxFor(db, 1), half.id).race).toMatchObject({ inWeeks: 8, distanceKm: 21.0975, day: 6, priority: "B" });
    expect(() => simInputFromUser(ctxFor(db, 1), 999)).toThrow(/no such race/);
  });
});

describe("POST /api/scenarios", () => {
  it("checks the input before running anything", async () => {
    const { req } = await runner();
    const post = (b: unknown) => req("/scenarios", "POST", b);
    expect((await post({ changes: [{}, {}, {}, {}, {}] })).status).toBe(400);
    expect((await post({ changes: [{ runDays: [] }] })).status).toBe(400);
    expect((await post({ changes: [{ runDays: [9] }] })).status).toBe(400);
    expect((await post({ changes: [{ peakKm: 5 }] })).status).toBe(400);
    expect((await post({ changes: [{ awayAdd: [{ from: "2027-02-10", to: "2027-02-01", kind: "off" }] }] })).status).toBe(400);
    expect((await post({ raceId: 999, changes: [] })).status).toBe(400);
    const later = await post({ changes: [{ startLater: 20 }] });
    expect(later.status).toBe(400);
    expect((await later.json() as { error: string }).error).toMatch(/^changes\[0\]: race\.inWeeks/);
  });

  it("runs the baseline and each change and sums them up; the runner's own data stays as it was", async () => {
    const { db, req } = await runner();
    const res = await req("/scenarios", "POST", { changes: [{ label: "Fyra veckor senare", startLater: 4 }] });
    expect(res.status).toBe(200);
    const out = await res.json() as {
      start: string; race: { name: string; peakKm: number };
      columns: { change: Record<string, unknown> | null; summary: { weeks: number; kmPerWeek: number[]; totalKm: number; peakWeekKm: number; raceForm: number | null; prediction: { low: number; high: number; goalSeconds: number; tanda: unknown; vickers: number | null } | null } }[];
    };
    expect(out.start).toBe("2027-01-04");
    expect(out.race).toMatchObject({ name: "Maran", peakKm: 65 });
    expect(out.columns.map((c) => c.change)).toEqual([null, { label: "Fyra veckor senare", startLater: 4 }]);
    const [base, later] = out.columns.map((c) => c.summary);
    expect(base.weeks).toBe(16);
    expect(later.weeks).toBe(12);
    expect(base.kmPerWeek).toHaveLength(16);
    expect(base.totalKm).toBeGreaterThan(later.totalKm);
    expect(base.peakWeekKm).toBeLessThanOrEqual(65);
    expect(base.raceForm).not.toBeNull();
    expect(base.prediction).toMatchObject({ goalSeconds: 12600, vickers: null });
    expect(base.prediction!.tanda).not.toBeNull();
    expect(base.prediction!.low).toBeLessThanOrEqual(base.prediction!.high);
    const count = (table: string) => (db.$client.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;
    expect(count("workouts")).toBe(0);
    expect(count("blocks")).toBe(0);
  }, 60_000);

  it("shares the simulator's lock with /api/sim", async () => {
    const { req } = await runner();
    const [a, b] = await Promise.all([
      req("/sim", "POST", { history: [30, 30, 30, 30], weeks: 4, start: "2027-01-04" }),
      req("/scenarios", "POST", { changes: [] }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 429]);
  }, 60_000);
});
