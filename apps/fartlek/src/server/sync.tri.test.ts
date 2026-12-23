import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as repo from "./repo";
import { BIKE_EFFORTS_VERSION, ensureBikeEfforts, ensureEfforts, listHrEfforts, listPowerEfforts } from "./efforts";
import { ensureBands, rowsOf } from "./bands";
import { openWaterFit, poolFit, rideFit, triFit } from "./fitfixtures";
import { parseFit } from "./providers/fit";
import { createGarminProvider } from "./providers/garmin";
import { createIntervalsProvider } from "./providers/intervalsicu";
import type { FitHint, Provider, ProviderActivity } from "./providers/types";
import { DETAIL_TRIES, DETAIL_VERSION, syncProvider } from "./sync";
import { addDays } from "../shared/dates";
import type { TriSport } from "../shared/types";

const TODAY = "2026-12-20";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);

async function setup(sports: TriSport[] = ["bike", "swim"]) {
  const db = createDb(":memory:"), app = createApp(db, config);
  await app.request("/api/settings"); // signs the dev user in
  turn(db, sports);
  return { db, app };
}
const turn = (db: Db, sports: TriSport[]) => repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), sports });

const act = (n: number, typeKey: string, date: string, o: Partial<ProviderActivity> = {}): ProviderActivity =>
  ({ id: `garmin:${n}`, name: `${typeKey} ${n}`, typeKey, startTimeLocal: `${date} 07:00:00`, distanceM: 1000, durationS: 600, avgHr: 140, maxHr: 150, elevationGain: null, zoneSecs: null, eventType: null, ...o });

interface Fake extends Provider { list: ProviderActivity[]; asked: string[]; hints: (FitHint | null | undefined)[] }
/** A source with these activities; `file` gives the bytes of one, or throws. */
function source(list: ProviderActivity[], file: (id: string, typeKey: string) => Uint8Array = (_, k) => (/swim/.test(k) ? poolFit() : rideFit({ secs: 60 })), name = "garmin"): Fake {
  const p: Fake = {
    name, pageSize: 1000, list, asked: [], hints: [],
    activities: async (page) => (page ? [] : p.list),
    detail: async (id, hint) => { p.asked.push(id); p.hints.push(hint); return parseFit(file(id, p.list.find((a) => a.id === id)!.typeKey), 5, { hint }); },
    wellness: async () => [],
  };
  return p;
}
const sync = (db: Db, p: Provider, today = TODAY) => syncProvider(db, 1, p, { today, wellnessDays: 1 });
const statuses = (db: Db) => Object.fromEntries((db.$client.prepare("select id, detail_status as s, detail_version as v from activities").all() as { id: string; s: string; v: number }[]).map((r) => [r.id, `${r.s} ${r.v}`]));
const count = (db: Db, table: string) => (db.$client.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;

describe("what a sync fetches of rides and swims", () => {
  it("nothing while the sport is off, and each sport on its own", async () => {
    const list = [act(1, "running", TODAY), act(2, "cycling", TODAY), act(3, "lap_swimming", TODAY), act(4, "yoga", TODAY), act(5, "multi_sport", addDays(TODAY, -1))];
    const off = await setup([]), p = source(list);
    expect(await sync(off.db, p)).toMatchObject({ added: 5, details: 1, moreDetails: 0 });
    expect(p.asked).toEqual(["garmin:1"]);
    expect(statuses(off.db)).toEqual({ "garmin:1": "done 1", "garmin:2": "na 0", "garmin:3": "na 0", "garmin:4": "na 0", "garmin:5": "na 0" });
    const swim = await setup(["swim"]), q = source(list);
    await sync(swim.db, q);
    expect(q.asked).toEqual(["garmin:1", "garmin:3"]);
    expect(statuses(swim.db)["garmin:2"]).toBe("na 0");
  });

  it("60 old rides never displace a new run, and new rides and swims go before the old", async () => {
    const { db } = await setup([]);
    const old = Array.from({ length: 60 }, (_, i) => act(100 + i, "cycling", addDays(TODAY, -30 - i)));
    const p = source(old);
    await sync(db, p);
    expect(p.asked).toEqual([]);
    turn(db, ["bike", "swim"]);
    // Two runs come in, one of them older than every ride here, with a new swim and a new ride.
    p.list = [act(1, "lap_swimming", TODAY), act(2, "running", addDays(TODAY, -1)), act(3, "cycling", addDays(TODAY, -2)), ...old, act(4, "running", addDays(TODAY, -300))];
    const res = await sync(db, p);
    expect(p.asked.slice(0, 5)).toEqual(["garmin:2", "garmin:4", "garmin:1", "garmin:3", "garmin:100"]);
    expect(res).toMatchObject({ details: 25, moreDetails: 64 - 25, detailFailed: 0 });
    // The next sync goes on with the history, and again a new run is first.
    p.list = [act(5, "running", TODAY), ...p.list];
    p.asked = [];
    await sync(db, p);
    expect(p.asked).toHaveLength(25);
    expect(p.asked.slice(0, 2)).toEqual(["garmin:5", "garmin:121"]);
    await sync(db, p);
    p.asked = [];
    expect(await sync(db, p)).toMatchObject({ details: 0, moreDetails: 0 });
    expect(p.asked).toEqual([]);
  });

  it("a ride that comes in late goes before the history, whatever its date, and one that failed after those not tried", async () => {
    const { db } = await setup([]), old = Array.from({ length: 30 }, (_, i) => act(100 + i, "cycling", addDays(TODAY, -30 - i)));
    const p = source(old, (id) => { if (id === "garmin:100") throw new Error("HTTP 500"); return rideFit({ secs: 60 }); });
    await sync(db, p);
    turn(db, ["bike"]);
    p.list = [...old, act(1, "cycling", addDays(TODAY, -400))];
    await sync(db, p);
    expect(p.asked.slice(0, 2)).toEqual(["garmin:1", "garmin:100"]);
    p.asked = [];
    await sync(db, p);
    expect(p.asked).toEqual([124, 125, 126, 127, 128, 129, 100].map((n) => `garmin:${n}`));
  });

  it("more new runs than one sync takes leave no room for rides", async () => {
    const { db } = await setup(), p = source([...Array.from({ length: 30 }, (_, i) => act(i, "running", addDays(TODAY, -i))), act(99, "cycling", TODAY)]);
    await sync(db, p);
    expect(p.asked).not.toContain("garmin:99");
    await sync(db, p);
    expect(p.asked.slice(25)).toEqual(["garmin:25", "garmin:26", "garmin:27", "garmin:28", "garmin:29", "garmin:99"]);
  });

  it("keeps the stored detail and stops asking when a sport is turned off again", async () => {
    const { db } = await setup(), p = source([act(1, "cycling", TODAY)], () => { throw new Error("HTTP 500"); });
    await sync(db, p);
    turn(db, []);
    await sync(db, p);
    expect(p.asked).toHaveLength(1);
  });

  it("leaves hand-logged rides and other sources' ids alone", async () => {
    const { db, app } = await setup();
    const r = await app.request("/api/activities/manual", { method: "POST", body: JSON.stringify({ sport: "bike", date: addDays(TODAY, -3), durationMin: 60, distanceKm: 20 }), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const ins = db.$client.prepare("insert into activities (user_id, id, name, type_key, start_time_local, date, is_run, detail_status) values (1, ?, 'x', 'cycling', ?, ?, 0, 'na')");
    ins.run("icu:7", `${addDays(TODAY, -4)} 07:00:00`, addDays(TODAY, -4));
    ins.run("fit:7", `${addDays(TODAY, -5)} 07:00:00`, addDays(TODAY, -5));
    const p = source([]);
    expect(await sync(db, p)).toMatchObject({ details: 0, detailFailed: 0, moreDetails: 0 });
    expect(Object.values(statuses(db))).toEqual(["na 0", "na 0", "na 0"]);
    const icu = source([], () => rideFit({ secs: 60 }), "intervals.icu");
    icu.list = [act(1, "yoga", TODAY)];
    icu.detail = async (id) => { icu.asked.push(id); return { laps: [], stream: null }; };
    await sync(db, icu);
    expect(icu.asked).toEqual(["icu:7"]);
  });
});

describe("a ride's or a swim's detail that fails", () => {
  it("is tried three times at most, after the others, and stops neither the sync nor the runs", async () => {
    const { db } = await setup();
    const p = source([act(1, "cycling", TODAY), act(2, "cycling", addDays(TODAY, -1)), act(3, "running", addDays(TODAY, -2))], (id) => { if (id === "garmin:1") throw new Error("no .fit file in the download"); return rideFit({ secs: 60 }); });
    expect(await sync(db, p)).toMatchObject({ details: 2, detailFailed: 1, wellnessDays: 1 });
    expect(p.asked).toEqual(["garmin:3", "garmin:1", "garmin:2"]);
    p.list = [act(4, "cycling", addDays(TODAY, -3)), ...p.list];
    for (let i = 0; i < 5; i++) await sync(db, p);
    expect(p.asked.slice(3)).toEqual(["garmin:4", "garmin:1", "garmin:1"]);
    expect(p.asked.filter((id) => id === "garmin:1")).toHaveLength(DETAIL_TRIES);
    expect(statuses(db)["garmin:1"]).toBe("failed -3");
  });

  it("succeeds on a later try as if nothing had happened", async () => {
    const { db } = await setup();
    let down = true;
    const p = source([act(1, "lap_swimming", TODAY)], () => { if (down) throw new Error("HTTP 503"); return poolFit(); });
    await sync(db, p);
    down = false;
    await sync(db, p);
    expect(statuses(db)).toEqual({ "garmin:1": `done ${DETAIL_VERSION}` });
    expect(repo.getActivity(db, 1, "garmin:1")).toMatchObject({ swimS: 180, poolM: 25, hasDetail: true });
  });

  it("a save that breaks half-way leaves nothing of it", async () => {
    const { db } = await setup(), p = source([act(1, "cycling", TODAY)]);
    const good = p.detail;
    p.detail = async (id, hint) => { const d = await good(id, hint); return { ...d, laps: [...d.laps, d.laps[0]] }; }; // the same lap twice breaks the key
    expect(await sync(db, p)).toMatchObject({ detailFailed: 1 });
    expect(["laps", "streams", "activity_files"].map((x) => count(db, x))).toEqual([0, 0, 0]);
    p.detail = good;
    await sync(db, p);
    expect(["laps", "streams", "activity_files"].map((x) => count(db, x))).toEqual([2, 1, 1]);
  });
});

describe("what is stored of a ride and a swim", () => {
  it("both sources read the same file the same way", async () => {
    const { db } = await setup();
    const json = (v: unknown) => new Response(JSON.stringify(v));
    const file = async (u: string) => (/activity\/i2\/file|activity\/42$/.test(u) ? new Response(Buffer.from(poolFit())) : null);
    const icu = createIntervalsProvider({ baseUrl: "https://i", apiKey: "k", today: TODAY, dateOf: () => TODAY, fetchFn: (async (u: string) => (await file(u)) ?? json(/activities\?/.test(u)
      ? [{ id: "i2", type: "Swim", start_date_local: `${TODAY}T12:00:00`, moving_time: 170, elapsed_time: 260, icu_recording_time: 240, distance: 150 }, { id: "i3", start_date_local: `${TODAY}T15:00:00`, _note: "stub" }] : [])) as unknown as typeof fetch });
    expect(await sync(db, icu)).toMatchObject({ added: 1, details: 1 });
    expect(repo.getActivity(db, 1, "icu:i2")).toMatchObject({ durationS: 240, swimS: 180, poolM: 25 });
    const garmin = createGarminProvider({ baseUrl: "https://g", apiKey: "k", tokens: { get: () => ({ token: "t", exp: Date.now() + 1e8 }), set: () => {} }, fetchFn: (async (u: string) => file(u)) as unknown as typeof fetch });
    expect((await garmin.detail("garmin:42", { sport: "swim" })).swim).toEqual(repo.getSwimDetail(db, 1, "icu:i2"));
  });

  it("a swim from intervals.icu keeps its old duration while swimming is off", async () => {
    const { db } = await setup([]), p = source([act(1, "lap_swimming", TODAY, { durationS: 170, swimTime: { swumS: 170, wholeS: 240 } })]);
    await sync(db, p);
    expect(repo.getActivity(db, 1, "garmin:1")).toMatchObject({ durationS: 170 });
    expect(repo.getActivity(db, 1, "garmin:1")!.swimS).toBeUndefined();
  });

  it("a ride's watts and heart rate stay out of running's curves, bands and tables; a swim has none", async () => {
    const { db } = await setup();
    await sync(db, source([act(1, "cycling", TODAY), act(2, "running", TODAY, { startTimeLocal: `${TODAY} 12:00:00` }), act(3, "open_water_swimming", TODAY, { startTimeLocal: `${TODAY} 17:00:00` })],
      (_, k) => (k === "cycling" ? rideFit({ watts: () => 250 }) : k === "running" ? rideFit({ watts: () => 300 }) : openWaterFit())));
    expect(ensureEfforts(db, 1)).toBe(0);
    ensureBands(db, 1);
    const before = db.$client.prepare("select * from power_efforts union all select * from hr_efforts").all();
    expect(ensureBikeEfforts(db, 1)).toBe(0);
    expect(new Set(listPowerEfforts(db, 1, "run").map((e) => [e.activityId, e.watts].join(" ")))).toEqual(new Set(["garmin:2 300"]));
    expect(new Set(listPowerEfforts(db, 1, "bike").map((e) => [e.activityId, e.watts].join(" ")))).toEqual(new Set(["garmin:1 250"]));
    expect(new Set(listHrEfforts(db, 1, "run").map((e) => e.activityId))).toEqual(new Set(["garmin:2"]));
    expect(new Set(listHrEfforts(db, 1, "bike").map((e) => e.activityId))).toEqual(new Set(["garmin:1"]));
    // The run's rows are the ones it had, and nothing else has best times or bands.
    expect(db.$client.prepare("select * from power_efforts where sport = 'run' union all select * from hr_efforts where sport = 'run'").all()).toEqual(before);
    expect(db.$client.prepare("select activity_id from best_efforts where activity_id != 'garmin:2' union select activity_id from distance_efforts where activity_id != 'garmin:2'").all()).toEqual([]);
    expect([...rowsOf(db, 1).keys()]).toEqual(["garmin:2"]);
    expect(repo.getActivity(db, 1, "garmin:1")).toMatchObject({ avgPower: 250, normPower: 250 });
    expect(db.$client.prepare("select count(*) as n from power_efforts where activity_id = 'garmin:3'").get()).toEqual({ n: 0 });
    expect(db.$client.prepare("select efforts_version as v from activities where id = 'garmin:1'").get()).toEqual({ v: BIKE_EFFORTS_VERSION });
  });

  it("rides stored earlier get their efforts once cycling is on, and not before", async () => {
    const { db } = await setup([]);
    db.$client.prepare("insert into activities (user_id, id, name, type_key, start_time_local, date, is_run) values (1, 'garmin:1', 'x', 'road_biking', '2026-01-05 07:00:00', '2026-01-05', 0)").run();
    repo.saveDetail(db, 1, "garmin:1", parseFit(rideFit({ watts: () => 1800 })), DETAIL_VERSION);
    expect([ensureBikeEfforts(db, 1), listPowerEfforts(db, 1, "bike").length]).toEqual([0, 0]);
    turn(db, ["bike"]);
    expect(ensureBikeEfforts(db, 1, -1)).toBe(1); // no time left: still waiting
    expect(ensureBikeEfforts(db, 1)).toBe(0);
    expect(listPowerEfforts(db, 1, "bike")[0].watts).toBe(1800);
  });

  it("each leg of a triathlon gets its own part of the file, and the whole race stays a summary", async () => {
    const { db } = await setup();
    const p = source([act(1, "multi_sport", "2026-01-05"), act(2, "open_water_swimming", "2026-01-05"), act(3, "road_biking", "2026-01-05", { startTimeLocal: "2026-01-05 07:06:00" }), act(4, "running", "2026-01-05", { startTimeLocal: "2026-01-05 07:17:00" })], () => triFit());
    expect(await sync(db, p, "2026-01-06")).toMatchObject({ added: 4, details: 3 });
    expect(p.hints[0]).toEqual({ sport: "run", startLocal: "2026-01-05 07:17:00" });
    expect([2, 3, 4].map((n) => repo.getLaps(db, 1, `garmin:${n}`).map((l) => [l.durationS, l.cadence]))).toEqual([[[300, 28]], [[600, 90]], [[300, 170]]]);
    ensureEfforts(db, 1); ensureBikeEfforts(db, 1);
    // Read again from the kept file, which is the whole race: still only the ride's watts, on the ride.
    expect(new Set(listPowerEfforts(db, 1, "bike").map((e) => `${e.activityId} ${e.watts}`))).toEqual(new Set(["garmin:3 220"]));
    expect(listPowerEfforts(db, 1, "run")).toEqual([]);
    expect(statuses(db)["garmin:1"]).toBe("na 0");
  });

  it("an activity whose sport changes at the source is read again as what it is", async () => {
    const { db } = await setup(), p = source([act(1, "running", TODAY)], () => rideFit());
    await sync(db, p);
    ensureEfforts(db, 1);
    expect(repo.getLaps(db, 1, "garmin:1")[0].cadence).toBe(177);
    p.list = [act(1, "cycling", TODAY)];
    await sync(db, p);
    ensureBikeEfforts(db, 1);
    expect(p.asked).toHaveLength(1); // from the kept file
    expect(repo.getLaps(db, 1, "garmin:1")[0].cadence).toBe(88.5);
    expect(listPowerEfforts(db, 1, "run")).toEqual([]);
    expect(count(db, "best_efforts")).toBe(0);
  });

  it("twice makes no copies, and a rename takes the lengths along", async () => {
    const { db } = await setup(), p = source([act(1, "lap_swimming", TODAY)]);
    await sync(db, p); await sync(db, p);
    expect(p.asked).toHaveLength(1);
    expect(["activities", "activity_lengths", "laps", "streams"].map((x) => count(db, x))).toEqual([1, 1, 3, 1]);
    repo.renameActivity(db, 1, "garmin:1", "garmin:2");
    expect(repo.getSwimDetail(db, 1, "garmin:2")!.lengths).toHaveLength(7);
    expect(repo.getActivity(db, 1, "garmin:2")).toMatchObject({ swimS: 180, poolM: 25 });
    expect(repo.getSwimDetail(db, 1, "garmin:1")).toBeNull();
  });
});
