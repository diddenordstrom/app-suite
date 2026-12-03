import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as repo from "./repo";
import { DETAIL_VERSION } from "./sync";
import { ensureEfforts, EFFORTS_VERSION } from "./efforts";
import { addDays, todayIn } from "../shared/dates";
import type { ActivityLoad } from "../shared/load";

/*
 * Grade-adjusted pace on the server: a run's GAP ratio is extracted with its efforts (and re-extracted for runs
 * stored with an older EFFORTS_VERSION, which the startup backfill does), and rTSS and the easy-pace trend read it from
 * the activity row.
 */

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
type Db = ReturnType<typeof createDb>;

/** A run of `secs` at `pace` s/km and `hr` bpm with a 5 s stream; `grade` up for the first half and down for the second (null: no altitude). */
function addRun(db: Db, id: string, date: string, o: { secs: number; pace: number; hr: number; grade: number | null }) {
  const s = { t: [] as number[], hr: [] as number[], speed: [] as number[], alt: [] as (number | null)[] };
  const v = 1000 / o.pace;
  let h = 40;
  for (let x = 0; x <= o.secs; x += 5) {
    if (x > 0 && o.grade != null) h += (x <= o.secs / 2 ? o.grade : -o.grade) * v * 5;
    s.t.push(x); s.hr.push(o.hr); s.speed.push(v); s.alt.push(o.grade == null ? null : h);
  }
  db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run, zone1, zone2, zone3, zone4, zone5)
    values (1, ?, 'Run', 'running', ?, ?, ?, ?, ?, 1, 0, ?, 0, 0, 0)`).run(id, `${date} 07:00:00`, date, Math.round((o.secs / o.pace) * 1000), o.secs, o.hr, o.secs);
  repo.saveDetail(db, 1, id, { laps: [], stream: s }, DETAIL_VERSION);
}

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, config);
  await app.request("/api/settings");
  const today = todayIn("UTC");
  await app.request("/api/thresholds", json({ effectiveDate: addDays(today, -90), paceSecPerKm: 300, hr: 170 }));
  const load = async (id: string) => ((await (await app.request(`/api/activities/${encodeURIComponent(id)}`)).json()) as { metrics: { load: ActivityLoad } }).metrics.load;
  return { db, app, today, load };
}

describe("rTSS on grade-adjusted pace, stored with the efforts", () => {
  it("a hilly run scores higher once its GAP ratio is extracted; a flat run stays as it was", async () => {
    const { db, today, load } = await setup();
    addRun(db, "r:hilly", addDays(today, -2), { secs: 3600, pace: 330, hr: 150, grade: 0.05 });
    addRun(db, "r:flat", addDays(today, -1), { secs: 3600, pace: 330, hr: 150, grade: 0 });
    addRun(db, "r:noalt", today, { secs: 3600, pace: 330, hr: 150, grade: null });
    const before = await load("r:hilly");
    expect(before).toMatchObject({ method: "rTSS" });
    expect(before.gap).toBeUndefined();
    const flatBefore = await load("r:flat");

    expect(ensureEfforts(db, 1, 10_000)).toBe(0);
    const after = await load("r:hilly");
    expect(after).toMatchObject({ method: "rTSS", gap: true });
    expect(after.load).toBeGreaterThan(before.load);
    expect((await load("r:flat")).load).toBe(flatBefore.load);
    expect((await load("r:noalt")).gap).toBeUndefined();
    expect(repo.getActivity(db, 1, "r:noalt")!.gapRatio).toBeNull();
  });

  it("runs extracted with an older version are extracted again, so every stored run gets its ratio", async () => {
    const { db, today } = await setup();
    addRun(db, "r:old", addDays(today, -5), { secs: 1800, pace: 300, hr: 150, grade: 0.04 });
    ensureEfforts(db, 1, 10_000);
    const ratio = repo.getActivity(db, 1, "r:old")!.gapRatio!;
    expect(ratio).toBeGreaterThan(1);
    // As stored before this version: no ratio yet.
    db.$client.prepare("update activities set efforts_version = ?, gap_ratio = null where id = 'r:old'").run(EFFORTS_VERSION - 1);
    expect(repo.getActivity(db, 1, "r:old")!.gapRatio).toBeNull();
    expect(ensureEfforts(db, 1, 10_000)).toBe(0);
    expect(repo.getActivity(db, 1, "r:old")!.gapRatio).toBeCloseTo(ratio, 9);
  });
});

describe("easy pace at easy heart rate on grade-adjusted pace", () => {
  type Easy = { id: string; pace: number; rawPace: number; bandPace: number | null; bandRawPace: number | null };

  it("the trend reads a hilly easy run on GAP, keeps the raw pace beside it, and leaves a flat run as it was", async () => {
    const { db, app, today } = await setup();
    const settings = await (await app.request("/api/settings")).json() as Record<string, unknown>;
    expect((await app.request("/api/settings", json({ ...settings, easyLow: 130, easyHigh: 150 }, "PUT"))).status).toBe(200);
    addRun(db, "e:hilly", addDays(today, -3), { secs: 2400, pace: 360, hr: 140, grade: 0.05 });
    addRun(db, "e:flat", addDays(today, -2), { secs: 2400, pace: 360, hr: 140, grade: 0 });
    addRun(db, "e:noalt", addDays(today, -1), { secs: 2400, pace: 360, hr: 140, grade: null });
    ensureEfforts(db, 1, 10_000);

    const easy = ((await (await app.request("/api/trends?range=3m")).json()) as { easy: Easy[] }).easy;
    const of = (id: string) => easy.find((e) => e.id === id)!;
    // The band pace: up a 5 % hill and down again is worth more than the raw 6:00/km.
    expect(of("e:hilly").bandRawPace).toBeCloseTo(360, 0);
    expect(of("e:hilly").bandPace!).toBeLessThan(of("e:hilly").bandRawPace! - 5);
    // The run's pace (the chart without an easy band) moves the same way, from the stored GAP ratio.
    expect(of("e:hilly").pace).toBeLessThan(of("e:hilly").rawPace - 5);
    for (const id of ["e:flat", "e:noalt"]) {
      expect(of(id).bandPace!).toBeCloseTo(of(id).bandRawPace!, 6);
      expect(of(id).pace).toBeCloseTo(of(id).rawPace, 6);
    }
  });
});
