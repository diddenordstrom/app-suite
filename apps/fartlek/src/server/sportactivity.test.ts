import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import { openWaterFit, poolFit, rideFit, trainerFit } from "./fitfixtures";
import { extractHrEfforts } from "../shared/hrcurve";
import * as repo from "./repo";
import type { ActivityDetail, ActivityRow } from "../client/types";
import type { Settings, Stream } from "../shared/types";

/** The pages of a ride and a swim, and running's own pages beside them (docs/decisions/fartlek-triathlon.md). */
const DAY = "2026-01-05";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
async function setup(sports: Settings["sports"] = ["bike", "swim"]) {
  const db = createDb(":memory:");
  pinToday(db, () => DAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(200); return r.json() as Promise<T>; };
  const settings = await call<Settings>("/settings"), turn = (s: Settings["sports"]) => call("/settings", json({ ...settings, sports: s }, "PUT"));
  await turn(sports);
  const up = async (bytes: Uint8Array) => (await call<{ id: string }>("/activities/upload?file=x.fit", { method: "POST", body: Buffer.from(bytes), headers: { origin: "http://localhost:5173" } })).id;
  const page = (id: string) => call<ActivityDetail>(`/activities/${encodeURIComponent(id)}`);
  return { db, call, turn, up, page };
}
const plan = (db: Db, o: Partial<typeof t.workouts.$inferInsert>) => db.insert(t.workouts).values({ userId: 1, date: DAY, type: "cross", ...o }).returning().get().id;

describe("a ride's page", () => {
  it("has watts, zones and best efforts against the FTP of the day, and the session it filled", async () => {
    const { db, call, up, page } = await setup();
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-01-01", ftp: 245, hr: 162 }));
    const id = plan(db, { sport: "bike", effort: "easy", durationMin: 10 });
    const p = await page(await up(rideFit())), z = p.sport!.ride!;
    expect(p.planned?.workout.id).toBe(id);
    expect(p.sport).toMatchObject({ sport: "bike", threshold: { ftp: 245 }, hr: { from: "own", bounds: [130, 144, 154, 165] }, why: [{ key: "tri.load.bikePower" }] });
    expect(z.power!.bounds).toEqual([135, 184, 221, 257]);
    expect(z.power!.secs[2]).toBeGreaterThan(590);
    expect(z.rpm).toBeGreaterThan(80);
    expect(z.efforts.map((e) => [e.durationS, e.watts, e.best])).toEqual([[60, 201, null], [300, 201, null], [600, 201, null]].slice(0, z.efforts.length));
    expect(p.series.some((s) => s.w != null && s.pace != null)).toBe(true);
    expect(p.laps[0].avgPower).toBe(201);
  });

  it("says nothing about FTP without one, and leaves out what a trainer has no number for", async () => {
    const { up, page } = await setup();
    const p = await page(await up(trainerFit()));
    expect(p.activity.distanceM).toBe(0);
    expect(p.sport).toMatchObject({ threshold: null, ride: { power: null } });
    expect(p.series.every((s) => s.pace == null && s.alt == null)).toBe(true);
  });

  it("is a runner's page while the sport is off: no field more", async () => {
    const { turn, up, page } = await setup();
    const id = await up(rideFit());
    await turn([]);
    const p = await page(id);
    expect([p.sport, p.brick, p.planned]).toEqual([undefined, undefined, null]);
    expect(p.series.some((s) => "w" in s)).toBe(false);
  });

  it("links to the run straight after it, and the run back", async () => {
    const { db, call, up, page } = await setup();
    const id = await up(rideFit()), ride = plan(db, { sport: "bike", effort: "easy", durationMin: 10 }), run = plan(db, { type: "easy", distanceKm: 4, brickOf: ride });
    expect((await page(id)).brick).toMatchObject({ second: false, activity: null, gapMin: null, workout: { id: run } });
    const start = new Date(Date.parse(`${(await page(id)).activity.startTimeLocal.replace(" ", "T")}Z`) + (600 + 180) * 1000).toISOString().slice(0, 19).replace("T", " ");
    db.insert(t.activities).values({ userId: 1, id: "r", name: "Run", typeKey: "running", date: DAY, startTimeLocal: start, distanceM: 4000, durationS: 1400, isRun: true, detailStatus: "na" }).run();
    expect((await page(id)).brick).toMatchObject({ second: false, activity: { id: "r" }, gapMin: 3 });
    expect((await page("r")).brick).toMatchObject({ second: true, activity: { id }, gapMin: 3 });
    // The list: a file still to come is said, and only for a sport that is on.
    db.insert(t.activities).values({ userId: 1, id: "b2", name: "Ride", typeKey: "cycling", date: DAY, startTimeLocal: `${DAY} 20:00:00`, distanceM: 1, durationS: 60, isRun: false, detailStatus: "none" }).run();
    const items = (await call<{ items: ActivityRow[] }>("/activities")).items;
    expect(items.map((a) => [a.id, a.detail])).toEqual([["b2", "pending"], ["r", undefined], [id, undefined]]);
  });
});

describe("a swim's page", () => {
  it("tells swimming from resting and sets from each other", async () => {
    const { call, up, page } = await setup();
    await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-01-01", css: 100 }));
    const p = await page(await up(poolFit())), s = p.sport!.swim!;
    expect([p.activity.durationS, p.activity.swimS, s.poolM, s.lengths.length, s.swolf, s.strokes]).toEqual([240, 180, 25, 6, 35, 10]);
    expect(s.sets.map((x) => [x.metres, x.pace100, x.restS, x.drill, x.hr])).toEqual([[100, 100, 60, false, 130], [50, 160, null, true, 130]]);
    expect(s.bands).toEqual({ easyFrom: 107, fastUnder: 98 });
    expect(s.pace!.secs.reduce((a, b) => a + b, 0)).toBe(180);
  });

  it("judges nothing by pace in open water", async () => {
    const { call, up, page } = await setup();
    await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-01-01", css: 100 }));
    const s = (await page(await up(openWaterFit()))).sport!.swim!;
    expect(s).toMatchObject({ open: true, poolM: null, pace: null, bands: null, lengths: [], swolf: null, strokes: null });
  });
});

describe("running's pages", () => {
  it("don't move by a digit when hard rides come in: power, heart-rate curve, best efforts and the run's own page", async () => {
    const { db, call, up, page } = await setup();
    // A run with watts and a pulse well below the ride's.
    const n = 260, stream: Stream = { t: Array.from({ length: n }, (_, i) => i * 5), hr: Array(n).fill(128), speed: Array(n).fill(3), alt: Array(n).fill(null), cad: Array(n).fill(170), power: Array(n).fill(180) };
    db.insert(t.activities).values({ userId: 1, id: "r", name: "Run", typeKey: "running", date: DAY, startTimeLocal: `${DAY} 18:00:00`, distanceM: 3900, durationS: 1300, avgHr: 128, isRun: true, detailStatus: "none" }).run();
    repo.saveDetail(db, 1, "r", { laps: [], stream }, 1);
    expect(extractHrEfforts(stream).length).toBeGreaterThan(0);
    const read = async () => {
      const { hrCurve, best, vo2max } = await call<{ hrCurve: { allTime: unknown[] }; best: unknown; vo2max: unknown }>("/trends?range=all");
      // The load preview is running fitness, which a ride does feed, by its 70 %.
      const power = { ...(await call<{ runs: number }>("/power")), loadPreview: null };
      return { power, hrCurve, best, vo2max, run: await page("r") };
    };
    const before = await read();
    expect([before.power.runs, before.hrCurve.allTime.length > 0]).toEqual([1, true]);
    await up(rideFit({ watts: () => 420, secs: 1300 }));
    expect(await read()).toEqual(before);
    expect(await call("/sports/power-curve")).toMatchObject({ rides: 1 });
  });
});
