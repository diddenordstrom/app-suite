import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import { createIntervalsPusher, type IntervalsPusher } from "./intervals";
import * as repo from "./repo";
import { stepMatchWithStream, ctxFor, stepRefs } from "./analysis";
import { addDays, todayIn } from "../shared/dates";
import { parseSteps } from "../shared/steps";
import type { Discipline, TriSport } from "../shared/types";

/* Rides, swims and bricks to intervals.icu, beside the runs (docs/decisions/fartlek-triathlon.md). */

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });
type Event = Record<string, string>;

function fake(sportSettings: Record<string, unknown>[]) {
  const events = new Map<string, Event>(), calls: string[] = [], account = { id: "i1", name: "Test", sportSettings };
  const fetchFn = (async (url: string, init: RequestInit) => {
    const { pathname } = new URL(url), body = init.body ? JSON.parse(String(init.body)) as Event[] : [];
    if (pathname.endsWith("/athlete/0")) return Response.json(account);
    calls.push(`${pathname.split("/").at(-1)} ${body.map((e) => e.external_id).join(" ")}`);
    if (pathname.endsWith("bulk-delete")) { for (const b of body) events.delete(b.external_id); return Response.json({}); }
    return Response.json(body.map((e) => {
      events.set(e.external_id, e);
      const steps = e.description.split("\n\n").flatMap((b) => { const l = b.split("\n"), n = l.filter((x) => x.startsWith("- ")); return /^\d+x$/.test(l[0]) ? [{ reps: Number(l[0].slice(0, -1)), steps: n }] : n.map(() => ({})); });
      return { ...e, workout_doc: { steps } };
    }));
  }) as typeof fetch;
  return { fetchFn, events, calls, account };
}

const FULL: Record<string, unknown>[] = [{ types: ["Ride", "VirtualRide"], ftp: 210, lthr: 160 }, { types: ["Run"], lthr: 170, threshold_pace: 4 }, { types: ["Swim", "OpenWaterSwim"], threshold_pace: 100 / 104 }];
const RIDE = "15 min lugnt, 3x12 min @95-100% / 5 min lugnt, 14 min lugnt", POOL = "400 m lugnt, 8x100 m @css / 20 s vila, 200 m lugnt", RUN = "3 km lugnt";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);

let db: Db, pusher: IntervalsPusher, app: ReturnType<typeof createApp>, icu: ReturnType<typeof fake>, userId: number, today: string;
async function start(sportSettings = FULL, sports: TriSport[] = ["bike", "swim"]) {
  icu = fake(sportSettings);
  db = createDb(":memory:");
  pusher = createIntervalsPusher(db, config, icu.fetchFn);
  app = createApp(db, config, { pusher });
  userId = ((await (await app.request("/api/auth/me")).json()) as { user: { id: number } }).user.id;
  today = todayIn(repo.getSettings(db, userId).timezone);
  turnOn(sports);
  db.insert(t.thresholds).values([
    { userId, sport: "run", effectiveDate: "2020-01-01", paceSecPerKm: 250, hr: 170 }, { userId, sport: "bike", effectiveDate: "2020-01-01", ftp: 200, hr: 160 }, { userId, sport: "swim", effectiveDate: "2020-01-01", css: 104 },
  ]).run();
}
const turnOn = (sports: TriSport[]) => repo.saveSettings(db, userId, { ...repo.getSettings(db, userId), sports });
const connect = async () => (await app.request("/api/intervals", json({ apiKey: "good-key-123", lang: "sv" }, "PUT"))).json() as Promise<{ warnings: string[]; swims?: boolean; sent: number }>;
const warnings = () => db.select().from(t.intervalsAccounts).get()!.warnings.split(",").filter(Boolean);
/** A planned session with steps, `in` days from now. */
function plan(sport: Discipline, text: string | null, o: Partial<typeof t.workouts.$inferInsert> & { in?: number } = {}): number {
  const { in: days = 1, ...rest } = o;
  return db.insert(t.workouts).values({ userId, date: addDays(today, days), type: sport === "run" ? "easy" : "cross", sport: sport === "run" ? null : sport, steps: text && JSON.stringify(parseSteps(text, "metric", sport).steps), ...rest }).returning().get().id;
}
const change = (id: number, set: Partial<typeof t.workouts.$inferInsert>) => db.update(t.workouts).set(set).where(and(eq(t.workouts.userId, userId), eq(t.workouts.id, id))).run();
const event = (id: number) => icu.events.get(`fartlek-${id}`);

beforeEach(() => start());

describe("rides and swims to intervals.icu", () => {
  it("go as their own types, with their own numbers, beside the runs", async () => {
    const ride = plan("bike", RIDE, { effort: "threshold", notes: "- 30s stretch" }), swim = plan("swim", POOL, { effort: "threshold" }), run = plan("run", RUN);
    plan("bike", null, { effort: "easy", durationMin: 60 });
    plan("swim", POOL, { in: -1 });
    plan("bike", RIDE, { in: 30 });
    const s = await connect();
    expect(s).toMatchObject({ sent: 3, warnings: [], swims: true });
    expect(event(ride)).toMatchObject({ type: "Ride", name: "Cykel tröskel 3×12 min", start_date_local: `${addDays(today, 1)}T00:00:00` });
    expect(event(ride)!.description).toMatch(/^- 15m 110-150w intensity=warmup\n- 12m 190-200w intensity=interval\n/);
    expect(event(ride)!.description).toMatch(/\n\n• 30s stretch$/);
    expect(event(swim)).toMatchObject({ type: "Swim", name: "Sim tröskel 8×100 m" });
    expect(event(swim)!.description).toContain("8x\n- CSS (1:44/100m) 100mtr 1:42-1:46/100m Pace intensity=interval\n- 20s intensity=rest");
    expect(event(run)).toMatchObject({ type: "Run", description: "- 3km intensity=active" });
    expect(await pusher.push(userId)).toMatchObject({ sent: 0, unchanged: 3, unparsed: 0 });
  });

  it("names the pool swum in last", async () => {
    const of = { userId, typeKey: "lap_swimming", name: "Sim", distanceM: 1000, durationS: 1200, isRun: false, startTimeLocal: "" };
    db.insert(t.activities).values([{ ...of, id: "a", date: "2026-01-01", poolM: 25 }, { ...of, id: "b", date: "2026-02-01", poolM: 50 }, { ...of, id: "c", date: "2026-03-01" }]).run();
    const swim = plan("swim", POOL);
    await connect();
    expect(event(swim)!.description.startsWith("pool length: 50m\n\n- Lugnt 400mtr")).toBe(true);
  });

  it("stay here while the sport is off, and leave when it is turned off", async () => {
    turnOn(["swim"]);
    const ride = plan("bike", RIDE), swim = plan("swim", POOL), run = plan("run", RUN);
    await connect();
    expect([event(ride), !!event(swim), !!event(run)]).toEqual([undefined, true, true]);
    turnOn([]);
    expect(await pusher.push(userId)).toMatchObject({ deleted: 1, unchanged: 1 });
    expect([...icu.events.keys()]).toEqual([`fartlek-${run}`]);
    expect((await (await app.request("/api/intervals")).json())).not.toHaveProperty("swims");
    expect((await app.request(`/api/intervals/push/${ride}`, json({}))).status).toBe(400);
  });

  it("are sent again when the effort or the threshold changes, and removed when dropped", async () => {
    const ride = plan("bike", RIDE, { effort: "threshold" }), swim = plan("swim", POOL);
    await connect();
    change(ride, { effort: "intervals" });
    expect(await pusher.push(userId)).toMatchObject({ sent: 1, unchanged: 1 });
    expect(event(ride)!.name).toBe("Cykel intervaller 3×12 min");
    db.update(t.thresholds).set({ ftp: 220 }).where(eq(t.thresholds.sport, "bike")).run();
    expect(await pusher.push(userId)).toMatchObject({ sent: 1, unchanged: 1 });
    expect(event(ride)!.description).toContain("209-220w");
    change(swim, { status: "dropped" });
    expect(await pusher.push(userId)).toMatchObject({ sent: 0, deleted: 1 });
    expect(event(swim)).toBeUndefined();
    expect(await pusher.pushWorkout(userId, ride)).toBe(true);
  });

  it("a brick is two events, the second saying what it follows", async () => {
    const ride = plan("bike", null, { effort: "long", durationMin: 120 }), run = plan("run", RUN, { brickOf: ride });
    await connect();
    expect(event(ride)).toBeUndefined();
    expect(event(run)!.description).toBe("- 3km intensity=active\n\nDirekt efter cykeln");
    // Moved to another day it is an ordinary run again, as it is when the sport is off.
    change(ride, { date: addDays(today, 3) });
    expect(await pusher.push(userId)).toMatchObject({ sent: 1 });
    expect(event(run)!.description).toBe("- 3km intensity=active");
    change(ride, { date: addDays(today, 1) });
    turnOn(["swim"]);
    expect(await pusher.push(userId)).toMatchObject({ sent: 0 });
  });
});

describe("warnings", () => {
  const BARE = [{ types: ["Ride"] }, { types: ["Run"] }, { types: ["Swim"] }];
  it("are per sport, and only for what was sent", async () => {
    await start(BARE);
    plan("bike", RIDE);
    expect((await connect()).warnings).toEqual(["tri.sessions.icu.noFtp"]);
    plan("swim", POOL);
    plan("bike", "20 min @150", { in: 2 });
    await pusher.push(userId);
    expect(warnings()).toEqual(["tri.sessions.icu.noFtp", "tri.sessions.icu.noLthrBike", "tri.sessions.icu.noCss"]);
    plan("run", "20 min @165");
    await pusher.push(userId);
    expect(warnings().slice(0, 2)).toEqual(["intervals.noThresholdPace", "intervals.noLthr"]);
  });

  it("are a runner's own when nothing else is on, whatever is planned", async () => {
    await start(BARE, []);
    plan("bike", RIDE);
    expect((await connect()).warnings).toEqual(["intervals.noThresholdPace"]);
  });

  it("read the bike's own settings there, or everything else's, never the run's", async () => {
    await start([{ types: ["Run"], lthr: 170, threshold_pace: 4, ftp: 300 }, { types: ["Walk"], other: true, ftp: 210 }]);
    expect(await pusher.client("good-key-123").athlete()).toMatchObject({ lthr: 170, bike: { ftp: 210, lthr: null }, swim: { css: null } });
    await start();
    expect((await pusher.client("good-key-123").athlete()).swim.css).toBe(104);
  });

  it("send a sport anew once its threshold is set there", async () => {
    await start(BARE);
    const ride = plan("bike", RIDE), run = plan("run", RUN);
    await connect();
    icu.account.sportSettings = FULL;
    icu.calls.length = 0;
    await pusher.push(userId);
    expect(icu.calls).toEqual([`bulk-delete fartlek-${ride}`, `bulk fartlek-${ride}`]);
    expect([!!event(ride), !!event(run), warnings()]).toEqual([true, true, []]);
    icu.calls.length = 0;
    await pusher.push(userId);
    expect(icu.calls).toEqual([]);
  });
});

describe("a ride and a swim that were done", () => {
  it("resolve on their own sport's numbers, and a run never on theirs", () => {
    const ctx = ctxFor(db, userId);
    expect(stepRefs(ctx, today, "bike")).toMatchObject({ sport: "bike", ftp: 200, thresholdPace: null, thresholdHr: 160, zones: [128, 142, 152, 163] });
    expect(stepRefs(ctx, today, "swim")).toMatchObject({ sport: "swim", css: 104, thresholdHr: null, zones: null });
    expect(stepRefs(ctx, today)).toEqual({ thresholdPace: 250, thresholdHr: 170, zones: null, easyPace: null, repsByKm: ctx.settings.repsByKm });
  });

  it("are matched from what is stored: a swim by its lengths", () => {
    db.insert(t.activities).values({ id: "s", userId, typeKey: "lap_swimming", name: "Sim", date: today, startTimeLocal: `${today} 07:00:00`, distanceM: 600, durationS: 720, isRun: false }).run();
    const lengths = [[400, 500], [0, 30], [200, 208]].flatMap(([m, s], lap, all) => { const n = Math.max(1, m / 25), from = all.slice(0, lap).reduce((a, x) => a + x[1], 0); return Array.from({ length: n }, (_, k) => ({ startS: from + (k * s) / n, durationS: s / n, active: m > 0, lap: 0, stroke: null, strokes: null })); });
    repo.saveDetail(db, userId, "s", { laps: [{ index: 0, distanceM: 600, durationS: 738, avgHr: 130, startS: 0, trigger: "end" }], stream: null, swim: { poolM: 25, unit: "m", swimS: 708, lengths } }, 1);
    const a = repo.listActivities(db, userId, { from: today, to: today })[0];
    const { match, suggestion } = stepMatchWithStream(ctxFor(db, userId), a, parseSteps("400 m lugnt, 200 m @css", "metric", "swim").steps!, today);
    expect(suggestion).toBeNull();
    expect(match.ok && match.steps.map((s) => [s.distanceM, s.pace100, s.status])).toEqual([[400, 125, "in"], [200, 104, "in"]]);
  });
});
