import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as repo from "./repo";
import { DETAIL_VERSION } from "./sync";
import { ensureEfforts } from "./efforts";
import { addDays, todayIn } from "../shared/dates";
import type { StatsResponse } from "../shared/periodstats";
import type { Stream } from "../shared/types";

/* Pace zones and running power end to end (docs/decisions/fartlek-pace-power-zones.md). */

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
type Db = ReturnType<typeof createDb>;

/** Segments of [seconds, pace s/km, watts or null]; a 5 s stream. */
function addRun(db: Db, id: string, date: string, segs: [number, number, number | null][]) {
  const s: Stream = { t: [], hr: [], speed: [], alt: [], power: [] };
  let x = 0, dist = 0;
  for (const [secs, pace, w] of segs) {
    for (let k = 0; k < secs; k += 5, x += 5) { s.t.push(x); s.hr.push(140); s.speed.push(1000 / pace); s.alt.push(null); s.power!.push(w); dist += (1000 / pace) * 5; }
  }
  if (s.power!.every((v) => v == null)) delete s.power;
  db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run) values (1, ?, 'Run', 'running', ?, ?, ?, ?, 140, 1)`)
    .run(id, `${date} 07:00:00`, date, Math.round(dist), x);
  repo.saveDetail(db, 1, id, { laps: [], stream: s }, DETAIL_VERSION);
}

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, config);
  await app.request("/api/settings");
  const today = todayIn("UTC");
  await app.request("/api/thresholds", json({ effectiveDate: addDays(today, -200), paceSecPerKm: 240, hr: 170 }));
  const stats = async () => (await (await app.request(`/api/stats?from=${addDays(today, -30)}&to=${today}&cmpFrom=${addDays(today, -60)}&cmpTo=${addDays(today, -31)}`)).json()) as StatsResponse;
  return { db, app, today, stats };
}

describe("pace zones", () => {
  it("count time per zone from the threshold pace, sum per period and week, and follow own bounds", async () => {
    const { db, app, today, stats } = await setup();
    // 600 s at 5:30 (zone 1), 300 s at 4:00 (zone 4), 300 s at 3:30 (zone 5), 60 s standing.
    addRun(db, "r:a", addDays(today, -3), [[600, 330, null], [300, 240, null], [300, 210, null], [60, 3000, null]]);
    let s = await stats();
    expect(s.zoneBounds?.pace).toEqual({ bounds: [308, 273, 253, 235], auto: true });
    expect(s.a.paceZoneSecs).toEqual([600, 0, 0, 300, 300]);
    expect(s.a.powerZoneSecs).toBeNull();
    expect(s.runs[0].paceZoneSecs).toEqual([600, 0, 0, 300, 300]);
    expect(s.weeks.some((w) => w.paceZoneSecs?.[0] === 600)).toBe(true);

    // Own bounds recompute the stored row: 5:30 is now zone 3, 4:00 and faster zone 5.
    const cur = await (await app.request("/api/settings")).json();
    const put = await app.request("/api/settings", json({ ...cur, paceZones: [360, 340, 320, 300] }, "PUT"));
    expect(put.status).toBe(200);
    s = await stats();
    expect(s.zoneBounds?.pace?.auto).toBe(false);
    expect(s.a.paceZoneSecs).toEqual([0, 0, 600, 0, 600]);
    // Bounds that don't descend are refused.
    expect((await app.request("/api/settings", json({ ...cur, paceZones: [300, 320, 340, 360] }, "PUT"))).status).toBe(400);
  });
});

describe("running power", () => {
  it("is hidden without power, and extracted with the efforts when a run has it", async () => {
    const { db, app, today } = await setup();
    addRun(db, "r:plain", addDays(today, -4), [[1200, 330, null]]);
    ensureEfforts(db, 1, 10_000);
    expect(await (await app.request("/api/power/summary")).json()).toMatchObject({ runs: 0 });

    // Hard efforts of 3, 5, 8 and 12 minutes at P = 250 + 20000 / t, inside one run.
    const segs: [number, number, number | null][] = [[600, 330, 180]];
    for (const d of [180, 300, 480, 720]) { segs.push([d, 250, Math.round(250 + 20000 / d)], [300, 400, 100]); }
    addRun(db, "r:power", addDays(today, -2), segs);
    ensureEfforts(db, 1, 10_000);
    expect(await (await app.request("/api/power/summary")).json()).toMatchObject({ runs: 1 });
    const act = repo.getActivity(db, 1, "r:power")!;
    expect(act.avgPower).toBeGreaterThan(100);
    expect(act.normPower).toBeGreaterThanOrEqual(act.avgPower!);

    const p = await (await app.request("/api/power")).json() as { cp: { cp: number; source: string; efforts: { activityId: string }[] }; zones: { bounds: number[]; auto: boolean }; best: { allTime: unknown[] } };
    expect(p.cp.source).toBe("auto");
    expect(Math.abs(p.cp.cp - 250)).toBeLessThan(25);
    expect(p.cp.efforts.every((e) => e.activityId === "r:power")).toBe(true);
    expect(p.zones.auto).toBe(true);
    expect(p.best.allTime.length).toBeGreaterThan(3);

    const s = await (await app.request(`/api/stats?from=${addDays(today, -30)}&to=${today}&cmpFrom=${addDays(today, -60)}&cmpTo=${addDays(today, -31)}`)).json() as StatsResponse;
    expect(s.a.powerZoneSecs?.reduce((a, b) => a + b, 0)).toBeGreaterThan(1000);
    expect(s.runs.find((r) => r.id === "r:plain")?.powerZoneSecs).toBeNull();
  });

  it("changes load only when the runner chooses power, and tests and own values are sources", async () => {
    const { db, app, today } = await setup();
    addRun(db, "r:power", addDays(today, -2), [[3600, 330, 200]]);
    ensureEfforts(db, 1, 10_000);
    const load = async () => ((await (await app.request("/api/activities/r%3Apower")).json()) as { metrics: { load: { load: number; method: string } } }).metrics.load;
    const before = await load();
    expect(before.method).toBe("rTSS");

    const cur = await (await app.request("/api/settings")).json() as { power: object };
    // Own critical power 250 W, load on power: 200 W for an hour is (200/250)² × 100 = 64.
    await app.request("/api/settings", json({ ...cur, power: { ...cur.power, source: "manual", manualCp: 250, manualWPrime: 18000 } }, "PUT"));
    expect(await load()).toEqual(before);
    const preview = (await (await app.request("/api/power")).json()) as { cp: { cp: number; wPrimeJ: number }; loadPreview: { pace: { ctl: number }; power: { ctl: number } } };
    expect(preview.cp).toMatchObject({ cp: 250, wPrimeJ: 18000 });
    expect(preview.loadPreview.power.ctl).not.toBe(preview.loadPreview.pace.ctl);
    await app.request("/api/settings", json({ ...cur, power: { ...cur.power, source: "manual", manualCp: 250, loadBasis: "power" } }, "PUT"));
    expect(await load()).toMatchObject({ method: "pTSS", load: 64 });

    // A test is a source of its own.
    const t = await app.request("/api/cp-tests", json({ date: addDays(today, -1), kind: "three_min", avg3minW: 330, last30W: 280 }));
    expect(t.status).toBe(200);
    await app.request("/api/settings", json({ ...cur, power: { ...cur.power, source: "test" } }, "PUT"));
    expect(((await (await app.request("/api/power")).json()) as { cp: { cp: number; source: string } }).cp).toMatchObject({ cp: 280, source: "test" });
    expect((await app.request("/api/cp-tests", json({ date: today, kind: "three_min", avg3minW: 200, last30W: 280 }))).status).toBe(400);
  });
});
