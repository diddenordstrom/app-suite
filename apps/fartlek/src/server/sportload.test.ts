import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { cpOn, ctxFor, loadOf, loadSeries, loadsWithToday, openToday, pinToday, planLoadOn, runMetrics, sportSeries, stepRefs, zonesGetter } from "./analysis";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { loadDemoData } from "./seed";
import { addDays } from "../shared/dates";
import type { PmcPoint } from "../shared/load";
import type { DemoAthlete } from "./config";
import type { Settings, SportThreshold } from "../shared/types";

vi.setConfig({ testTimeout: 20_000 }); // seeds months of training

/** Thresholds, load and fitness per sport on the server (docs/decisions/fartlek-triathlon.md). */
const TODAY = "2026-11-19";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
async function setup(sports: Settings["sports"] = [], today = TODAY) {
  const db = createDb(":memory:");
  pinToday(db, () => today);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  const settings = await call<Settings>("/settings"), turn = (s: Settings["sports"], o: Partial<Settings> = {}) => call<Settings>("/settings", json({ ...settings, ...o, sports: s }, "PUT"));
  await turn(sports);
  await call("/thresholds", json({ effectiveDate: "2026-01-01", paceSecPerKm: 287, hr: 169 }));
  return { db, call, turn };
}
const act = (db: Db, id: string, typeKey: string, date: string, o: Partial<typeof t.activities.$inferInsert> = {}) =>
  db.insert(t.activities).values({ userId: 1, id, name: id, typeKey, date, startTimeLocal: `${date} 07:00:00`, distanceM: 30_000, durationS: 3600, isRun: typeKey === "running", avgHr: 135, detailStatus: "na", ...o }).run();
const plan = (db: Db, o: Partial<typeof t.workouts.$inferInsert>) => db.insert(t.workouts).values({ userId: 1, date: TODAY, type: "cross", ...o }).returning().get().id;
const load = (db: Db, id: string) => loadOf(ctxFor(db, 1), repo.getActivity(db, 1, id)!);
/** A ride, a swim, a run, a gym session, a walk and yoga, some weeks of them. */
function history(db: Db, weeks = 8) {
  for (let w = 0; w < weeks; w++) {
    const d = (n: number) => addDays(TODAY, -7 * w - n);
    act(db, `b${w}`, "road_biking", d(1), { durationS: 5400, avgPower: 180, normPower: 190 });
    act(db, `s${w}`, "lap_swimming", d(2), { distanceM: 2000, durationS: 3000, swimS: 2500 });
    act(db, `r${w}`, "running", d(3), { distanceM: 10_000 });
    act(db, `g${w}`, "strength_training", d(4), { distanceM: 0 });
    act(db, `w${w}`, "walking", d(5), { distanceM: 5000, avgHr: 95 });
    act(db, `y${w}`, "yoga", d(5), { distanceM: 0, avgHr: 90 });
  }
}

describe("load from the sport's own threshold", () => {
  it("is of the day: a new threshold leaves what was done before it alone", async () => {
    const { db, call } = await setup(["bike", "swim"]);
    act(db, "old", "road_biking", "2026-10-31", { avgPower: 180 }); act(db, "on", "road_biking", "2026-11-01", { avgPower: 180 }); act(db, "new", "road_biking", "2026-11-10", { avgPower: 180 });
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", ftp: 238 }));
    expect(["old", "on", "new"].map((id) => load(db, id).load)).toEqual([57, 57, 57]);
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-11-01", ftp: 245 }));
    expect(["old", "on", "new"].map((id) => load(db, id).load)).toEqual([57, 54, 54]);
  });

  it("counts only while the sport is on, and goes back to heart rate when it is off", async () => {
    const { db, call, turn } = await setup();
    act(db, "b", "road_biking", TODAY, { avgPower: 180 }); act(db, "s", "lap_swimming", TODAY, { distanceM: 2400, durationS: 3120, swimS: 2640 }); act(db, "r", "running", TODAY, { avgPower: 300 });
    const all = () => ["b", "s", "r"].map((id) => load(db, id)), before = all();
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", ftp: 245, hr: 150 })); await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-03-01", css: 114, hr: 150 }));
    expect(all()).toEqual(before);
    await turn(["bike", "swim"]);
    expect(all()).toMatchObject([{ load: 54, method: "pTSS" }, { load: 82, method: "sTSS" }, before[2]]);
    await turn(["swim"]);
    expect(all()).toMatchObject([before[0], { load: 82 }, before[2]]);
    await turn([]);
    expect(all()).toEqual(before);
  });

  it("keeps a ride's watts out of a run judged on power", async () => {
    const { db, turn } = await setup();
    await turn(["bike"], { power: { source: "auto", manualCp: null, manualWPrime: null, zones: null, loadBasis: "power", perKg: false } });
    act(db, "r", "running", TODAY, { avgPower: 280, effortsVersion: 99 }); act(db, "b", "road_biking", TODAY, { avgPower: 250 });
    const put = (activityId: string, sport: "run" | "bike", watts: number) => [180, 360, 720].forEach((durationS, i) => db.insert(t.powerEfforts).values({ userId: 1, activityId, date: TODAY, durationS, watts: watts - i * 12, startS: 0, sport }).run());
    put("r", "run", 320);
    const before = { cp: cpOn(ctxFor(db, 1))(TODAY)!.cp, load: load(db, "r") };
    expect(before.load.method).toBe("pTSS");
    put("b", "bike", 450);
    expect({ cp: cpOn(ctxFor(db, 1))(TODAY)!.cp, load: load(db, "r") }).toEqual(before);
  });
});

describe("a test", () => {
  it("decides the number that is stored, and can't be one that isn't possible", async () => {
    const { call } = await setup(["bike", "swim"]), effectiveDate = "2026-11-01";
    expect(await call<SportThreshold[]>("/thresholds", json({ sport: "bike", effectiveDate, ftp: 300, test: { kind: "ftp20", watts: 258 } }))).toMatchObject([{ ftp: 245 }]);
    expect(await call<SportThreshold[]>("/thresholds", json({ sport: "swim", effectiveDate, test: { kind: "css", t400: 432, t200: 204 } }))).toMatchObject([{ css: 114 }]);
    for (const [t400, t200] of [[204, 432], [400, 204], [408, 204]]) await call("/thresholds", json({ sport: "swim", effectiveDate, css: 114, test: { kind: "css", t400, t200 } }), 400);
  });
});

describe("planned sessions", () => {
  it("project with the sport's threshold, and a run-only plan as before", async () => {
    const { db, call, turn } = await setup();
    plan(db, { sport: "bike", effort: "long", durationMin: 180 });
    expect(loadsWithToday(ctxFor(db, 1)).get(TODAY)!.fatigue).toBeCloseTo(108 * 0.7);
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", ftp: 245 }));
    await turn(["bike"]);
    expect(loadsWithToday(ctxFor(db, 1)).get(TODAY)!.fatigue).toBeCloseTo(156 * 0.7);
    plan(db, { date: addDays(TODAY, 1), sport: "bike", effort: "easy", durationMin: 60 });
    expect(loadSeries(ctxFor(db, 1), 1, addDays(TODAY, 1)).at(-1)!.load).toBe(Math.round(42 * 0.7));
    expect(planLoadOn(ctxFor(db, 1), TODAY)({ type: "easy", status: "planned", distanceKm: 5, durationMin: null, steps: null })).toEqual({ fitness: 29, fatigue: 29 });
  });

  it("stay open until their own sport is done: a walk doesn't close a planned ride", async () => {
    const { db } = await setup();
    const open = () => openToday(ctxFor(db, 1)).map((w) => w.id);
    const ride = plan(db, { sport: "bike", effort: "long", durationMin: 180 });
    act(db, "walk", "walking", TODAY, { distanceM: 3000 });
    expect(open()).toEqual([ride]);
    const swim = plan(db, { sport: "swim", effort: "easy", distanceKm: 1.8 }), any = plan(db, { sport: "row", durationMin: 30 });
    expect(open()).toEqual([ride, swim]); // the walk closes the one that didn't say, as it always has
    act(db, "swim", "lap_swimming", TODAY, { distanceM: 1800 });
    expect(open()).toEqual([ride]);
    act(db, "ride", "road_biking", TODAY);
    expect(open()).toEqual([]);
    expect(any).toBeGreaterThan(0);
  });

  it("close on any other activity when they don't say what they are, as before", async () => {
    const { db } = await setup();
    plan(db, { sport: "bike", durationMin: 60 });
    act(db, "walk", "walking", TODAY);
    expect(openToday(ctxFor(db, 1))).toEqual([]);
  });
});

describe("what steps and zones are read against", () => {
  it("is the sport's own for a ride and a swim, and running's untouched", async () => {
    const { db, call, turn } = await setup();
    const run = JSON.stringify(stepRefs(ctxFor(db, 1), TODAY));
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", ftp: 245, hr: 162 })); await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-03-01", css: 114 }));
    expect(stepRefs(ctxFor(db, 1), TODAY, "bike")).toMatchObject({ ftp: null, thresholdHr: null, zones: null });
    await turn(["bike", "swim"]);
    const ctx = ctxFor(db, 1);
    expect(stepRefs(ctx, TODAY, "bike")).toEqual({ sport: "bike", ftp: 245, css: null, thresholdPace: null, thresholdHr: 162, zones: [130, 144, 154, 165], easyPace: null });
    expect(stepRefs(ctx, TODAY, "swim")).toMatchObject({ sport: "swim", ftp: null, css: 114, thresholdHr: null, zones: null });
    expect([JSON.stringify(stepRefs(ctx, TODAY)), JSON.stringify(stepRefs(ctx, TODAY, "run"))]).toEqual([run, run]);
  });

  it("puts a ride's heart rate in the bike's zones while the bike is on", async () => {
    const { db, call, turn } = await setup();
    const zoneSecs = { zone1: 1, zone2: 2, zone3: 3, zone4: 4, zone5: 5 }, stream = { t: [0, 10], hr: [140, 140], speed: [null, null], alt: [null, null] };
    for (const [id, key] of [["b", "road_biking"], ["r", "running"]]) { act(db, id, key, TODAY, zoneSecs); repo.saveDetail(db, 1, id, { laps: [], stream }, 1); }
    const zones = () => { const ctx = ctxFor(db, 1); return ["b", "r"].map((id) => { const a = repo.getActivity(db, 1, id)!, z = zonesGetter(ctx)(a); expect(runMetrics(ctx, a).zoneSecs).toEqual(z); return z; }); };
    const watch = [1, 2, 3, 4, 5];
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", hr: 162 }));
    await turn([], { sportZones: { bikePower: null, bikeHr: [100, 110, 120, 130], swimPace: null } });
    expect(zones()).toEqual([watch, watch]);
    await turn(["bike"], { sportZones: { bikePower: null, bikeHr: null, swimPace: null } });
    expect(zones()).toEqual([[0, 15, 0, 0, 0], watch]);
    await turn(["bike"], { sportZones: { bikePower: null, bikeHr: [100, 110, 120, 130], swimPace: null } });
    expect(zones()).toEqual([[0, 0, 0, 0, 15], watch]);
  });
});

describe("fitness per sport", () => {
  type Fitness = { days: number; sports: Record<string, PmcPoint[]>; total: PmcPoint[]; running: PmcPoint[] };
  it("counts each sport in full beside running's, which keeps its shares", async () => {
    const { db, call } = await setup(["bike", "swim"]);
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-01-01", ftp: 245 })); await call("/thresholds", json({ sport: "swim", effectiveDate: "2026-01-01", css: 114 }));
    history(db);
    const f = await call<Fitness>("/sports/fitness?days=60"), end = (s: PmcPoint[]) => s.at(-1)!;
    expect(Object.keys(f.sports)).toEqual(["run", "bike", "swim"]);
    expect([f.days, f.total.length, f.sports.bike.length, end(f.total).date]).toEqual([60, 60, 60, TODAY]);
    const day = (s: PmcPoint[], ago: number) => s.find((p) => p.date === addDays(TODAY, -ago))!.load;
    const L = (id: string) => load(db, id);
    expect([day(f.sports.bike, 1), day(f.running, 1), day(f.total, 1)]).toEqual([L("b0").load, Math.round(L("b0").load * 0.7), L("b0").load]);
    expect([day(f.sports.swim, 2), day(f.running, 2), day(f.total, 2)]).toEqual([L("s0").load, Math.round(L("s0").load * 0.7), L("s0").load]);
    expect([day(f.sports.run, 3), day(f.running, 3), day(f.total, 3)]).toEqual([L("r0").load, L("r0").load, L("r0").load]);
    // Gym and the walk are in the total in full; yoga is recovery and in nothing.
    expect([day(f.total, 4), day(f.total, 5)]).toEqual([30, L("w0").load]);
    expect(L("w0").load).toBeGreaterThan(0);
    // Running's fitness: run and gym in full, bike and swim 70 %.
    const only = (ids: string[]) => ids.reduce((sum, k) => sum + Array.from({ length: 8 }, (_, w) => L(`${k}${w}`)).reduce((a, l, w) => a + l.fitness * (1 / 42) * (41 / 42) ** (7 * w + { b: 1, s: 2, r: 3, g: 4, w: 5, y: 5 }[k]!), 0), 0);
    expect(end(f.running).ctl).toBeCloseTo(only(["b", "s", "r", "g", "w", "y"]), 0);
    expect(end(f.total).ctl).toBeGreaterThan(end(f.running).ctl);
  });

  it("leaves the plan's and Dagsform's numbers where they were", async () => {
    const { db, call, turn } = await setup();
    history(db);
    type Home = { readiness: unknown }; type Trends = { load: { series: PmcPoint[] } };
    const read = async () => ({ home: (await call<Home>("/home")).readiness, trends: (await call<Trends>("/trends")).load.series, series: loadSeries(ctxFor(db, 1), 60) });
    const before = await read();
    // Turned on without thresholds: nothing to judge on but heart rate, so not a digit moves.
    await turn(["bike", "swim"]);
    sportSeries(ctxFor(db, 1), 60);
    expect(await read()).toEqual(before);
    // With thresholds the loads change, and running still reads them by its shares, not in full.
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-01-01", ftp: 245 }));
    const ctx = ctxFor(db, 1), after = loadSeries(ctx, 60);
    expect(after.find((p) => p.date === addDays(TODAY, -1))!.load).toBe(Math.round(load(db, "b0").load * 0.7));
    expect(after).not.toEqual(sportSeries(ctx, 60).total);
    expect((await call<Fitness>("/sports/fitness?days=60")).running).toEqual(after);
    expect((await call<Trends>("/trends")).load.series.at(-1)!.ctl).toBe(after.at(-1)!.ctl);
  });

  it("has only running and the total for a runner, and refuses a span out of range", async () => {
    const { db, call } = await setup();
    history(db, 2);
    expect(Object.keys((await call<Fitness>("/sports/fitness")).sports)).toEqual(["run"]);
    for (const d of ["3", "x", "5000"]) await call(`/sports/fitness?days=${d}`, undefined, 400);
  });
});

describe("a sport's page", () => {
  type Page = Record<string, unknown> & { history: SportThreshold[] };
  async function demo(athlete: DemoAthlete) {
    const db = createDb(":memory:");
    pinToday(db, () => "2027-06-10");
    const app = createApp(db, { ...loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), demoAthlete: athlete });
    const get = async <T,>(p: string, status = 200) => { const r = await app.request(`/api${p}`); expect(r.status, p).toBe(status); return r.json() as Promise<T>; };
    await get("/settings");
    await loadDemoData(db, 1, athlete);
    return { db, get };
  }

  it("is the bike's threshold, zones, example and days, as in the mock", async () => {
    const { get } = await demo("tri");
    const p = await get<Page>("/sports/bike");
    expect(p).toMatchObject({
      sport: "bike", on: true, loadFrom: "power", bands: null, threshold: { ftp: 245, hr: 162, effectiveDate: "2027-05-24", test: { kind: "ftp20", watts: 258 } },
      zones: { power: { bounds: [135, 184, 221, 257], auto: true }, hr: { bounds: [130, 144, 154, 165], auto: true }, pace: null },
      example: { key: "tri.load.example.bike", params: { load: 54 } }, days: [{ day: 2, min: 75 }, { day: 4, min: 60 }, { day: 6, min: 180 }],
    });
    expect(p.history.map((h) => h.ftp)).toEqual([245, 238]);
    // A swimmer without CSS: nothing is missing, it goes by heart rate.
    expect(await get("/sports/swim")).toMatchObject({ on: true, threshold: null, history: [], zones: { power: null, pace: null, hr: null }, bands: null, loadFrom: "runHr", example: null, days: [{ day: 1, min: 45 }, { day: 3, min: 55 }, { day: 5, min: 35 }] });
    expect(await (await demo("tri-css")).get("/sports/swim")).toMatchObject({ threshold: { css: 114 }, zones: { pace: { bounds: [131, 122, 116, 112], auto: true } }, bands: { easyFrom: 122, fastUnder: 112 }, loadFrom: "pace" });
    for (const s of ["run", "row"]) await get(`/sports/${s}`, 400);
  });

  it("shows the runner's own zones, and keeps the threshold while the sport is off", async () => {
    const { call, turn } = await setup();
    await call("/thresholds", json({ sport: "bike", effectiveDate: "2026-03-01", ftp: 245 }));
    await turn([], { sportZones: { bikePower: [100, 150, 200, 250], bikeHr: null, swimPace: null } });
    expect(await call("/sports/bike")).toMatchObject({ on: false, threshold: { ftp: 245 }, zones: { power: { bounds: [100, 150, 200, 250], auto: false } } });
  });

  it("draws the bike's power curve and critical power from rides only", async () => {
    const { db, get } = await demo("tri");
    type Curve = { from: string | null; curve: { durationS: number; watts: number; wPerKg: number | null; date: string; activityId: string }[]; cp: { cp: number; wPerKg: number | null } | null };
    const read = () => get<{ rides: number; ftp: number; kg: number; ftpPerKg: number; recent: Curve; allTime: Curve }>("/sports/power-curve");
    const p = await read();
    expect(p).toMatchObject({ ftp: 245, kg: 72.9, ftpPerKg: 3.36, recent: { from: "2027-03-13" }, allTime: { from: null } });
    expect(p.rides).toBeGreaterThan(20);
    const at = (c: Curve, s: number) => c.curve.find((e) => e.durationS === s)!;
    expect(Math.abs(at(p.recent, 1200).watts - 258)).toBeLessThan(2);
    // Per kilo as the rider weighed that day, at the test two and a half weeks ago.
    expect(at(p.recent, 1200).wPerKg).toBe(Math.round((at(p.recent, 1200).watts / 73.4) * 100) / 100);
    expect(p.recent.cp!.cp).toBeGreaterThan(220);
    db.insert(t.powerEfforts).values({ userId: 1, activityId: "run", date: "2027-06-01", durationS: 1200, watts: 500, startS: 0, sport: "run" }).run();
    expect(await read()).toEqual(p);
    // An old best counts all time, not among the recent.
    db.insert(t.powerEfforts).values({ userId: 1, activityId: "old", date: "2026-06-01", durationS: 1200, watts: 280, startS: 0, sport: "bike" }).run();
    const q = await read();
    expect([at(q.recent, 1200).watts, at(q.allTime, 1200).watts]).toEqual([at(p.recent, 1200).watts, 280]);
  });
});
