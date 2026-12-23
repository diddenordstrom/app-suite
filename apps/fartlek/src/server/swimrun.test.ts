import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { importFit } from "./fitimport";
import { listRunSummaries } from "./efforts";
import { FIXTURE_START } from "./fitfixtures";
import { fitLegs, parseFit } from "./providers/fit";
import type { Provider, ProviderActivity } from "./providers/types";
import { syncProvider } from "./sync";
import { swimrunLoad } from "../shared/load";
import { isRunRace } from "../shared/sports";
import { courseTotals, parseCourse } from "../shared/swimrun";
import { parseSteps, stepsText } from "../shared/steps";
import { crossSportOf, triSports, type Activity, type Segment, type SportChoice, type Workout } from "../shared/types";
import type { WeekSummary } from "../shared/compliance";

/* Swimrun and "Mina sporter" (docs/decisions/fartlek-swimrun.md). Every file, threshold and session here is made up. */

const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const TODAY = "2026-12-20";
async function setup(sports: SportChoice[] = ["swim", "swimrun"]) {
  const db = createDb(":memory:"), app = createApp(db, config);
  await app.request("/api/settings");
  turn(db, sports);
  const send = (path: string, b: unknown, method = "POST") => app.request(`/api${path}`, { method, body: JSON.stringify(b), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
  return { db, send, get: async <T>(path: string) => (await app.request(`/api${path}`)).json() as Promise<T> };
}
const turn = (db: Db, sports: SportChoice[]) => repo.saveSettings(db, 1, { ...repo.getSettings(db, 1), sports });

const LEGS: Segment[] = Array.from({ length: 5 }, (_, i): Segment[] => [
  { sport: "run", startS: i * 1140, durationS: 600, distanceM: 2000, avgHr: null },
  { sport: "swim", startS: i * 1140 + 600, durationS: 480, distanceM: 400, avgHr: null },
  { sport: "transition", startS: i * 1140 + 1080, durationS: 60, distanceM: 0, avgHr: null },
]).flat();
const RUN_THRESHOLD = { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 240, hr: null };
const CSS = { sport: "swim" as const, css: 100, ftp: null, hr: null, effectiveDate: "2026-01-01", id: 1, test: null };

const row = (id: string, typeKey: string, o: Partial<typeof t.activities.$inferInsert> = {}): typeof t.activities.$inferInsert =>
  ({ userId: 1, id, name: id, typeKey, startTimeLocal: "2026-12-16 07:00:00", date: "2026-12-16", distanceM: 12000, durationS: 5700, avgHr: 140, isRun: false, detailStatus: "done", ...o });
const add = (db: Db, ...rows: (typeof t.activities.$inferInsert)[]) => db.insert(t.activities).values(rows).run();
const swimrunRow = (o: Partial<typeof t.activities.$inferInsert> = {}) => row("garmin:1", "swimrun", { segments: JSON.stringify(LEGS), ...o });
type Plan = { weeks: (WeekSummary & { sessions: { workout: Workout; activity: Activity | null }[] })[] };
const week = async (s: Awaited<ReturnType<typeof setup>>) => (await s.get<Plan>("/plan?from=2026-12-14&to=2026-12-20")).weeks[0];

describe("a swimrun's load, leg by leg", () => {
  it("the worked example: 5 × (2 km run + 400 m swim)", () => {
    // Run leg: 300 s/km against a threshold of 240 → IF 0.8; 600 s × 0.8² / 3600 × 100 = 10.67 → 11.
    // Swim leg, no heart rate: 120 s/100 m against CSS 100 → IF 0.833; 480 s × 0.833³ / 3600 × 100 = 7.72 → 8.
    // The change overs count nothing. Fitness takes running whole and swimming at 0.7: 55 + 0.7 × 40 = 83.
    const l = swimrunLoad(LEGS, RUN_THRESHOLD, CSS);
    expect(l.legs.slice(0, 3)).toEqual([11, 8, 0]);
    expect(l).toMatchObject({ run: 55, swim: 40, load: 95, fitness: 83, estimated: true });
  });

  it("a leg of no time or no distance, and times that are nonsense, never make the load infinite", () => {
    const odd: Segment[] = [
      { sport: "run", startS: 0, durationS: 0, distanceM: 2000, avgHr: null },
      { sport: "swim", startS: 0, durationS: 480, distanceM: 0, avgHr: null },
      { sport: "run", startS: 0, durationS: 600, distanceM: 0, avgHr: null },
    ];
    const l = swimrunLoad(odd, RUN_THRESHOLD, CSS);
    for (const n of [l.load, l.run, l.swim, l.fitness, l.fatigue, ...l.legs]) expect(Number.isFinite(n)).toBe(true);
    expect(l.load).toBeLessThan(100);
  });

  it("is what the activity costs, in each sport's own curve", async () => {
    const s = await setup();
    add(s.db, swimrunRow());
    const d = await s.get<{ metrics: { load: { load: number; method: string } }; swimrun: { load: { run: number; swim: number } } }>("/activities/garmin:1");
    expect(d.metrics.load.method).toBe("parts");
    expect(d.metrics.load.load).toBe(d.swimrun.load.run + d.swimrun.load.swim);
  });

  it("swim picked and swimrun not: it counts as before, and as no swim", async () => {
    const s = await setup(["swim"]);
    add(s.db, swimrunRow());
    type Page = { activity: Activity; metrics: { load: { load: number; method: string; sport: string } }; swimrun?: unknown; sport?: unknown };
    const d = await s.get<Page>("/activities/garmin:1");
    // As the same activity counts for a runner who has picked nothing.
    const none = await setup([]);
    add(none.db, swimrunRow({ segments: null }));
    expect(d.metrics.load).toEqual((await none.get<Page>("/activities/garmin:1")).metrics.load);
    expect(d.metrics.load).toMatchObject({ sport: "other" });
    expect(d.metrics.load.method).not.toBe("parts");
    expect(d.activity.segments).toBeUndefined();
    expect(d.swimrun).toBeUndefined();
    expect(d.sport).toBeUndefined();
  });
});

describe("a swimrun is not a run, a swim or a triathlon", () => {
  it("its own sport, not swimming, so it never fills a planned swim or run", async () => {
    expect(crossSportOf("swimrun")).toBe("swimrun");
    expect(crossSportOf("swim_run")).toBe("swimrun");
    for (const sports of [["swim", "swimrun"], ["swim"]] as SportChoice[][]) {
      const s = await setup(sports);
      await s.send("/workouts", { date: "2026-12-16", type: "cross", sport: "swim", distanceKm: 2 });
      await s.send("/workouts", { date: "2026-12-16", type: "easy", distanceKm: 10 });
      add(s.db, swimrunRow());
      expect((await week(s)).sessions.map((x) => x.activity)).toEqual([null, null]);
    }
  });

  it("fills a planned swimrun", async () => {
    const s = await setup();
    await s.send("/workouts", { date: "2026-12-16", type: "cross", sport: "swimrun" });
    add(s.db, swimrunRow());
    expect((await week(s)).sessions[0].activity?.id).toBe("garmin:1");
  });

  it("its race is no run race: no prediction, no pace and no bests read it", async () => {
    const s = await setup();
    await s.send("/races", { name: "Made-up swimrun", date: "2027-03-01", kind: "swimrun", course: parseCourse("5 x (2 km run + 400 m swim)").course, priority: "A" });
    const [race] = repo.listRaces(s.db, 1);
    expect(race).toMatchObject({ kind: "swimrun", distanceKm: 12, peakKm: null });
    expect(isRunRace(race)).toBe(false);
    const p = await s.get<{ races?: unknown[] }>("/races/predictions");
    expect(JSON.stringify(p)).not.toContain("Made-up swimrun");
  });

  it("a long one is not the longest run, gives no best and moves no pace, but its run km are run", async () => {
    const s = await setup();
    add(s.db, swimrunRow({ distanceM: 60_000, durationS: 20_000 }));
    expect(listRunSummaries(s.db, 1)).toEqual([]);
    expect(await s.get<unknown[]>("/thresholds")).toEqual([]);
    const efforts = s.db.$client.prepare("select count(*) as n from distance_efforts").get() as { n: number };
    expect(efforts.n).toBe(0);
    expect((await week(s)).actualKm).toBe(10);
  });

  it("run km are counted once when the source lists both the whole and its legs", async () => {
    const s = await setup();
    const part = (id: string, typeKey: string, time: string, distanceM: number) => row(id, typeKey, { startTimeLocal: `2026-12-16 ${time}`, durationS: 600, distanceM, isRun: typeKey === "running", segments: null });
    add(s.db, swimrunRow(), part("garmin:2", "running", "07:00:00", 2000), part("garmin:3", "open_water_swimming", "07:10:00", 400));
    expect(repo.listActivities(s.db, 1).map((a) => a.id)).toEqual(["garmin:1"]);
    expect((await week(s)).actualKm).toBe(10);
  });
});

describe("Mina sporter", () => {
  it("a choice brings what it needs, and only bike and swim have a threshold of their own", async () => {
    const s = await setup([]);
    const put = async (sports: string[]) => ((await (await s.send("/settings", { sports }, "PUT")).json()) as { sports: string[] }).sports;
    expect(await put(["swimrun"])).toEqual(["swim", "swimrun"]);
    expect(await put(["tri"])).toEqual(["bike", "swim", "tri"]);
    expect(triSports(["bike", "swim", "swimrun", "tri"])).toEqual(["bike", "swim"]);
    expect((await s.send("/settings", { sports: ["duathlon"] }, "PUT")).status).toBe(400);
  });

  it("an empty choice stays empty, and turning swimrun off removes nothing", async () => {
    const s = await setup();
    await s.send("/workouts", { date: "2026-12-16", type: "cross", sport: "swimrun", course: parseCourse("2 km run + 400 m swim").course });
    turn(s.db, []);
    const [w] = repo.listWorkouts(s.db, 1, "2026-12-16", "2026-12-16");
    expect(w.sport).toBe("swimrun");
    expect(courseTotals(w.course)).toMatchObject({ runM: 2000, swimM: 400 });
  });

  it("old settings, steps and triathlon races read as before", async () => {
    const s = await setup([]);
    s.db.$client.prepare("update user_settings set sports = ?").run("bike,swim");
    expect(repo.getSettings(s.db, 1).sports).toEqual(["bike", "swim"]);
    const text = "4 x 1 km tröskel, vila 90 s";
    const steps = parseSteps(text, "metric").steps!;
    expect(parseSteps(stepsText(steps, "sv", "metric"), "metric").steps).toEqual(steps);
    const legs = { swim: { m: 1500, goalS: null }, bike: { m: 40000, goalS: null }, run: { m: 10000, goalS: null }, t1: null, t2: null };
    s.db.insert(t.races).values({ userId: 1, name: "Old", date: "2027-05-01", distanceKm: 51.5, priority: "A", kind: "tri", legs: JSON.stringify(legs) }).run();
    expect(repo.listRaces(s.db, 1)[0]).toMatchObject({ kind: "tri", legs, distanceKm: 51.5 });
  });
});

/* ---------- Files from the watch. Made up: no real swimrun file has been seen. ---------- */

const at = (s: number) => new Date(FIXTURE_START.getTime() + s * 1000);
const { SESSION, LAP } = Profile.MesgNum as Record<string, number>;
function file(messages: [number, Record<string, unknown>][]): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  enc.onMesg(Profile.MesgNum.FILE_ID!, { type: "activity", manufacturer: "development", product: 0, timeCreated: FIXTURE_START, serialNumber: 1 } as unknown as M);
  for (const [num, m] of messages) enc.onMesg(num, m as unknown as M);
  return enc.close();
}
const part = (num: number, s: number, secs: number, metres: number, sport: string, subSport = "generic"): [number, Record<string, unknown>] =>
  [num, { timestamp: at(s + secs), startTime: at(s), totalElapsedTime: secs, totalTimerTime: secs, totalDistance: metres, sport, subSport }];
/** Two laps of 2 km run and 400 m swim, a minute to change over after each swim. */
const PARTS: [number, number, number, string, string?][] = [
  [0, 600, 2000, "running"], [600, 480, 400, "swimming", "openWater"], [1080, 60, 0, "transition"],
  [1140, 600, 2000, "running"], [1740, 480, 400, "swimming", "openWater"],
];
const manySessions = () => file(PARTS.map(([s, secs, m, sport, sub]) => part(SESSION, s, secs, m, sport, sub)));
const oneSession = (laps = PARTS) => file([
  ...laps.map(([s, secs, m, sport, sub]) => part(LAP, s, secs, m, sport, sub)),
  part(SESSION, 0, 2220, 4800, "running", "swimRun"),
]);
const read = (bytes: Uint8Array) => parseFit(bytes, 5, { hint: { swimrun: "maybe" } });

describe("a swimrun's file", () => {
  it("reads the same from several sessions and from one with laps", () => {
    for (const bytes of [manySessions(), oneSession()]) {
      const d = read(bytes);
      expect(d.segments?.map((x) => [x.sport, x.durationS, x.distanceM])).toEqual(PARTS.map(([, secs, m, sport]) => [sport === "running" ? "run" : sport === "swimming" ? "swim" : "transition", secs, m]));
      const [whole, ...rest] = fitLegs(bytes, { swimrun: true });
      expect(rest).toEqual([]);
      expect(whole).toMatchObject({ typeKey: "swimrun", distanceM: 4800, durationS: 2220 });
    }
  });

  it("is one activity per leg as before while swimrun is off, and a triathlon always", () => {
    expect(fitLegs(manySessions())).toHaveLength(4);
    const tri = file([part(SESSION, 0, 1800, 1500, "swimming", "openWater"), part(SESSION, 1900, 3600, 30000, "cycling"), part(SESSION, 5600, 3000, 10000, "running")]);
    expect(fitLegs(tri, { swimrun: true })).toHaveLength(3);
  });

  it("guesses nothing from laps that don't say what they are, or that are dated years off", () => {
    expect(read(oneSession(PARTS.map(([s, secs, m]) => [s, secs, m, "generic"]))).segments).toBeNull();
    expect(read(oneSession(PARTS.map(([s, secs, m, sport], i) => [i === 3 ? s - 36 * 31_536_000 : s, secs, m, sport]))).segments).toBeNull();
    const many = Array.from({ length: 1200 }, (_, i): [number, number, number, string] => [i * 10, 10, 20, i % 2 ? "swimming" : "running"]);
    expect(read(oneSession(many)).segments).toBeNull();
  });

  it("leaves out a lap of no time", () => {
    const withEmpty: typeof PARTS = [...PARTS, [2220, 0, 400, "running"]];
    expect(read(oneSession(withEmpty)).segments).toHaveLength(5);
  });

  it("uploaded long, is still not a run: no longest run, best or pace", async () => {
    const s = await setup();
    importFit(s.db, 1, oneSession(PARTS.map(([from, secs, m, sport, sub]) => [from * 10, secs * 10, m * 10, sport, sub])), { fileName: "made-up.fit" });
    expect(repo.listActivities(s.db, 1)).toMatchObject([{ typeKey: "swimrun", isRun: false }]);
    expect(listRunSummaries(s.db, 1)).toEqual([]);
    expect(await s.get<unknown[]>("/thresholds")).toEqual([]);
    expect(s.db.$client.prepare("select count(*) as n from distance_efforts").get()).toEqual({ n: 0 });
  });

  it("uploaded, is one activity with its legs, even when its first leg came first on its own", async () => {
    const s = await setup();
    add(s.db, row("garmin:9", "running", { startTimeLocal: "2026-11-01 07:00:00", date: "2026-11-01", distanceM: 2000, durationS: 600, isRun: true }));
    importFit(s.db, 1, manySessions(), { fileName: "made-up.fit" });
    const all = repo.listActivities(s.db, 1);
    expect(all.filter((a) => a.typeKey === "swimrun")).toHaveLength(1);
    expect(all.find((a) => a.typeKey === "swimrun")!.segments).toHaveLength(5);
  });

  it("synced as a multisport activity, becomes a swimrun and stays one", async () => {
    const s = await setup();
    const act: ProviderActivity = { id: "garmin:5", name: "x", typeKey: "multi_sport", startTimeLocal: "2026-12-19 07:00:00", distanceM: 4800, durationS: 2220, avgHr: 140, maxHr: 150, elevationGain: null, zoneSecs: null };
    const p: Provider = { name: "garmin", pageSize: 100, activities: async (page) => (page ? [] : [act]), detail: async (_id, hint) => parseFit(manySessions(), 5, { hint }), wellness: async () => [] };
    const sync = () => syncProvider(s.db, 1, p, { today: TODAY, wellnessDays: 1 });
    await sync();
    await sync();
    expect(repo.getActivity(s.db, 1, "garmin:5")).toMatchObject({ typeKey: "swimrun", segments: expect.any(Array) });
  });

  const act = (id: string, typeKey: string, distanceM: number, durationS: number): ProviderActivity => ({ id, name: "x", typeKey, startTimeLocal: "", distanceM, durationS, avgHr: 140, maxHr: 150, elevationGain: null, zoneSecs: null });
  const listing = (...acts: ProviderActivity[]): Provider => ({ name: "garmin", pageSize: 100, activities: async (page) => (page ? [] : acts), detail: async (_id, hint) => parseFit(manySessions(), 5, { hint }), wellness: async () => [] });
  const uploaded = async () => {
    const s = await setup();
    importFit(s.db, 1, manySessions(), { fileName: "made-up.fit" });
    return { s, start: repo.listActivities(s.db, 1)[0].startTimeLocal };
  };
  const stored = (s: Awaited<ReturnType<typeof setup>>) => s.db.$client.prepare("select type_key as typeKey, distance_m as m from activities order by type_key").all();

  it("a synced or uploaded first leg never takes over the whole", async () => {
    const { s, start } = await uploaded();
    await syncProvider(s.db, 1, listing({ ...act("garmin:7", "running", 2000, 600), startTimeLocal: start }), { today: TODAY, wellnessDays: 1 });
    expect(stored(s)).toEqual([{ typeKey: "running", m: 2000 }, { typeKey: "swimrun", m: 4800 }]);
    importFit(s.db, 1, file([part(SESSION, 0, 600, 2000, "running")]), { fileName: "12345_ACTIVITY.fit" });
    expect(stored(s)).toContainEqual({ typeKey: "swimrun", m: 4800 });
  });

  it("uploaded and then listed as multisport, is stored once", async () => {
    const { s, start } = await uploaded();
    await syncProvider(s.db, 1, listing({ ...act("garmin:8", "multi_sport", 4800, 2220), startTimeLocal: start }), { today: TODAY, wellnessDays: 1 });
    expect(stored(s)).toEqual([{ typeKey: "swimrun", m: 4800 }]);
  });

  it("uploaded again after swimrun was picked, gets its whole although the first leg has its id", async () => {
    const s = await setup();
    repo.saveSettings(s.db, 1, { ...repo.getSettings(s.db, 1), sports: ["swim"] });
    importFit(s.db, 1, manySessions(), { fileName: "made-up.fit" });
    repo.saveSettings(s.db, 1, { ...repo.getSettings(s.db, 1), sports: ["swim", "swimrun"] });
    importFit(s.db, 1, manySessions(), { fileName: "made-up.fit" });
    importFit(s.db, 1, manySessions(), { fileName: "made-up.fit" });
    expect(repo.listActivities(s.db, 1).map((a) => a.typeKey)).toEqual(["swimrun"]);
    expect(stored(s).filter((r) => (r as { typeKey: string }).typeKey === "swimrun")).toHaveLength(1);
  });

  it("hidden legs don't end the list early, and a session logged by hand is never hidden", async () => {
    const s = await setup();
    const at = (id: string, typeKey: string, when: string) => row(id, typeKey, { startTimeLocal: when, date: when.slice(0, 10), durationS: 600, distanceM: 2000, isRun: typeKey === "running", segments: null });
    add(s.db, swimrunRow(), at("garmin:2", "running", "2026-12-16 07:00:00"), at("garmin:3", "open_water_swimming", "2026-12-16 07:10:00"), at("manual:4", "running", "2026-12-16 07:05:00"), at("garmin:5", "running", "2026-12-10 07:00:00"));
    expect(repo.listActivities(s.db, 1, { limit: 3 }).map((a) => a.id)).toEqual(["manual:4", "garmin:1", "garmin:5"]);
  });
});
