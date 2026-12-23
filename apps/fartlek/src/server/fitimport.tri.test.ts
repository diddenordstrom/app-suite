import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as repo from "./repo";
import { listPowerEfforts } from "./efforts";
import { importFit } from "./fitimport";
import { importAppleWorkouts } from "./appleimport";
import { FIXTURE_START, poolFit, rideFit, triFit } from "./fitfixtures";
import { syncProvider } from "./sync";
import type { Provider, ProviderActivity } from "./providers/types";
import type { TriSport } from "../shared/types";

const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const DAY = "2026-01-05", START_S = FIXTURE_START.getTime() / 1000;
const turn = (db: Db, sports: TriSport[]) => repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), sports });
async function setup(sports: TriSport[] = ["bike", "swim"]) {
  const db = createDb(":memory:"), app = createApp(db, config);
  await app.request("/api/settings"); // signs the dev user in
  turn(db, sports);
  return { db, app };
}
const up = (db: Db, bytes: Uint8Array, fileName = "x.fit") => importFit(db, 1, bytes, { fileName });
const rows = (db: Db) => db.$client.prepare("select id, type_key as k, detail_status as s from activities order by start_time_local, id").all();
const lister = (list: Partial<ProviderActivity>[]): Provider => ({
  name: "garmin", pageSize: 100, wellness: async () => [], detail: async () => { throw new Error("no detail call expected"); },
  activities: async (page) => (page ? [] : list.map((a) => ({ name: "x", distanceM: 100, durationS: 300, avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null, eventType: null, ...a }) as ProviderActivity)),
});

/** A session and nothing more, with a checksum that doesn't match. */
function brokenFit(sport: string): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: FIXTURE_START, serialNumber: 1 } as unknown as M);
  enc.onMesg(Profile.MesgNum.SESSION, { startTime: FIXTURE_START, timestamp: FIXTURE_START, totalTimerTime: 600, sport } as unknown as M);
  const bytes = enc.close();
  bytes[bytes.length - 1]! ^= 0xff;
  return bytes;
}

describe("an uploaded ride or swim", () => {
  it("is a summary while the sport is off, and gets its detail from the same file once it is on", async () => {
    const { db } = await setup([]);
    expect(up(db, rideFit())).toMatchObject({ status: "added", typeKey: "road_biking" });
    expect(rows(db)).toEqual([{ id: `fit:${START_S}`, k: "road_biking", s: "na" }]);
    expect(repo.getFit(db, 1, `fit:${START_S}`)).toBeNull();
    expect(up(db, rideFit())).toMatchObject({ status: "exists" });
    turn(db, ["bike"]);
    expect(up(db, rideFit())).toMatchObject({ status: "detail", id: `fit:${START_S}` });
    expect(repo.getActivity(db, 1, `fit:${START_S}`)).toMatchObject({ hasDetail: true, avgPower: 201, normPower: 201 });
    expect(listPowerEfforts(db, 1, "bike").length).toBeGreaterThan(0);
    expect(up(db, rideFit())).toMatchObject({ status: "exists" });
    expect(rows(db)).toHaveLength(1);
  });

  it("stores a swim's lengths, time swum and pool", async () => {
    const { db } = await setup(["swim"]);
    const { id } = up(db, poolFit());
    expect(repo.getActivity(db, 1, id)).toMatchObject({ durationS: 240, swimS: 180, poolM: 25, typeKey: "lap_swimming" });
    expect(repo.getSwimDetail(db, 1, id)!.lengths).toHaveLength(7);
    expect(repo.getLaps(db, 1, id)).toMatchObject([{ swimS: 100, activeLengths: 4, stroke: "freestyle" }, { swimS: 0, activeLengths: 0 }, { swimS: 80, stroke: "drill" }]);
  });

  it("takes over a hand-logged ride of the day", async () => {
    const { db, app } = await setup();
    await app.request("/api/activities/manual", { method: "POST", body: JSON.stringify({ sport: "bike", date: DAY, durationMin: 60, distanceKm: 20 }), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
    expect(rows(db)).toMatchObject([{ k: "cycling", s: "na" }]);
    up(db, rideFit());
    expect(rows(db)).toEqual([{ id: `fit:${START_S}`, k: "road_biking", s: "done" }]);
  });

  it("a file that can't be read leaves nothing behind", async () => {
    for (const sports of [[], ["bike", "swim"]] as TriSport[][]) {
      const { db } = await setup(sports);
      // The session can be read, so the row could be made, but nothing else and the checksum is wrong.
      for (const sport of ["running", "cycling"]) if (sport === "running" || sports.length) expect(() => up(db, brokenFit(sport)), sport).toThrow(/decode failed/);
      expect(() => up(db, new Uint8Array([1, 2, 3]))).toThrow();
      expect(rows(db)).toEqual([]);
    }
  });

  it("a ride from Apple Health keeps its detail when cycling is on", async () => {
    const w = { type: "Cycling", startMs: START_S * 1000, endMs: (START_S + 600) * 1000, durationS: 600, distanceM: 5000, hr: Array.from({ length: 60 }, (_, i) => [i * 10, 130]) };
    const on = await setup(["bike"]), off = await setup([]);
    expect(importAppleWorkouts(on.db, 1, [w], "shortcut")[0]).toMatchObject({ ok: true, status: "added" });
    expect(importAppleWorkouts(on.db, 1, [w])[0]).toMatchObject({ ok: true, status: "upgraded" });
    expect(rows(on.db)).toMatchObject([{ s: "done" }]);
    importAppleWorkouts(off.db, 1, [w], "shortcut");
    expect(rows(off.db)).toMatchObject([{ s: "na" }]);
  });
});

describe("an uploaded triathlon", () => {
  const LEGS = [[0, "open_water_swimming"], [360, "road_biking"], [1020, "running"]] as const;

  it("is one activity per leg, and none twice", async () => {
    const { db } = await setup();
    expect(up(db, triFit(), "123456789_ACTIVITY.fit")).toEqual({ status: "added", id: `fit:${START_S}`, date: DAY, typeKey: "open_water_swimming", more: 2 });
    expect(rows(db)).toEqual(LEGS.map(([at, k]) => ({ id: `fit:${START_S + at}`, k, s: "done" })));
    expect(LEGS.map(([at]) => repo.getActivity(db, 1, `fit:${START_S + at}`)!.durationS)).toEqual([300, 600, 300]);
    expect(repo.getLaps(db, 1, `fit:${START_S + 1020}`)).toMatchObject([{ cadence: 170 }]);
    expect(repo.getActivity(db, 1, `fit:${START_S + 360}`)).toMatchObject({ avgPower: 220 });
    expect(listPowerEfforts(db, 1, "run")).toEqual([]);
    expect(up(db, triFit())).toMatchObject({ status: "exists", more: 2 });
    expect(rows(db)).toHaveLength(3);
  });

  it("is what it was while both sports are off", async () => {
    const { db } = await setup([]);
    expect(up(db, triFit())).toEqual({ status: "added", id: `fit:${START_S}`, date: DAY, typeKey: "open_water_swimming" });
    expect(rows(db)).toMatchObject([{ s: "na" }]);
  });

  it("the synced race and its legs find the uploaded ones: the whole race takes over none", async () => {
    const { db } = await setup();
    up(db, triFit());
    const legs = LEGS.map(([at, typeKey], i) => ({ id: `garmin:${i + 2}`, typeKey, startTimeLocal: new Date((START_S + 3600 + at) * 1000).toISOString().slice(0, 19).replace("T", " ") }));
    const whole = { id: "garmin:1", typeKey: "multi_sport", startTimeLocal: `${DAY} 07:00:00` };
    for (const list of [[whole, ...legs], [whole, ...legs]]) await syncProvider(db, 1, lister(list), { today: "2026-01-06", wellnessDays: 1 });
    expect(rows(db)).toEqual([{ id: "garmin:1", k: "multi_sport", s: "na" }, { id: "garmin:2", k: "open_water_swimming", s: "done" }, { id: "garmin:3", k: "road_biking", s: "done" }, { id: "garmin:4", k: "running", s: "done" }]);
    expect(up(db, triFit())).toMatchObject({ status: "exists" });
    expect(rows(db)).toHaveLength(4);
  });
});
