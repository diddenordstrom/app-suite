import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { importFit } from "./fitimport";
import { FIXTURE_START, poolFit, rideFit, triFit } from "./fitfixtures";
import { parseFit } from "./providers/fit";
import type { Provider, ProviderActivity } from "./providers/types";
import { syncProvider } from "./sync";
import { feedEvents } from "./calendar";
import { ensureBikeEfforts, listPowerEfforts } from "./efforts";
import { simInputFromUser } from "./compare";
import { ctxFor } from "./analysis";
import { addDays } from "../shared/dates";
import { spiceOffer } from "./spice";
import { brickFirsts } from "../shared/plannerview";
import { parseSteps, stepsText } from "../shared/steps";
import { swimPaceZones, swimZoneSecs } from "../shared/sportzones";
import type { TriSport } from "../shared/types";

/* Odd files, sources that change and amounts on an edge (docs/decisions/fartlek-triathlon.md). Every file is made up. */

const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
async function setup(sports: TriSport[] = ["bike", "swim"]) {
  const db = createDb(":memory:"), app = createApp(db, config);
  await app.request("/api/settings");
  turn(db, sports);
  const post = (path: string, b: unknown, method = "POST") => app.request(`/api${path}`, { method, body: JSON.stringify(b), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
  return { db, post, get: async <T>(path: string) => (await app.request(`/api${path}`)).json() as Promise<T> };
}
const turn = (db: Db, sports: TriSport[]) => repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), sports });
const at = (s: number) => new Date(FIXTURE_START.getTime() + s * 1000);
function file(messages: [number, Record<string, unknown>][]): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  enc.onMesg(Profile.MesgNum.FILE_ID!, { type: "activity", manufacturer: "development", product: 0, timeCreated: FIXTURE_START, serialNumber: 1 } as unknown as M);
  for (const [num, m] of messages) enc.onMesg(num, m as unknown as M);
  return enc.close();
}
const { LENGTH, SESSION, LAP, RECORD } = Profile.MesgNum as Record<string, number>;

const activity = (id: string, typeKey: string): ProviderActivity => ({ id, name: "x", typeKey, startTimeLocal: "2026-12-19 07:00:00", distanceM: 1000, durationS: 600, avgHr: 140, maxHr: 150, elevationGain: null, zoneSecs: null });
const source = (name: string, list: () => ProviderActivity[], detail: () => Uint8Array, more: Partial<Provider> = {}): Provider =>
  ({ name, pageSize: 1000, activities: async (p) => (p ? [] : list()), detail: async (_id, hint) => parseFit(detail(), 5, { hint }), wellness: async () => [], ...more });
const sync = (db: Db, p: Provider) => syncProvider(db, 1, p, { today: "2026-12-20", wellnessDays: 1 });

describe("odd files", () => {
  const swim = (far: number) => file([
    ...[0, far].map((s): [number, Record<string, unknown>] => [LENGTH, { timestamp: at(s + 30), startTime: at(s), totalElapsedTime: 30, totalTimerTime: 30, lengthType: "active" }]),
    [SESSION, { timestamp: at(60), startTime: at(0), totalElapsedTime: 60, totalTimerTime: 60, totalDistance: 50, sport: "swimming", subSport: "lapSwimming", poolLength: 25 }],
  ]);
  it("a length dated years off, either way, is left out instead of filling the memory", () => {
    for (const years of [1, 36, -20]) {
      const d = parseFit(swim(years * 31_536_000), 5, { hint: { sport: "swim" } });
      expect(d.swim!.lengths).toHaveLength(1);
      expect(d.stream?.t.length ?? 0).toBeLessThan(20);
    }
  });

  it("keeps the lengths when it is the session that has the wrong date", () => {
    const lengths = Array.from({ length: 10 }, (_, k): [number, Record<string, unknown>] => [LENGTH, { timestamp: at(k * 30 + 27), startTime: at(k * 30), totalElapsedTime: 27, totalTimerTime: 27, lengthType: "active" }]);
    const wrong = -31_536_000;
    const d = parseFit(file([...lengths, [SESSION, { timestamp: at(wrong + 300), startTime: at(wrong), totalElapsedTime: 300, totalTimerTime: 300, totalDistance: 250, sport: "swimming", subSport: "lapSwimming", poolLength: 25 }]]), 5, { hint: { sport: "swim" } });
    expect(d.swim).toMatchObject({ swimS: 270 });
    expect(d.stream?.t.length ?? 0).toBeLessThan(100);
  });

  it("keeps every leg of one file, however short", async () => {
    const { db } = await setup();
    const messages: [number, Record<string, unknown>][] = [];
    let s = 0;
    for (const [sport, subSport, d] of [["swimming", "openWater", 100], ["running", "generic", 90], ["swimming", "openWater", 80], ["running", "trail", 600]] as const) {
      for (let k = 0; k < d; k += 5) messages.push([RECORD, { timestamp: at(s + k), heartRate: 150, enhancedSpeed: 2 }]);
      const x = { timestamp: at(s + d), startTime: at(s), totalElapsedTime: d, totalTimerTime: d, totalDistance: d * 2, sport, subSport };
      messages.push([LAP, x], [SESSION, x]);
      s += d;
    }
    const secs = () => db.select({ s: t.activities.durationS }).from(t.activities).all().map((r) => r.s).sort((a, b) => a - b);
    importFit(db, 1, file(messages), { fileName: "x.fit" });
    expect(secs()).toEqual([80, 90, 100, 600]);
    expect(importFit(db, 1, file(messages), { fileName: "x.fit" }).status).toBe("exists");
    expect(secs()).toHaveLength(4);
  });
});

describe("a source or a type that changes", () => {
  it.each(["icu:9", "garmin:1"])("asks Garmin for a ride intervals.icu had no file for (%s)", async (id) => {
    const { db } = await setup(["bike"]);
    const icu = source("intervals.icu", () => [activity(id, "cycling")], () => { throw new Error("no file"); }, { addOnly: true });
    for (let i = 0; i < 4; i++) await sync(db, icu);
    await sync(db, source("garmin", () => [activity("garmin:1", "cycling")], () => rideFit()));
    expect(db.select({ id: t.activities.id, s: t.activities.detailStatus }).from(t.activities).all()).toEqual([{ id: "garmin:1", s: "done" }]);
  });

  it("reads a run retyped to a ride again once cycling is turned on", async () => {
    const { db } = await setup([]);
    let typeKey = "running";
    const garmin = source("garmin", () => [activity("garmin:1", typeKey)], () => rideFit());
    await sync(db, garmin);
    typeKey = "cycling";
    await sync(db, garmin);
    turn(db, ["bike"]);
    await sync(db, garmin);
    const laps = repo.getLaps(db, 1, "garmin:1");
    expect(Math.max(...laps.map((l) => l.cadence!))).toBeLessThan(120);
    expect(laps[0].avgPower).toBeGreaterThan(0);
  });

  it("takes a ride's watts out of the bests when it turns out to be a hike", async () => {
    const { db } = await setup();
    let typeKey = "cycling";
    const garmin = source("garmin", () => [activity("garmin:1", typeKey)], () => rideFit());
    await sync(db, garmin);
    ensureBikeEfforts(db, 1);
    expect(listPowerEfforts(db, 1, "bike").length).toBeGreaterThan(0);
    typeKey = "hiking";
    await sync(db, garmin);
    expect(listPowerEfforts(db, 1, "bike")).toEqual([]);
  });

  it("does so with cycling off too, so they aren't back when it is turned on again", async () => {
    const { db } = await setup(["bike"]);
    let typeKey = "cycling";
    const garmin = source("garmin", () => [activity("garmin:1", typeKey)], () => rideFit());
    await sync(db, garmin);
    ensureBikeEfforts(db, 1);
    turn(db, []);
    typeKey = "hiking";
    await sync(db, garmin);
    turn(db, ["bike"]);
    expect(listPowerEfforts(db, 1, "bike")).toEqual([]);
  });

  it("counts a try only when the file is the trouble, not when the source is down", async () => {
    const { db } = await setup(["bike"]);
    let down: Error | null = Object.assign(new Error("HTTP 503"), { status: 503 }), asked = 0;
    const garmin = source("garmin", () => [activity("garmin:1", "cycling")], () => { asked++; if (down) throw down; return rideFit(); });
    for (let i = 0; i < 5; i++) await sync(db, garmin);
    down = new TypeError("fetch failed");
    await sync(db, garmin);
    down = null;
    await sync(db, garmin);
    expect(asked).toBe(7);
    expect(repo.getActivity(db, 1, "garmin:1")!.hasDetail).toBe(true);
  });

  it("drops the pool and the time swum from a swim that turns out to be a run", async () => {
    const { db } = await setup();
    let typeKey = "lap_swimming";
    const garmin = source("garmin", () => [activity("garmin:1", typeKey)], () => poolFit());
    await sync(db, garmin);
    expect(repo.getActivity(db, 1, "garmin:1")!.swimS).toBeGreaterThan(0);
    typeKey = "running";
    await sync(db, garmin);
    expect(repo.getActivity(db, 1, "garmin:1")).not.toHaveProperty("swimS");
  });
});

describe("amounts on an edge", () => {
  it("steps with only a word for what is judged read back as they were", () => {
    for (const [text, sport] of [["20 min :puls", "bike"], ["10 min easy :puls", "bike"], ["400 m :puls", "swim"], ["8x100 m @css:puls / 20 s rest", "swim"]] as const) {
      const { steps, errors } = parseSteps(text, "metric", sport);
      expect(errors).toEqual([]);
      for (const lang of ["sv", "en"] as const) expect(parseSteps(stepsText(steps!, lang, "metric", sport), "metric", sport)).toEqual({ steps, errors: [] });
    }
    expect(parseSteps("0.4 m easy", "metric", "bike").errors).toHaveLength(1);
  });

  it("a goal that rounds to no minutes is no goal", async () => {
    const { db, post } = await setup();
    await post("/blocks", { kind: "base", name: "x", startWeek: "2027-01-04", weeks: 4, goalSports: { bike: 0.3 } });
    expect(repo.listBlocks(db, 1)[0]).not.toHaveProperty("goalSports");
  });

  it("a length exactly on a bound is in the slower zone", () => {
    const lengths = [{ startS: 0, durationS: 29, active: true, lap: 0, stroke: null, strokes: null }]; // 1:56, a bound at a CSS of 1:54
    expect(swimZoneSecs({ poolM: 25, lengths }, swimPaceZones(114))).toEqual([0, 0, 29, 0, 0]);
  });
});

describe("a brick", () => {
  const plan = async () => {
    const x = await setup(), date = ctxFor(x.db, 1).today;
    const add = async (b: Record<string, unknown>) => (await (await x.post("/workouts", { date, ...b })).json()) as { id: number };
    const ride = await add({ type: "cross", sport: "bike", effort: "long", durationMin: 90 });
    return { ...x, add, date, ride, run: await add({ type: "easy", distanceKm: 5, brickOf: ride.id }) };
  };
  it("offers the ride it already follows, also when another comes later the same day", async () => {
    const { db, add, date, ride, run } = await plan();
    await add({ type: "cross", sport: "bike", effort: "easy", durationMin: 30, slot: "pm" });
    const day = repo.listWorkouts(db, 1, date, date);
    expect(brickFirsts(day.find((w) => w.id === run.id)!, day).map((w) => w.id)).toEqual([ride.id]);
  });
  it("is not named in the calendar while the ride is skipped", async () => {
    const { db, post, ride, run } = await plan();
    const text = () => feedEvents(db, 1, "en", "http://x.test").find((e) => e.uid.startsWith(`workout-${run.id}@`))!.description;
    expect(text()).toMatch(/brick/i);
    await post(`/workouts/${ride.id}`, { status: "skipped" }, "PATCH");
    expect(text()).not.toMatch(/brick/i);
  });
});

it("bike and swim days take no run day in Compare either", async () => {
  const { db } = await setup();
  repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), crossDays: [{ day: 2, min: 60, sport: "bike" }, { day: 3, min: 45, sport: "swim" }, { day: 5, min: 30 }] });
  expect(simInputFromUser(ctxFor(db, 1)).crossDays).toEqual([{ day: 5, min: 30 }]);
});

describe("with every other sport off", () => {
  const ids = (db: Db) => db.select({ id: t.activities.id }).from(t.activities).all().map((r) => r.id);
  it("a session logged by hand as something else is still taken over by the day's swim", async () => {
    const byHand = async (sports: TriSport[]) => {
      const { db } = await setup(sports);
      db.insert(t.activities).values({ userId: 1, id: "manual:1", name: "x", typeKey: "other", isRun: false, date: "2026-12-19", startTimeLocal: "2026-12-19 12:00:00", distanceM: 0, durationS: 2400, detailStatus: "na" }).run();
      await sync(db, source("garmin", () => [activity("garmin:1", "lap_swimming")], () => poolFit()));
      return ids(db);
    };
    expect(await byHand([])).toEqual(["garmin:1"]);
    expect(await byHand(["swim"])).toHaveLength(2);
  });
  it("the file of a race Garmin already listed adds nothing", async () => {
    const { db } = await setup([]);
    const start = importFit(db, 1, triFit(), { fileName: "x.fit" }).id;
    const row = db.select().from(t.activities).all().find((r) => r.id === start)!;
    db.delete(t.activities).run();
    db.insert(t.activities).values({ ...row, id: "garmin:1", typeKey: "multi_sport", isRun: false }).run();
    expect(importFit(db, 1, triFit(), { fileName: "x.fit" }).status).toBe("exists");
    expect(ids(db)).toEqual(["garmin:1"]);
  });
});

it("doesn't offer a road race's pace in the long run when the next goal is a triathlon", async () => {
  const { db } = await setup();
  const today = "2026-11-16", race = (name: string, date: string, kind: "run" | "tri") => db.insert(t.races).values({ userId: 1, name, date, distanceKm: 42.2, goalSeconds: 12600, priority: "A", kind }).run();
  db.insert(t.thresholds).values({ userId: 1, effectiveDate: "2026-01-01", paceSecPerKm: 280 }).run();
  // One of two weeks in a row is an offer week.
  const offers = () => [0, 7].map((n) => {
    const day = addDays(today, n), ctx = { ...ctxFor(db, 1), today: day }, long = { id: 1, type: "long", status: "planned", date: addDays(day, 5), distanceKm: 20, steps: null, blueprint: null };
    return spiceOffer(ctx, { weekStart: day, sessions: [{ workout: long, outcome: "upcoming" }] } as never, false);
  }).filter(Boolean).length;
  race("road", "2027-09-01", "run");
  expect(offers()).toBeGreaterThan(0);
  race("tri", "2027-08-01", "tri");
  expect(offers()).toBe(0);
});
