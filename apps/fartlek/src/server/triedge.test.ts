import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { importFit } from "./fitimport";
import { FIXTURE_START, poolFit, rideFit } from "./fitfixtures";
import { parseFit } from "./providers/fit";
import type { Provider, ProviderActivity } from "./providers/types";
import { syncProvider } from "./sync";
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
  it("asks Garmin for a ride intervals.icu had no file for", async () => {
    const { db } = await setup(["bike"]);
    const icu = source("intervals.icu", () => [activity("icu:9", "cycling")], () => { throw new Error("no file"); }, { addOnly: true });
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
