import { sumCrossByDay } from "../shared/sports";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { cpOn, ctxFor, loadOf, pinToday, withSportWeek, weekSummaries } from "./analysis";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import { listHrEfforts, listPowerEfforts } from "./efforts";
import { exportUserData } from "./export";
import { strFromU8, unzipSync } from "fflate";
import { hrCurveView } from "./performance";
import * as repo from "./repo";
import { extraOf } from "./routes/nextweek";
import { syncProvider } from "./sync";
import { DEFAULT_SETTINGS, type Activity, type Settings, type SportThreshold, type SwimDetail, type Threshold } from "../shared/types";
import type { Provider, ProviderActivity } from "./providers/types";

/** What every part of the three sports rests on: storage, and that running never sees the other two (docs/decisions/fartlek-triathlon.md). */
const TODAY = "2026-11-19", MONDAY = "2026-11-16";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
async function setup() {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  const settings = await call<Settings>("/settings");
  return { db, call, settings };
}
const act = (db: Db, id: string, typeKey: string, date: string, o: Partial<typeof t.activities.$inferInsert> = {}) =>
  db.insert(t.activities).values({ userId: 1, id, name: id, typeKey, date, startTimeLocal: `${date} 07:00:00`, distanceM: 10_000, durationS: 3600, isRun: typeKey === "running", avgHr: 150, detailStatus: "na", ...o }).run();

describe("thresholds per sport", () => {
  it("keeps running's own: a bike or swim row changes no run list, load or answer", async () => {
    const { db, call } = await setup();
    await call("/thresholds", json({ effectiveDate: "2026-10-01", paceSecPerKm: 287, hr: 169 }));
    act(db, "r", "running", TODAY); act(db, "trail", "trail_running", TODAY, { isRun: true });
    const loads = () => repo.listActivities(db, 1).map((a) => loadOf(ctxFor(db, 1), a));
    const before = { list: await call("/thresholds"), loads: loads(), refs: await call("/workouts/step-refs"), home: (await call<{ threshold: unknown }>("/home")).threshold };
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-11-01", ftp: 245, hr: 120 }));
    await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-11-02", css: 114, hr: 110 }));
    expect({ list: await call("/thresholds"), loads: loads(), refs: await call("/workouts/step-refs"), home: (await call<{ threshold: unknown }>("/home")).threshold }).toEqual(before);
    expect(repo.listRunThresholds(db, 1).map((x) => x.hr)).toEqual([169]);
    expect(ctxFor(db, 1).thresholds.map((x) => x.hr)).toEqual([169]);
  });

  it("holds one row per sport and date, with the test it came from", async () => {
    const { call } = await setup(), on = "2026-11-01";
    await call("/thresholds", json({ effectiveDate: on, paceSecPerKm: 287, hr: 169 }));
    const bike = await call<SportThreshold[]>("/thresholds", json({ sport: "bike", effectiveDate: on, ftp: 238 }));
    expect(bike).toMatchObject([{ sport: "bike", ftp: 238, css: null, hr: null, test: null }]);
    expect(await call("/thresholds", json({ sport: "bike", effectiveDate: on, ftp: 245.1, hr: 162, test: { kind: "ftp20", watts: 258 } }))).toMatchObject([{ id: bike[0].id, ftp: 245, hr: 162, test: { kind: "ftp20", watts: 258 } }]);
    await call("/thresholds", json({ sport: "swim", effectiveDate: on, css: 114, test: { kind: "css", t400: 432, t200: 204 } }));
    expect(await call<Threshold[]>("/thresholds")).toEqual([{ id: expect.any(Number), effectiveDate: on, paceSecPerKm: 287, hr: 169 }]);
    expect(await call("/thresholds?sport=swim")).toMatchObject([{ css: 114, test: { kind: "css", t400: 432, t200: 204 } }]);
    // Deleting answers with what is left of the same sport.
    expect(await call(`/thresholds/${bike[0].id}`, json(undefined, "DELETE"))).toEqual([]);
    expect(await call<Threshold[]>("/thresholds")).toHaveLength(1);
    expect(await call<SportThreshold[]>("/thresholds?sport=swim")).toHaveLength(1);
  });

  it("refuses what no rider or swimmer has, and a test of the other sport", async () => {
    const { call } = await setup(), effectiveDate = "2026-11-01";
    for (const b of [{ sport: "bike", ftp: 40 }, { sport: "bike", ftp: 601 }, { sport: "bike", hr: 50 }, { sport: "bike" }, { sport: "bike", css: 114 }, { sport: "swim", css: 49 }, { sport: "swim", css: 301 }, { sport: "swim" }, { sport: "row", hr: 150 },
      { sport: "bike", ftp: 245, test: { kind: "css", t400: 432, t200: 204 } }, { sport: "swim", css: 114, test: { kind: "css", t400: 200, t200: 204 } }, { hr: 90 }, { ftp: 245 }]) await call("/thresholds", json({ effectiveDate, ...b }), 400);
    await call("/thresholds?sport=row", undefined, 400);
  });

  it("gives a sport's thresholds only while the sport is on, and keeps them while it is off", async () => {
    const { db, call, settings } = await setup();
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-11-01", ftp: 245 }));
    expect(ctxFor(db, 1).sportThresholds).toEqual({ bike: [], swim: [] });
    await call("/settings", json({ ...settings, sports: ["bike"] }, "PUT"));
    expect(ctxFor(db, 1).sportThresholds.bike).toMatchObject([{ ftp: 245 }]);
    await call("/settings", json({ ...settings, sports: [] }, "PUT"));
    expect(ctxFor(db, 1).sportThresholds.bike).toEqual([]);
    expect(repo.listSportThresholds(db, 1, "bike")).toHaveLength(1);
  });
});

describe("best efforts per sport", () => {
  it("keeps a ride's watts and heart rate out of running's curve and critical power", async () => {
    const { db } = await setup();
    act(db, "r", "running", "2026-11-10", { effortsVersion: 99, detailStatus: "done" }); act(db, "b", "road_biking", "2026-11-11");
    const put = (activityId: string, date: string, sport: "run" | "bike", watts: number, bpm: number) => [180, 360, 720, 1200].forEach((durationS, i) => {
      db.insert(t.powerEfforts).values({ userId: 1, activityId, date, durationS, watts: watts - i * 12, startS: 0, sport }).run();
      db.insert(t.hrEfforts).values({ userId: 1, activityId, date, durationS, bpm: bpm - i, startS: 0, sport }).run();
    });
    put("r", "2026-11-10", "run", 300, 170);
    const before = { cp: cpOn(ctxFor(db, 1))(TODAY), curve: hrCurveView(ctxFor(db, 1)) };
    expect(before.cp).not.toBeNull();
    put("b", "2026-11-11", "bike", 420, 190);
    expect({ cp: cpOn(ctxFor(db, 1))(TODAY), curve: hrCurveView(ctxFor(db, 1)) }).toEqual(before);
    expect(new Set(listPowerEfforts(db, 1, "run").map((e) => e.activityId))).toEqual(new Set(["r"]));
    expect(new Set(listHrEfforts(db, 1, "run").map((e) => e.activityId))).toEqual(new Set(["r"]));
    expect(listPowerEfforts(db, 1, "bike").map((e) => e.watts)).toEqual([420, 408, 396, 384]);
    expect(listHrEfforts(db, 1, "bike")).toHaveLength(4);
  });
});

describe("settings", () => {
  it("reads other-sport days as they were stored before they had a sport, and several a day", async () => {
    const { db, call, settings } = await setup();
    db.insert(t.userSettings).values({ userId: 1, crossDays: "4:30,6:60" }).run();
    expect(repo.getSettings(db, 1).crossDays).toEqual([{ day: 4, min: 30 }, { day: 6, min: 60 }]);
    const crossDays = [{ day: 2, min: 75, sport: "bike" as const }, { day: 2, min: 30, sport: "swim" as const }, { day: 2, min: 20 }, { day: 3, min: 55, sport: "swim" as const }];
    expect((await call<Settings>("/settings", json({ ...settings, crossDays: [...crossDays].reverse() }, "PUT"))).crossDays).toHaveLength(4);
    await call("/settings", json({ ...settings, crossDays }, "PUT"));
    expect(db.select({ v: t.userSettings.crossDays }).from(t.userSettings).get()!.v).toBe("2:75:bike,2:30:swim,2:20,3:55:swim");
    expect((await call<Settings>("/settings")).crossDays).toEqual(crossDays);
    // The engine looks a day up once, so it gets the day's minutes together, and nobody the same day twice.
    expect(sumCrossByDay(crossDays)).toEqual([{ day: 2, min: 125 }, { day: 3, min: 55 }]);
    // Bike and swim days take no run day, on or off: only the one without a sport is planned around.
    expect(extraOf({ ...DEFAULT_SETTINGS, crossDays })!.cross).toEqual([{ day: 2, min: 20 }]);
    await call("/settings", json({ ...settings, crossDays: [{ day: 2, min: 30, sport: "row" }] }, "PUT"), 400);
  });

  it("keeps what a body leaves out, so a phone with an older client cached doesn't turn a sport off", async () => {
    const { call, settings } = await setup();
    const zones = { bikePower: [135, 184, 221, 257], bikeHr: null, swimPace: [131, 122, 116, 112] };
    await call("/settings", json({ ...settings, sports: ["swim", "bike", "bike"], sportZones: zones, gymDays: [1] }, "PUT"));
    const old = Object.fromEntries(Object.entries(settings).filter(([k]) => k !== "sports" && k !== "sportZones"));
    const after = await call<Settings>("/settings", json({ ...old, weekStart: "sunday" }, "PUT"));
    expect(after).toMatchObject({ sports: ["bike", "swim"], sportZones: zones, weekStart: "sunday", gymDays: [] });
    expect(await call("/settings")).toEqual(after);
    for (const bad of [{ sports: ["row"] }, { sports: "bike" }, { sportZones: { bikePower: [200, 150, 221, 257] } }, { sportZones: { swimPace: [112, 116, 122, 131] } }]) await call("/settings", json({ ...settings, ...bad }, "PUT"), 400);
  });
});

const SWIM: SwimDetail = { poolM: 25, unit: "m", swimS: 50, lengths: [{ startS: 0, durationS: 25, active: true, lap: 0, stroke: "freestyle", strokes: 10 }, { startS: 25, durationS: 20, active: false, lap: 0, stroke: null, strokes: null }, { startS: 45, durationS: 25, active: true, lap: 0, stroke: "drill", strokes: null }] };
describe("a swim's lengths", () => {
  const save = (db: Db, id: string, swim: SwimDetail | null = SWIM) => repo.saveDetail(db, 1, id, { laps: [{ index: 0, distanceM: 50, durationS: 70, avgHr: 130, swimS: 50, activeLengths: 2, stroke: "mixed" }, { index: 1, distanceM: 9000, durationS: 900, avgHr: 150, avgPower: 210, normPower: 220, maxPower: 400 }], stream: null, swim }, 1);

  it("are stored with the laps and the time swum, replaced on a new read, and left out where there are none", async () => {
    const { db } = await setup();
    act(db, "s", "lap_swimming", TODAY); act(db, "r", "running", TODAY);
    expect(repo.getSwimDetail(db, 1, "s")).toBeNull();
    save(db, "s"); save(db, "s");
    expect(repo.getSwimDetail(db, 1, "s")).toEqual(SWIM);
    expect(repo.getActivity(db, 1, "s")).toMatchObject({ swimS: 50, poolM: 25 });
    expect(repo.getLaps(db, 1, "s")).toMatchObject([{ swimS: 50, activeLengths: 2, stroke: "mixed" }, { avgPower: 210, normPower: 220, maxPower: 400 }]);
    expect(repo.getLaps(db, 1, "s")[1]).not.toHaveProperty("swimS");
    save(db, "s", null);
    expect(repo.getSwimDetail(db, 1, "s")).toBeNull();
    for (const k of ["swimS", "poolM"]) expect(repo.getActivity(db, 1, "r")).not.toHaveProperty(k);
  });

  it("follow the activity when it is renamed, exported, deleted or emptied out", async () => {
    const { db } = await setup();
    act(db, "manual:1", "lap_swimming", TODAY); save(db, "manual:1");
    const files = unzipSync(new Uint8Array(exportUserData(db, 1)));
    expect(Object.values(files).some((f) => strFromU8(f).includes("freestyle"))).toBe(true);
    repo.renameActivity(db, 1, "manual:1", "garmin:9");
    expect(repo.getSwimDetail(db, 1, "garmin:9")).toEqual(SWIM);
    expect(repo.getSwimDetail(db, 1, "manual:1")).toBeNull();
    repo.renameActivity(db, 1, "garmin:9", "manual:2");
    repo.deleteManual(db, 1, "manual:2");
    expect(db.select().from(t.activityLengths).all()).toEqual([]);
    act(db, "x", "lap_swimming", TODAY); save(db, "x");
    repo.deleteTrainingData(db, 1);
    expect(db.select().from(t.activityLengths).all()).toEqual([]);
  });
});

describe("a hand-logged activity's watch copy", () => {
  it("is of the same sport: a swim takes over a swim, not the rowing or the ride", async () => {
    const { db } = await setup();
    repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), sports: ["bike", "swim"] });
    act(db, "manual:row", "rowing", TODAY); act(db, "manual:ride", "cycling", TODAY); act(db, "manual:swim", "swimming", TODAY, { startTimeLocal: `${TODAY} 18:00:00` });
    expect(repo.manualTwin(db, 1, TODAY, "lap_swimming", false)?.id).toBe("manual:swim");
    expect(repo.manualTwin(db, 1, TODAY, "road_biking", false)?.id).toBe("manual:ride");
    expect(repo.manualTwin(db, 1, TODAY, "indoor_rowing", false)?.id).toBe("manual:row");
    expect(repo.manualTwin(db, 1, TODAY, "running", true)).toBeNull();
  });
});

describe("planned rides and swims", () => {
  const plan = (db: Db, o: Partial<typeof t.workouts.$inferInsert>) => db.insert(t.workouts).values({ userId: 1, date: MONDAY, type: "cross", ...o }).returning().get();

  it("carry their effort and the brick link; anything else has neither", async () => {
    const { db } = await setup();
    const ride = plan(db, { sport: "bike", effort: "long", durationMin: 180 }), run = plan(db, { type: "easy", distanceKm: 5, brickOf: ride.id }), row = plan(db, { sport: "row", effort: "long" }), bad = plan(db, { sport: "bike", effort: "sprint" });
    expect(repo.toWorkout(ride).effort).toBe("long");
    expect(repo.toWorkout(run)).toMatchObject({ brickOf: ride.id });
    for (const w of [run, row, bad]) expect(repo.toWorkout(w)).not.toHaveProperty("effort");
    expect(repo.toWorkout(ride)).not.toHaveProperty("brickOf");
  });

  it("give the plan and Home time per sport only when the week holds a sport that is on", async () => {
    const { db, call, settings } = await setup();
    plan(db, { sport: "bike", durationMin: 60 }); plan(db, { type: "easy", distanceKm: 8 });
    act(db, "b", "road_biking", MONDAY);
    type W = { weeks: { weekStart: string; sportWeek?: { doneS: number } }[] };
    const plain = await call<W>(`/plan?from=${MONDAY}`), home = await call<{ week: object }>("/home");
    expect(JSON.stringify([plain, home])).not.toContain("sportWeek");
    await call("/settings", json({ ...settings, sports: ["swim"] }, "PUT"));
    expect(JSON.stringify(await call<W>(`/plan?from=${MONDAY}`))).toBe(JSON.stringify(plain));
    await call("/settings", json({ ...settings, sports: ["bike"] }, "PUT"));
    const mixed = await call<W>(`/plan?from=${MONDAY}`);
    expect(mixed.weeks[0].sportWeek).toMatchObject({ doneS: 3600 });
    expect(mixed.weeks.slice(1).every((w) => !("sportWeek" in w))).toBe(true);
    expect((await call<{ week: { sportWeek?: { doneS: number } } }>("/home")).week.sportWeek).toMatchObject({ doneS: 3600 });
    const ctx = ctxFor(db, 1), [w] = weekSummaries(ctx, MONDAY, MONDAY);
    expect(withSportWeek({ ...ctx, settings: { ...ctx.settings, sports: [] } }, w)).toBe(w);
  });
});

describe("blocks and races", () => {
  it("read a goal in minutes and a triathlon's legs, and a runner's rows as before", async () => {
    const { db } = await setup();
    const legs = { swim: { m: 1500, goalS: 1800 }, bike: { m: 40000, goalS: null }, run: { m: 10000, goalS: null }, t1: 120, t2: null };
    const block = { userId: 1, kind: "build", startWeek: MONDAY, weeks: 4 }, race = { userId: 1, name: "A", date: TODAY, distanceKm: 10 };
    db.insert(t.blocks).values([{ ...block, goalKm: 200 }, { ...block, goalMin: 3000 }, { ...block, goalSports: JSON.stringify({ bike: 2520 }) }]).run();
    db.insert(t.races).values([race, { ...race, kind: "tri", legs: JSON.stringify(legs) }]).run();
    const blocks = repo.listBlocks(db, 1), races = repo.listRaces(db, 1);
    expect(blocks.map((b) => [b.goalKm, b.goalMin, b.goalSports])).toEqual([[200, undefined, undefined], [null, 3000, undefined], [null, undefined, { bike: 2520 }]]);
    expect(races[0]).not.toHaveProperty("kind");
    expect(races[1]).toMatchObject({ kind: "tri", legs });
  });
});

describe("a sync", () => {
  it("stores the lengths a provider gives", async () => {
    const { db } = await setup();
    const a: ProviderActivity = { id: "garmin:1", name: "Run", typeKey: "running", startTimeLocal: `${TODAY} 07:00:00`, distanceM: 50, durationS: 70, avgHr: 130, maxHr: 140, elevationGain: null, zoneSecs: null };
    const provider: Provider = { name: "x", pageSize: 10, activities: async (p) => (p ? [] : [a]), detail: async () => ({ laps: [], stream: null, swim: SWIM }), wellness: async () => [] };
    await syncProvider(db, 1, provider, { today: TODAY });
    expect(repo.getSwimDetail(db, 1, "garmin:1")).toEqual(SWIM);
    expect((repo.getActivity(db, 1, "garmin:1") as Activity).swimS).toBe(50);
  });
});
