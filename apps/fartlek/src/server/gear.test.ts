import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { syncProvider, syncShoes } from "./sync";
import type { Provider } from "./providers/types";
import * as dict from "../client/i18n/gear";
import * as schema from "./db/schema";
import { addDays } from "../shared/dates";
import type { ActivityGear, GearRow } from "../shared/gear";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const send = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, config);
  await app.request("/api/settings");
  return { db, app };
}

const syncing = (activities: Awaited<ReturnType<Provider["activities"]>>, shoes?: Provider["shoes"]): Provider => ({
  name: "intervals.icu", pageSize: 20,
  activities: async (page) => page ? [] : activities,
  detail: async () => { throw new Error("no detail"); },
  wellness: async () => [],
  shoes,
});
const run = (id: string, start: string, distanceM = 8000) =>
  ({ id, name: "Löpning", typeKey: "running", startTimeLocal: start, distanceM, durationS: 2700, avgHr: 145, maxHr: 160, elevationGain: 20, zoneSecs: null, eventType: "training" });

const shoes = async (app: ReturnType<typeof createApp>) => (await (await app.request("/api/gear")).json()) as GearRow[];
const add = async (app: ReturnType<typeof createApp>, body: Record<string, unknown>) => ((await (await app.request("/api/gear", send({ kind: "shoes", ...body }))).json()) as { id: string }).id;

describe("the runner's own shoes", () => {
  it("adds, edits and deletes a pair, with at most one default", async () => {
    const { app } = await setup();
    expect((await app.request("/api/gear", send({ model: "x" }))).status).toBe(400);
    const a = await add(app, { name: "Daily", amount: 120, limit: 700, defaultFor: ["run"] });
    const b = await add(app, { name: "Race", defaultFor: ["run"] });
    let list = await shoes(app);
    expect(list.find((s) => s.id === a)).toMatchObject({ source: "manual", amount: 120, limit: 700, defaultFor: [] });
    expect(list.find((s) => s.id === b)).toMatchObject({ defaultFor: ["run"], limit: null, amount: 0 });
    expect((await app.request(`/api/gear/${b}`, send({ name: "Race flats", defaultFor: ["run"], retired: true }, "PUT"))).status).toBe(200);
    list = await shoes(app);
    expect(list.find((s) => s.id === b)).toMatchObject({ name: "Race flats", retired: true, defaultFor: [] }); // a retired pair is never the default
    expect((await app.request("/api/gear/manual:nope", send({ name: "x" }, "PUT"))).status).toBe(404);
    expect((await app.request(`/api/gear/${a}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect((await shoes(app)).map((s) => s.id)).toEqual([b]);
  });

  it("counts km as the starting km plus the runs picked, and gives a new run the default pair", async () => {
    const { db, app } = await setup();
    const daily = await add(app, { name: "Daily", amount: 100, defaultFor: ["run"] });
    const other = await add(app, { name: "Other" });
    db.update(schema.shoes).set({ firstUsed: "2026-01-01" }).run(); // these runs are from the past: count from before them
    await syncProvider(db, 1, syncing([run("garmin:1", "2026-11-02 07:00:00", 8000), run("garmin:2", "2026-11-03 07:00:00", 10000)]), { today: "2026-11-04", wellnessDays: 0 });
    let d = await (await app.request("/api/activities/garmin:1")).json() as { gear: ActivityGear };
    expect(d.gear.on.map((g) => g.id)).toEqual([daily]);
    expect(d.gear.options.map((o) => o.id).sort()).toEqual([daily, other].sort());
    expect((await shoes(app)).find((s) => s.id === daily)).toMatchObject({ amount: 118, sessions: 2, lastUsed: "2026-11-03" });

    expect((await app.request("/api/activities/garmin:2/gear", send({ add: other }, "PUT"))).status).toBe(200);
    const list = await shoes(app);
    expect(list.find((s) => s.id === daily)).toMatchObject({ amount: 108, sessions: 1 });
    expect(list.find((s) => s.id === other)).toMatchObject({ amount: 10, sessions: 1 });
    expect((await app.request("/api/activities/garmin:2/gear", send({ remove: other }, "PUT"))).status).toBe(200);
    expect((await shoes(app)).find((s) => s.id === other)).toMatchObject({ amount: 0, sessions: 0 });
    expect((await app.request("/api/activities/garmin:2/gear", send({ add: "garmin:someone-elses" }, "PUT"))).status).toBe(400);

    // A retired pair is no longer offered, except on a run that was done in it, so that run still shows its pair.
    await app.request("/api/activities/garmin:2/gear", send({ add: other }, "PUT"));
    await app.request(`/api/gear/${other}`, send({ name: "Other", retired: true }, "PUT"));
    const opts = async (id: string) => ((await (await app.request(`/api/activities/${id}`)).json()) as typeof d).gear;
    expect((await opts("garmin:1")).options.map((o) => o.id)).toEqual([daily]);
    expect((await opts("garmin:2")).options.map((o) => o.id)).toEqual([daily]);
    expect((await opts("garmin:2")).on.map((o) => o.id)).toEqual([other]);

    // Deleting the pair leaves the run, without a pair.
    await app.request(`/api/gear/${daily}`, { method: "DELETE", headers: { origin: ORIGIN } });
    d = await (await app.request("/api/activities/garmin:1")).json() as typeof d;
    expect(d.gear.on).toEqual([]);
  });

  it("counts the runs from the day the km were given, and again from the day they are changed", async () => {
    const { db, app } = await setup();
    const id = await add(app, { name: "Daily", amount: 300, defaultFor: ["run"] });
    const since = (await shoes(app))[0].since!;
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Before the day the km were given: the number already holds it. From that day on: added.
    await syncProvider(db, 1, syncing([run("garmin:old", `${addDays(since, -3)} 07:00:00`, 10000), run("garmin:new", `${since} 07:00:00`, 6000)]), { today: since, wellnessDays: 0 });
    db.insert(schema.activityShoes).values({ userId: 1, activityId: "garmin:old", shoeId: id }).onConflictDoNothing().run();
    expect((await shoes(app))[0]).toMatchObject({ amount: 306, sessions: 1 });
    // Saving the form with the total shown changes nothing; another total adjusts the starting km to match.
    await app.request(`/api/gear/${id}`, send({ name: "Daily", amount: 306, defaultFor: ["run"] }, "PUT"));
    expect((await shoes(app))[0]).toMatchObject({ amount: 306, sessions: 1 });
    await app.request(`/api/gear/${id}`, send({ name: "Daily", amount: 400, defaultFor: ["run"] }, "PUT"));
    expect((await shoes(app))[0]).toMatchObject({ amount: 400 });
  });

  it("suggests a pair's km from the day it was first used, leaving out today", async () => {
    const { db, app } = await setup();
    const id = await add(app, { name: "Probe" });
    const today = (await shoes(app))[0].since!;
    await syncProvider(db, 1, syncing([
      run("garmin:a", "2026-03-01 07:00:00", 10000), run("garmin:b", "2026-06-01 07:00:00", 5500),
      run("garmin:today", `${today} 07:00:00`, 8000), run("garmin:before", "2026-01-10 07:00:00", 20000),
    ]), { today, wellnessDays: 0 });
    const est = async (from: string) => (await app.request(`/api/gear/estimate?kind=shoes&from=${from}`)).json();
    expect(await est("2026-03-01")).toEqual({ amount: 15.5, sessions: 2, first: "2026-01-10" }); // today's 8 km come on top of the pair, not into the estimate
    expect(await est("2025-12-01")).toMatchObject({ amount: 35.5, sessions: 3, first: "2026-01-10" }); // earlier than Fartlek's first run: a floor
    expect(await est(today)).toMatchObject({ amount: 0, sessions: 0 });
    expect((await app.request("/api/gear/estimate?kind=shoes&from=2099-01-01")).status).toBe(400);
    expect((await app.request("/api/gear/estimate?kind=shoes")).status).toBe(400);
    void id;
  });

  it("is left alone when a sync replaces the pairs a connection gives", async () => {
    const { db, app } = await setup();
    const mine = await add(app, { name: "Mine", amount: 50 });
    const gear = [{ id: "icu:g1", name: "From intervals", model: null, distanceM: 200_000, limitM: null, firstUsed: null, retired: false }];
    await syncShoes(db, 1, syncing([], async () => gear));
    expect((await shoes(app)).map((s) => s.id).sort()).toEqual([mine, "icu:g1"].sort());
    await syncShoes(db, 1, syncing([], async () => []));
    expect((await shoes(app)).map((s) => s.id)).toEqual([mine]); // the pair deleted at the source goes, mine stays
  });

  it("carries the pair over when an uploaded run becomes the synced one", async () => {
    const { db, app } = await setup();
    const daily = await add(app, { name: "Daily", defaultFor: ["run"] });
    db.update(schema.shoes).set({ firstUsed: "2026-01-01" }).run();
    const res = await app.request("/api/activities/manual", send({ date: "2026-11-03", time: "07:00", sport: "run", durationMin: 45, distanceKm: 8 }));
    const { id } = await res.json() as { id: string };
    expect(((await (await app.request(`/api/activities/${id}`)).json()) as { gear: ActivityGear }).gear.on[0].id).toBe(daily);
    await syncProvider(db, 1, syncing([run("garmin:9", "2026-11-03 07:00:00")]), { today: "2026-11-04", wellnessDays: 0 });
    expect(((await (await app.request("/api/activities/garmin:9")).json()) as { gear: ActivityGear }).gear.on[0].id).toBe(daily);
    expect((await shoes(app)).find((s) => s.id === daily)?.sessions).toBe(1);
  });
});

describe("equipment for every sport", () => {
  const TODAY = "2026-11-10";
  const done = (id: string, typeKey: string, date: string, distanceM: number, durationS: number) => ({ ...run(id, `${date} 07:00:00`, distanceM), typeKey, durationS });
  const all = async (app: ReturnType<typeof createApp>) => new Map((await shoes(app)).map((g) => [g.id, g]));
  const on = async (app: ReturnType<typeof createApp>, id: string) => ((await (await app.request(`/api/activities/${id}`)).json()) as { gear: ActivityGear | null }).gear;
  const put = async (app: ReturnType<typeof createApp>, id: string, body: unknown) => (await app.request(`/api/activities/${id}/gear`, send(body, "PUT"))).status;
  /** Every sport on, and things that count from the start of the year, as the sessions here are from the past. */
  async function sporty() {
    const s = await setup();
    await s.app.request("/api/settings", send({ sports: ["bike", "swim", "swimrun"] }, "PUT"));
    const make = async (body: Record<string, unknown>) => { const id = await add(s.app, body); s.db.update(schema.shoes).set({ firstUsed: "2026-01-01" }).run(); return id; };
    const sync = (...a: ReturnType<typeof done>[]) => syncProvider(s.db, 1, syncing(a), { today: TODAY, wellnessDays: 0 });
    return { ...s, make, sync };
  }

  it("counts each kind in its own unit, and gives a new session its sport's defaults", async () => {
    const { app, make, sync } = await sporty();
    const goggles = await make({ kind: "goggles", name: "Goggles", amount: 10, unit: "km", defaultFor: ["swim", "bike"] });
    const bike = await make({ kind: "bike", name: "Road", defaultFor: ["bike"] });
    const suit = await make({ kind: "other", unit: "session", name: "Bag", amount: 4, defaultFor: ["swim"] });
    await sync(done("garmin:s", "lap_swimming", "2026-11-02", 2000, 5400), done("garmin:b", "cycling", "2026-11-03", 40000, 5000), done("garmin:w", "walking", "2026-11-03", 4000, 3000));
    const g = await all(app);
    expect(g.get(goggles)).toMatchObject({ unit: "h", amount: 11.5, defaultFor: ["swim"], sessions: 1 }); // the kind decides the unit and the sports
    expect(g.get(bike)).toMatchObject({ amount: 40, sessions: 1 });
    expect(g.get(suit)).toMatchObject({ amount: 5 });
    expect((await on(app, "garmin:s"))!.on.map((x) => [x.name, x.added])).toEqual([["Goggles", 1.5], ["Bag", 1]]);
    expect(await on(app, "garmin:w")).toBeNull();
    expect(await put(app, "garmin:b", { add: goggles })).toBe(400);
    // A bike is no choice, and nothing is put on a ride, once cycling is off.
    await app.request("/api/settings", send({ sports: [] }, "PUT"));
    await sync(done("garmin:b2", "cycling", "2026-11-04", 10000, 1500));
    expect(await on(app, "garmin:b2")).toBeNull();
    expect((await all(app)).get(bike)).toMatchObject({ amount: 40 });
  });

  it("takes a sport's default from the pair that had it, and only that sport", async () => {
    const { app, make } = await sporty();
    const a = await make({ name: "A", defaultFor: ["run", "swimrun"] }), b = await make({ name: "B", defaultFor: ["swimrun"] });
    const g = await all(app);
    expect([g.get(a)!.defaultFor, g.get(b)!.defaultFor]).toEqual([["run"], ["swimrun"]]);
  });

  it("splits a swimrun: shoes get the legs on foot, goggles the time in the water, the rest the whole", async () => {
    const { db, app, make, sync } = await sporty();
    const pair = await make({ name: "Trail", defaultFor: ["swimrun"] }), goggles = await make({ kind: "goggles", name: "Goggles", defaultFor: ["swimrun"] });
    const suit = await make({ kind: "other", unit: "session", name: "Wetsuit", defaultFor: ["swimrun"] });
    await sync(done("garmin:sr", "swimrun", "2026-11-02", 11000, 7000));
    // Before its legs are read: the shoes take the whole distance, the goggles nothing that is guessed.
    let g = await all(app);
    expect([g.get(pair)!.amount, g.get(goggles)!.amount, g.get(suit)!.amount]).toEqual([11, 0, 1]);
    expect((await on(app, "garmin:sr"))!.on.find((x) => x.id === goggles)).toMatchObject({ added: null, before: false });
    const leg = (sport: string, durationS: number, distanceM: number) => ({ sport, startS: 0, durationS, distanceM, avgHr: null });
    db.update(schema.activities).set({ segments: JSON.stringify([leg("run", 3000, 9000), leg("transition", 60, 0), leg("swim", 3600, 2000)]) }).run();
    g = await all(app);
    expect([g.get(pair)!.amount, g.get(goggles)!.amount, g.get(suit)!.amount]).toEqual([9, 1, 1]);
  });

  it("lets a part follow its bike, and never the other bikes", async () => {
    const { db, app, make, sync } = await sporty();
    const road = await make({ kind: "bike", name: "Road", defaultFor: ["bike"] }), gravel = await make({ kind: "bike", name: "Gravel" });
    const chain = await make({ kind: "other", unit: "km", name: "Chain", amount: 100, limit: 3000, hostId: road, defaultFor: ["bike"] });
    const other = await make({ kind: "other", unit: "km", name: "Chain", hostId: gravel });
    await sync(done("garmin:1", "cycling", "2026-11-02", 50000, 7000), done("garmin:2", "cycling", "2026-11-03", 30000, 4000));
    let g = await all(app);
    expect(g.get(chain)).toMatchObject({ amount: 180, defaultFor: [], hostId: road, limit: 3000 });
    expect((await on(app, "garmin:1"))!.options.map((o) => o.name).sort()).toEqual(["Gravel", "Road"]); // a part is never picked itself
    expect(await put(app, "garmin:1", { add: chain })).toBe(400);

    // The other bike on the ride: its chain comes, the first one goes.
    expect(await put(app, "garmin:2", { remove: road, add: gravel })).toBe(200);
    expect((await on(app, "garmin:2"))!.on.map((x) => [x.name, x.via, x.added])).toEqual([["Gravel", null, 30], ["Chain", gravel, 30]]);
    g = await all(app);
    expect([g.get(chain)!.amount, g.get(other)!.amount]).toEqual([150, 30]);

    // A new chain starts at 0 and the old keeps what it did; rides from before the change stay with the old.
    const res = await app.request(`/api/gear/${chain}/replace`, send({}));
    expect(res.status).toBe(201);
    const next = ((await res.json()) as { id: string }).id;
    db.update(schema.shoes).set({ firstUsed: "2026-11-04" }).where(eq(schema.shoes.id, next)).run();
    await sync(done("garmin:3", "cycling", "2026-11-05", 20000, 3000));
    g = await all(app);
    expect(g.get(chain)).toMatchObject({ amount: 150, retired: true });
    expect(g.get(next)).toMatchObject({ amount: 20, retired: false, limit: 3000, hostId: road });
    await put(app, "garmin:1", { remove: road });
    await put(app, "garmin:1", { add: road });
    expect((await on(app, "garmin:1"))!.on.map((x) => x.id)).toEqual([road]); // neither the retired chain nor the one from later
    expect((await app.request(`/api/gear/${road}/replace`, send({}))).status).toBe(404);

    // Moved to the other bike it follows that one from then on, and keeps what it has.
    await app.request(`/api/gear/${next}`, send({ name: "Chain", amount: 20, hostId: gravel }, "PUT"));
    await sync(done("garmin:4", "cycling", "2026-11-06", 10000, 1500));
    expect((await all(app)).get(next)).toMatchObject({ amount: 20, hostId: gravel });
    // Without its bike a part is a thing of its own.
    await app.request(`/api/gear/${gravel}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect((await all(app)).get(next)).toMatchObject({ amount: 20, hostId: null });
  });

  it("counts today's ride for a part put on today, and refuses a bike that isn't one", async () => {
    const { app } = await sporty();
    const bike = await add(app, { kind: "bike", name: "Road", defaultFor: ["bike"] });
    const today = (await all(app)).get(bike)!.since!;
    await app.request("/api/activities/manual", send({ date: today, sport: "bike", durationMin: 60, distanceKm: 25 }));
    const chain = await add(app, { kind: "other", unit: "km", name: "Chain", amount: 500, hostId: bike });
    expect((await all(app)).get(chain)).toMatchObject({ amount: 525, sessions: 1 });
    expect((await app.request("/api/gear", send({ kind: "other", unit: "km", name: "X", hostId: chain }))).status).toBe(400);
    expect((await app.request("/api/gear", send({ kind: "shoes", name: "X", hostId: bike }))).status).toBe(400);
    expect((await app.request("/api/gear", send({ kind: "kite", name: "X" }))).status).toBe(400);
  });
});

describe("migrations 0062 and 0063", () => {
  it("keep every pair, its runs and the default, now for running", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fartlek-gear-")), old = path.join(dir, "drizzle"), file = path.join(dir, "app.db");
    try {
      fs.cpSync(path.resolve(process.cwd(), "drizzle"), old, { recursive: true });
      const journalFile = path.join(old, "meta", "_journal.json");
      const journal = JSON.parse(fs.readFileSync(journalFile, "utf8")) as { entries: { idx: number }[] };
      fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= 61) }));
      const before = new Database(file);
      migrate(drizzle(before), { migrationsFolder: old });
      before.exec(`insert into users (id, sub, created_at) values (1, 'a', 1);
        insert into shoes (user_id, id, source, name, distance_m, fetched_at, is_default) values (1, 'manual:a', 'manual', 'A', 5000, 1, 1), (1, 'manual:b', 'manual', 'B', 0, 1, 0);
        insert into activity_shoes values (1, 'garmin:1', 'manual:a'), (1, 'garmin:2', 'manual:b');`);
      before.close();
      const db = createDb(file);
      expect(db.select().from(schema.shoes).all().map((s) => [s.id, s.distanceM, s.kind, s.unit, s.defaultSports, s.hostId])).toEqual([["manual:a", 5000, "shoes", "km", "run", null], ["manual:b", 0, "shoes", "km", "", null]]);
      expect(db.select().from(schema.activityShoes).all().map((l) => [l.activityId, l.shoeId, l.via])).toEqual([["garmin:1", "manual:a", null], ["garmin:2", "manual:b", null]]);
      db.$client.close();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

it("has every equipment text in both languages, with the same values in it", () => {
  const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(dict.en) as (keyof typeof dict.en)[]) expect(vars(dict.sv[k]), k).toBe(vars(dict.en[k]));
});
