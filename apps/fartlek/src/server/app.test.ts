import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { createCipher } from "@homelab/server-kit";
import { createGarminProvider, dateChunks, exchangeKey, mapActivity, mapVo2max, maxBodyBattery, TOKEN_PATH } from "./providers/garmin";
import { AUTO_SYNC_AFTER_MS, DETAIL_VERSION, createSyncRunner, syncProvider, syncVo2max } from "./sync";
import { Encoder, Profile } from "@garmin/fitsdk";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { parseFit, watchZonesFromFit } from "./providers/fit";
import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "./db/schema";
import * as repo from "./repo";
import { addDays, range, todayIn, weekStartOf } from "../shared/dates";
import { thinWellness } from "./routes/overview";
import { daysFor, spiceWeek } from "../shared/nextweek";
import { mpFromThreshold } from "../shared/distances";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("api", () => {
  const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
  let app: ReturnType<typeof createApp>;
  let db: ReturnType<typeof createDb>;
  const get = async <T = Record<string, unknown>>(p: string) => (await app.request(p)).json() as Promise<T>;
  beforeAll(() => { db = createDb(":memory:"); app = createApp(db, config); });
  /** A block written straight to the database (the app makes blocks in Skapa block), with its sessions planned through the API. */
  const makeBlock = async (b: { kind: string; name?: string; startWeek: string; weeks: number }, sessions: Record<string, unknown>[] = []) => {
    await app.request("/api/settings");
    const id = db.insert(schema.blocks).values({ userId: 1, kind: b.kind, name: b.name ?? null, startWeek: b.startWeek, weeks: b.weeks }).returning().get().id;
    for (const w of sessions) expect((await app.request("/api/workouts", json(w))).status).toBe(200);
    return { id };
  };

  it("Monday's check-in: asks why after two missed runs in a row, lifts the long run after one unexplained miss, and re-plans the running week", async () => {
    // Two missed runs in a row: ask.
    const a1 = createApp(createDb(":memory:"), config);
    // Today in the runner's time zone, as the server counts it (around midnight UTC another zone is on another day).
    const today = todayIn(((await (await a1.request("/api/settings")).json()) as { timezone: string }).timezone);
    const weekStart = weekStartOf(today, "monday");
    const last = addDays(weekStart, -7);
    const post = async (a: ReturnType<typeof createApp>, body: unknown) => (await a.request("/api/workouts", json(body))).json() as Promise<{ id: number }>;
    type Review = { kind: string; inARow: number; wholeWeek: boolean; missed: { id: number }[]; catchUp: { fromKm: number; toKm: number } | null } | null;

    await post(a1, { date: addDays(last, 1), type: "easy", distanceKm: 8 });
    const second = await post(a1, { date: addDays(last, 3), type: "threshold", distanceKm: 9 });
    const ask = (await (await a1.request("/api/home")).json() as { review: Review }).review!;
    expect(ask).toMatchObject({ kind: "ask", inARow: 2, wholeWeek: true });
    // Nothing was run, so nothing was too hard or too fast.
    const home1 = await (await a1.request("/api/home")).json() as { tooHard: unknown; tooFast: unknown[] };
    expect(home1.tooHard).toBeNull();
    expect(home1.tooFast).toEqual([]);
    // The reasons go on the missed sessions as skip reasons.
    const patched = await a1.request(`/api/workouts/${second.id}`, json({ status: "skipped", skipReason: "stress" }, "PATCH"));
    expect(patched.status).toBe(200);
    expect((await (await a1.request("/api/home")).json() as { review: Review }).review!.missed.length).toBe(2);

    // One unexplained missed easy run and a long run this week: the long run may go 1 km over its step.
    const db2 = createDb(":memory:");
    const a2 = createApp(db2, config);
    await a2.request("/api/settings");
    const day = addDays(last, -10);
    db2.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run)
      values (1, 'garmin:long', 'Long', 'running', '${day} 09:00:00', '${day}', 15000, 5400, 140, 1)`).run();
    await post(a2, { date: addDays(last, 2), type: "easy", distanceKm: 6 });
    const longRun = await post(a2, { date: addDays(weekStart, 6), type: "long", distanceKm: 16 });
    const small = (await (await a2.request("/api/home")).json() as { review: Review }).review!;
    expect(small.kind).toBe("small");
    expect(small.catchUp).toMatchObject({ fromKm: 16, toKm: 17 });
    // Accepting writes the km and the tag, and the plan no longer calls 17 km a spike.
    await a2.request(`/api/workouts/${longRun.id}`, json({ distanceKm: 17, notes: "[catch-up]" }, "PATCH"));
    const plan = await (await a2.request(`/api/plan?from=${weekStart}&to=${addDays(weekStart, 6)}`)).json() as { weeks: { sessions: { workout: { id: number }; spike?: unknown }[] }[] };
    expect(plan.weeks.flatMap((w) => w.sessions).find((x) => x.workout.id === longRun.id)?.spike ?? null).toBeNull();

    // The running week can be suggested from today on; a week that is over cannot.
    const sug = await a2.request(`/api/plan/next-week?weekStart=${weekStart}`);
    expect(sug.status).toBe(200);
    const items = ((await sug.json()) as { suggestion: { items: { date: string }[] } }).suggestion.items;
    expect(items.every((it) => it.date >= today)).toBe(true);
    expect((await a2.request(`/api/plan/next-week?weekStart=${last}`)).status).toBe(400);
  });

  it("Skapa block in 4:1: five weeks, four build and the last lighter (docs/decisions/fartlek-training-styles.md)", async () => {
    const a2 = createApp(createDb(":memory:"), config);
    const g = async <T = Record<string, unknown>>(p: string) => (await a2.request(p)).json() as Promise<T>;
    const running = weekStartOf(todayIn((await g<{ timezone: string }>("/api/settings")).timezone), "monday");
    for (let w = 1; w <= 6; w++) for (const d of [1, 3, 6]) await a2.request("/api/workouts", json({ date: addDays(running, -7 * w + d), type: d === 6 ? "long" : "easy", distanceKm: d === 6 ? 12 : 8, status: "done" }));
    const s = await g<{ weeks: number; rhythms: number[]; suggestion: { weeks: { role: string; targetKm: number }[] } }>(`/api/plan/block-suggest?weeks=5&rhythm=4:1&startWeek=${addDays(running, 7)}`);
    expect(s.weeks).toBe(5);
    // 28 km a week is under the steady, high volume 4:1 is offered at; asked for anyway, it is planned.
    expect(s.rhythms).toEqual([2, 3]);
    expect(s.suggestion.weeks.map((w) => w.role)).toEqual(["build", "build", "build", "build", "lighter"]);
    const km = s.suggestion.weeks.map((w) => w.targetKm);
    // The ramp climbs across the four build weeks (the governor's caps hold each), and the fifth week rests.
    for (let i = 1; i < 4; i++) expect(km[i]).toBeGreaterThanOrEqual(km[i - 1]);
    expect(km[3]).toBeGreaterThan(km[0]);
    expect(km[4]).toBeLessThan(km[3]);
  });

  it("Skapa block in the running week: from today while four days are left, the days before stay, a planned week defaults to the next", async () => {
    const a2 = createApp(createDb(":memory:"), config);
    const g = async <T = Record<string, unknown>>(p: string) => (await a2.request(p)).json() as Promise<T>;
    // Today as the server counts it: in the runner's time zone.
    const today = todayIn((await g<{ timezone: string }>("/api/settings")).timezone);
    const running = weekStartOf(today, "monday"), next = addDays(running, 7);
    // Some history: 4 weeks of three runs.
    for (let w = 1; w <= 4; w++) for (const d of [1, 3, 6]) await a2.request("/api/workouts", json({ date: addDays(running, -7 * w + d), type: d === 6 ? "long" : "easy", distanceKm: d === 6 ? 10 : 6, status: "done" }));
    type Sug = { ok: boolean; startWeek: string; defaultStart: string; earliest: string; today: string; doneDays: Record<string, number>; suggestion: { weeks: { items: { date: string }[] }[] } };
    const left = (Date.parse(addDays(running, 6)) - Date.parse(today)) / 864e5 + 1;
    const s = await g<Sug>("/api/plan/block-suggest?weeks=3");
    if (left < 4) {
      // Friday to Sunday: too little left, the block starts next week and the running week is refused.
      expect(s).toMatchObject({ earliest: next, defaultStart: next, startWeek: next });
      expect((await a2.request(`/api/plan/block-suggest?startWeek=${running}`)).status).toBe(400);
      return;
    }
    // Nothing planned in the running week: the block starts there, from today on.
    expect(s).toMatchObject({ ok: true, earliest: running, defaultStart: running, startWeek: running, today });
    expect(s.suggestion.weeks[0].items.every((it) => it.date >= today)).toBe(true);
    expect(s.suggestion.weeks[0].items.length).toBeGreaterThan(0);
    // A week that is over is refused, and nothing is written on a day that is over.
    expect((await a2.request(`/api/plan/block-suggest?startWeek=${addDays(running, -7)}`)).status).toBe(400);
    if (today > running) {
      const past = await a2.request("/api/plan/block-suggest", json({ startWeek: running, weeks: [[{ date: running, type: "easy", km: 5, durationMin: null, steps: null }], [], []], replace: [] }));
      expect(past.status).toBe(400);
    }
    // Something planned later this week: the running week is still offered, but the default is next week.
    await a2.request("/api/workouts", json({ date: addDays(running, 6), type: "easy", distanceKm: 5 }));
    expect(await g<Sug>("/api/plan/block-suggest?weeks=3")).toMatchObject({ earliest: running, defaultStart: next, startWeek: next });
  });

  it("Skapa block with gym and other-sport days: placed on the days given, no run there, written as sessions", async () => {
    const a2 = createApp(createDb(":memory:"), config);
    const g = async <T = Record<string, unknown>>(p: string) => (await a2.request(p)).json() as Promise<T>;
    const today = todayIn("Europe/Stockholm");
    const running = weekStartOf(today, "monday"), next = addDays(running, 7);
    for (let w = 1; w <= 4; w++) for (const d of [1, 2, 4, 6]) await a2.request("/api/workouts", json({ date: addDays(running, -7 * w + d), type: d === 6 ? "long" : "easy", distanceKm: d === 6 ? 12 : 7, status: "done" }));
    const settings = await g<Record<string, unknown>>("/api/settings");
    expect(settings).toMatchObject({ gymDays: [], crossDays: [] });
    // Runs Tue, Wed, Fri, Sun; gym Monday, swimming Thursday; a bad value is refused.
    expect((await a2.request("/api/settings", json({ ...settings, crossDays: [{ day: 9, min: 30 }] }, "PUT"))).status).toBe(400);
    const put = await a2.request("/api/settings", json({ ...settings, runDays: [2, 3, 5, 0], gymDays: [1], crossDays: [{ day: 4, min: 45 }] }, "PUT"));
    expect(await put.json()).toMatchObject({ gymDays: [1], crossDays: [{ day: 4, min: 45 }] });
    type Item = { date: string; type: string; km: number; durationMin: number | null; steps: unknown };
    type Sug = { ok: boolean; startWeek: string; seed: { runDays: number[] }; suggestion: { weeks: { items: Item[] }[] }; replaces: { id: number }[] };
    const s = await g<Sug>(`/api/plan/block-suggest?weeks=3&startWeek=${next}`);
    expect(s.ok).toBe(true);
    expect(s.seed.runDays).toEqual([0, 2, 3, 5]);
    const wd = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
    for (const w of s.suggestion.weeks) {
      expect(w.items.filter((it) => wd(it.date) === 1).map((it) => it.type)).toEqual(["strength"]);
      expect(w.items.filter((it) => wd(it.date) === 4).map((it) => it.type)).toEqual(["cross"]);
    }
    const r = await a2.request("/api/plan/block-suggest", json({ startWeek: next, weeks: s.suggestion.weeks.map((w) => w.items), roles: ["build", "build", "lighter"], replace: s.replaces.map((x) => x.id) }));
    expect(r.status).toBe(200);
    const planned = await g<{ weeks: { sessions: { workout: { type: string; date: string; distanceKm: number | null; durationMin: number | null } }[] }[] }>(`/api/plan?from=${next}&to=${addDays(next, 20)}`);
    const gym = planned.weeks.flatMap((w) => w.sessions).map((x) => x.workout).filter((w) => w.type === "strength");
    expect(gym).toHaveLength(3);
    expect(gym.every((w) => wd(w.date) === 1 && w.distanceKm == null && w.durationMin === 60)).toBe(true);
  });

  it("races as the answer key: Garmin's race flag asks, yes saves the result and logs the check, no stops asking", async () => {
    const db = createDb(":memory:");
    const a2 = createApp(db, config);
    const g = async <T = Record<string, unknown>>(p: string) => (await a2.request(p)).json() as Promise<T>;
    await g("/api/settings");
    const today = todayIn("Europe/Stockholm");
    const day = addDays(today, -10);
    const q = (sql: string) => db.$client.prepare(sql);
    for (const [id, dist, ev] of [["garmin:h", 21180, "race"], ["garmin:e", 8000, "uncategorized"], ["garmin:t", 10050, "race"]] as const) {
      q(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run, event_type)
         values (1, '${id}', 'Jönköping', 'running', '${day} 09:00:00', '${day}', ${dist}, 5892, 171, 1, '${ev}')`).run();
    }
    const view = await g<{ candidate: { reason: string; distanceKm: number; seconds: number } | null }>("/api/activities/garmin:h");
    expect(view.candidate).toMatchObject({ reason: "garmin", distanceKm: 21.0975, seconds: 5892 });
    expect((await g<{ candidate: unknown }>("/api/activities/garmin:e")).candidate).toBeNull();

    const saved = await (await a2.request("/api/activities/garmin:h/race", json({ name: "Jönköping Halvmarathon", distanceKm: 21.0975, resultSeconds: 5892 }))).json() as { race: { name: string; resultSeconds: number; activityId: string } };
    expect(saved.race).toMatchObject({ name: "Jönköping Halvmarathon", resultSeconds: 5892, activityId: "garmin:h" });
    const res = await g<{ checks: { resultSeconds: number; date: string; modelVersion: number }[] }>("/api/races/results");
    expect(res.checks).toHaveLength(1);
    expect(res.checks[0]).toMatchObject({ resultSeconds: 5892, date: day, modelVersion: 1 });

    // Editing the goal keeps the result; correcting the result keeps the prediction.
    const race = (await g<{ id: number; resultSeconds: number }[]>("/api/races"))[0];
    await a2.request(`/api/races/${race.id}`, json({ name: "Jönköping Halvmarathon", date: day, distanceKm: 21.0975, goalSeconds: 6000, priority: "B" }, "PUT"));
    expect((await g<{ resultSeconds: number }[]>("/api/races"))[0].resultSeconds).toBe(5892);
    await a2.request(`/api/races/${race.id}`, json({ name: "Jönköping Halvmarathon", date: day, distanceKm: 21.0975, priority: "B", resultSeconds: 5880 }, "PUT"));
    expect((await g<{ checks: { resultSeconds: number }[] }>("/api/races/results")).checks[0].resultSeconds).toBe(5880);

    await a2.request("/api/activities/garmin:t/not-race", json({}));
    expect((await g<{ candidate: unknown }>("/api/activities/garmin:t")).candidate).toBeNull();
    await a2.request(`/api/races/${race.id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect((await g<{ checks: unknown[] }>("/api/races/results")).checks).toEqual([]);
  });

  it("same session over time: empty before any structured run", async () => {
    expect(await get("/api/trends/same-sessions")).toEqual({ outlines: [], minTimes: 3 });
    expect(await get("/api/activities/nope/same-session")).toEqual({ outline: null, minTimes: 3 });
  });

  it("session templates: save, list in the asked language, delete", async () => {
    expect((await app.request("/api/templates", json({ name: "", type: "easy", stepsText: "8 km easy" }))).status).toBe(400);
    expect((await app.request("/api/templates", json({ name: "Fart", type: "easy", stepsText: "8 km hopp" }))).status).toBe(400);
    const r = await app.request("/api/templates", json({ name: "Lugnt + strides", type: "easy", stepsText: "8 km lugnt, 6x20 s strides / 1 min jogg" }));
    expect(r.status).toBe(201);
    const { id } = await r.json() as { id: number };
    expect(await get("/api/templates?lang=en")).toEqual([{ id, name: "Lugnt + strides", type: "easy", stepsText: "8 km easy, 6x20 s strides / 1 min jog" }]);
    expect((await app.request(`/api/templates/${id}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect(await get("/api/templates")).toEqual([]);
  });

  it("health + dev login", async () => {
    expect(await get("/api/health")).toEqual({ ok: true });
    expect((await get<{ user: { sub: string } }>("/api/auth/me")).user.sub).toBe("dev-user");
  });

  it("oidc mode rejects anonymous", async () => {
    const oidcApp = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv));
    expect((await oidcApp.request("/api/settings")).status).toBe(401);
    expect((await oidcApp.request("/api/home")).status).toBe(401);
  });

  it("settings default, update, validate", async () => {
    const s = await get("/api/settings");
    expect(s).toMatchObject({ units: "metric", weekStart: "monday" });
    const next = { ...s, units: "imperial", timezone: "Europe/Stockholm" };
    expect((await app.request("/api/settings", json(next, "PUT"))).status).toBe(200);
    expect(await get("/api/settings")).toMatchObject({ units: "imperial", timezone: "Europe/Stockholm" });
    expect((await app.request("/api/settings", json({ ...next, timezone: "Not/AZone" }, "PUT"))).status).toBe(400);
    await app.request("/api/settings", json({ ...next, units: "metric" }, "PUT"));
  });

  it("tours: mark seen, keep it through a settings save, reset", async () => {
    expect(await get("/api/tours")).toEqual({ seen: [] });
    expect((await app.request("/api/tours/Bad id", json({}, "PUT"))).status).toBe(400);
    await app.request("/api/tours/onboarding", json({}, "PUT"));
    await app.request("/api/tours/onboarding", json({}, "PUT"));
    await app.request("/api/tours/trends", json({}, "PUT"));
    await app.request("/api/settings", json(await get("/api/settings"), "PUT"));
    expect(await get("/api/tours")).toEqual({ seen: ["onboarding", "trends"] });
    await app.request("/api/tours", { method: "DELETE", headers: { origin: ORIGIN } });
    expect(await get("/api/tours")).toEqual({ seen: [] });
  });

  it("empty home works before any data", async () => {
    const h = await get<{ hasData: boolean; week: { status: string } }>("/api/home");
    expect(h.hasData).toBe(false);
    expect(h.week.status).toBe("no_plan");
  });

  it("demo data fills activities, plan, races and trends", async () => {
    const r = await app.request("/api/demo", json({}));
    expect(r.status).toBe(200);
    const res = await r.json() as { added: number; details: number };
    expect(res.added).toBeGreaterThan(50);
    expect(res.details).toBeGreaterThan(50);

    const home = await get<{ hasData: boolean; races: unknown[]; week: { sessions: unknown[] }; fitness: { ctl: number } }>("/api/home");
    expect(home.hasData).toBe(true);
    expect(home.races).toHaveLength(2);
    expect(home.week.sessions.length).toBeGreaterThan(0);
    expect(home.fitness.ctl).toBeGreaterThan(10);

    const trends = await get<{ from: string; weekly: unknown[]; wellness: unknown[]; easy: unknown[]; threshold: { points: unknown[] }; load: { series: { date: string; projected?: boolean }[]; planEnd: string; race: { date: string } } }>("/api/trends");
    expect(trends.weekly.length).toBeGreaterThanOrEqual(12);
    // The window covers at least 90 days, wellness a row per day of it.
    expect(trends.wellness.length).toBeGreaterThanOrEqual(90);
    // "Kvalitetspass i veckan": the week as planned and from what km a second session comes in.
    const q = (await get<{ quality: { fromKm: number | null; needDays: number; week: { sessions: number; days: number } } }>("/api/trends")).quality;
    expect(q.needDays).toBe(5);
    expect(q.fromKm).toBeGreaterThan(30);
    expect(q.week.days).toBeGreaterThan(0);
    const year = await get<{ from: string; wellness: unknown[] }>("/api/trends?weeks=52");
    expect(year.wellness).toHaveLength(364);
    expect(year.from < trends.from).toBe(true);
    // Utveckling's "Allt": back to the first activity, km per month from there, blocks and races to mark.
    const all = await get<{ from: string; monthly: { month: string; km: number; partial: boolean }[]; blocks: { name: string }[]; races: { date: string }[] }>("/api/trends?range=all");
    expect(all.from <= trends.from).toBe(true);
    expect(all.monthly[0]!.month).toBe(`${all.from.slice(0, 7)}-01`);
    expect(all.monthly.at(-1)!.partial).toBe(true);
    expect(all.monthly.reduce((x, m) => x + m.km, 0)).toBeGreaterThan(50);
    expect(all.blocks.map((b) => b.name)).toEqual(["Base", "Build", "Marathon-specific", "Taper"]);
    expect(all.races.length).toBeGreaterThan(0);
    // Counted back from today in the runner's time zone, as the server does.
    const tz = (await get<{ timezone: string }>("/api/settings")).timezone;
    const half = await get<{ from: string }>("/api/trends?range=6m");
    expect(half.from).toBe(addDays(todayIn(tz), -182));
    // Cadence on the easy runs, from the demo's laps, in a runner's range.
    const cad = (await get<{ easy: { cadence: number | null }[] }>("/api/trends?range=6m")).easy.flatMap((r) => (r.cadence == null ? [] : [r.cadence]));
    expect(cad.length).toBeGreaterThan(5);
    expect(cad.every((c) => c > 140 && c < 200)).toBe(true);
    const quarter = await get<{ from: string }>("/api/trends?range=3m");
    expect(quarter.from).toBe(addDays(todayIn(tz), -90));
    // The logged series come oldest first like every other curve, so the headline's "latest" is the newest run.
    const logged = await get<{ log: { fuel: { date: string }[]; durability: { date: string }[] } }>("/api/trends?range=all");
    for (const rows of [logged.log.fuel, logged.log.durability]) {
      expect(rows.map((r) => r.date)).toEqual(rows.map((r) => r.date).sort());
    }
    expect(trends.easy.length).toBeGreaterThan(5);
    expect(trends.load.series.some((p) => p.projected)).toBe(true);
    // The projection ends where the plan ends (the taper block's last day), not later.
    expect(trends.load.series.at(-1)!.date).toBe(trends.load.planEnd);
    expect(trends.load.planEnd >= trends.load.race.date).toBe(true);
    const blocks = await get<{ blocks: { name: string; summary: { status: string; weeks: unknown[] } }[] }>("/api/blocks");
    expect(blocks.blocks.map((b) => b.name)).toEqual(["Base", "Build", "Marathon-specific", "Taper"]);
    expect(blocks.blocks[0].summary.status).not.toBe("no_plan");
    expect(Object.keys((await get<{ hints: Record<string, unknown> }>("/api/races/hints")).hints)).toHaveLength(2);

    const list = await get<{ items: { id: string; isRun: boolean; thresholdFlag: boolean }[] }>("/api/activities?limit=50");
    const thr = list.items.find((a) => a.thresholdFlag)!;
    expect((await app.request(`/api/activities/${encodeURIComponent(thr.id)}/flag`, json({ flag: false }))).status).toBe(200);
    const unflagged = await get<{ suggestedThreshold: boolean; laps: { isInterval: boolean }[] }>(`/api/activities/${encodeURIComponent(thr.id)}`);
    expect(unflagged.suggestedThreshold).toBe(true);
    expect(unflagged.laps.some((l) => l.isInterval)).toBe(false);
    expect((await app.request(`/api/activities/${encodeURIComponent(thr.id)}/flag`, json({ flag: true }))).status).toBe(200);
    const detail = await get<{ laps: { isInterval: boolean }[]; series: unknown[]; histogram: unknown[] }>(`/api/activities/${encodeURIComponent(thr.id)}`);
    expect(detail.laps.filter((l) => l.isInterval).length).toBeGreaterThanOrEqual(2);
    expect(detail.series.length).toBeGreaterThan(10);
    expect(detail.histogram.length).toBeGreaterThan(2);
  });

  it("plan: block, move, skip, link, copy week, targets", async () => {
    const { id: blockId } = await makeBlock({ kind: "base", name: "Base 1", startWeek: "2030-01-07", weeks: 2 }, [
      { date: "2030-01-08", type: "easy", distanceKm: 6 }, { date: "2030-01-10", type: "threshold", distanceKm: 9 }, { date: "2030-01-13", type: "long", distanceKm: 15 },
    ]);
    expect((await app.request("/api/targets/2030-01-14", json({ km: 20, note: "backoff" }, "PUT"))).status).toBe(200);

    const plan = await get<{ weeks: { weekStart: string; targetKm: number | null; backoff: boolean; sessions: { workout: { id: number; type: string; date: string } }[] }[] }>("/api/plan?from=2030-01-07&to=2030-01-20");
    expect(plan.weeks).toHaveLength(2);
    expect(plan.weeks[0].sessions.map((s) => s.workout.type)).toEqual(["easy", "threshold", "long"]);
    expect(plan.weeks[1]).toMatchObject({ targetKm: 20, backoff: true });

    const id = plan.weeks[0].sessions[0].workout.id;
    expect((await app.request(`/api/workouts/${id}`, json({ date: "2030-01-09" }, "PATCH"))).status).toBe(200);
    expect((await app.request(`/api/workouts/${id}`, json({ status: "skipped", skipReason: "sick" }, "PATCH"))).status).toBe(200);
    expect((await app.request(`/api/workouts/${id}`, json({ skipReason: "bored" }, "PATCH"))).status).toBe(400);
    expect(await (await app.request("/api/weeks/copy", json({ from: "2030-01-07", to: "2030-01-21", count: 1 }))).json()).toEqual({ copied: 3 });
    expect((await app.request("/api/targets/2030-01-21", json({ km: 40 }, "PUT"))).status).toBe(200);
    expect((await app.request("/api/targets/2030-01-22", json({ km: 40 }, "PUT"))).status).toBe(400);
    expect((await app.request(`/api/workouts/999999`, json({ status: "dropped" }, "PATCH"))).status).toBe(404);

    // Clearing a range removes sessions (any status) and, if asked, targets; nothing outside the range.
    expect((await app.request("/api/plan/clear", json({ from: "2030-01-20", to: "2030-01-07" }))).status).toBe(400);
    expect(await (await app.request("/api/plan/clear", json({ from: "2030-01-07", to: "2030-01-20", targets: true }))).json()).toEqual({ deleted: 3, targets: 1 });
    const after = await get<{ weeks: { sessions: unknown[]; targetKm: number | null }[] }>("/api/plan?from=2030-01-07&to=2030-01-27");
    expect(after.weeks.map((w) => w.sessions.length)).toEqual([0, 0, 3]);
    expect(after.weeks[2].targetKm).toBe(40);
    expect((await app.request(`/api/blocks/${blockId}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
  });

  it("blocks: push the next block on, overlap refused, delete", async () => {
    const a = await makeBlock({ kind: "build", name: "Build", startWeek: "2031-03-03", weeks: 2 }, [
      { date: "2031-03-04", type: "easy", distanceKm: 6 }, { date: "2031-03-06", type: "threshold", distanceKm: 9 }, { date: "2031-03-09", type: "long", distanceKm: 12 },
      { date: "2031-03-11", type: "easy", distanceKm: 6 }, { date: "2031-03-13", type: "threshold", distanceKm: 11, notes: "3×10 min" }, { date: "2031-03-16", type: "long", distanceKm: 13 },
    ]);
    const b = await makeBlock({ kind: "specific", startWeek: "2031-03-17", weeks: 1 }, [
      { date: "2031-03-18", type: "easy", distanceKm: 8 }, { date: "2031-03-20", type: "intervals", distanceKm: 10 }, { date: "2031-03-23", type: "long", distanceKm: 16 },
    ]);
    expect((await app.request(`/api/blocks/${b.id}`, json({ startWeek: "2031-03-10" }, "PATCH"))).status).toBe(409);

    // A longer block runs into the next one: refused until the runner agrees to push it on, sessions and all.
    const refused = await app.request(`/api/blocks/${a.id}`, json({ weeks: 3 }, "PATCH"));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ conflict: "push", pushes: [{ id: b.id, weeks: 1 }] });
    expect((await app.request(`/api/blocks/${a.id}`, json({ weeks: 3, pushNext: true }, "PATCH"))).status).toBe(200);
    for (const w of [{ date: "2031-03-18", type: "easy", distanceKm: 7 }, { date: "2031-03-23", type: "long", distanceKm: 14 }]) await app.request("/api/workouts", json(w));

    const list = await get<{ blocks: { id: number; startWeek: string; weeks: number; summary: { status: string; volume: { totalKm: number } } }[] }>("/api/blocks");
    expect(list.blocks.find((x) => x.id === a.id)).toMatchObject({ weeks: 3, summary: { status: "upcoming", volume: { totalKm: 78 } } });
    expect(list.blocks.find((x) => x.id === b.id)?.startWeek).toBe("2031-03-24");
    const moved = await get<{ weeks: { sessions: { workout: { id: number; distanceKm: number; notes: string | null; date: string } }[] }[] }>("/api/plan?from=2031-03-10&to=2031-03-30");
    expect(moved.weeks[0].sessions.find((s) => s.workout.notes)?.workout).toMatchObject({ distanceKm: 11, notes: "3×10 min", date: "2031-03-13" });
    expect(moved.weeks[2].sessions.map((s) => s.workout.distanceKm).sort()).toEqual([10, 16, 8]);

    expect((await app.request(`/api/blocks/${a.id}`, json({ name: "Build 1", weeks: 2 }, "PATCH"))).status).toBe(200);
    expect((await app.request(`/api/blocks/${a.id}`, json({ kind: "nope" }, "PATCH"))).status).toBe(400);
    // A target in the block's weeks (as a suggested block writes them) goes with its sessions.
    expect((await app.request("/api/targets/2031-03-24", json({ km: 28.6 }, "PUT"))).status).toBe(200);
    const del = await app.request(`/api/blocks/${b.id}?workouts=1`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect(await del.json()).toMatchObject({ deleted: 3 });
    const left = await get<{ targets: Record<string, unknown> }>("/api/plan?from=2031-03-24&to=2031-03-30");
    expect(left.targets["2031-03-24"]).toBeUndefined();
    const kept = await get<{ weeks: { sessions: unknown[] }[]; blocks: { id: number }[] }>("/api/plan?from=2031-03-17&to=2031-03-23");
    expect(kept.weeks[0].sessions).toHaveLength(2);
    expect(kept.blocks.map((x) => x.id)).toContain(a.id);
    expect(kept.blocks.map((x) => x.id)).not.toContain(b.id);
  });

  it("suggest a week: engine suggestion, edited sessions written on their days, replacing the planned ones, undo puts them back", async () => {
    type Item = { date: string; type: string; km: number; durationMin: number | null; steps: unknown };
    type W = { id: number; date: string; type: string; distanceKm: number | null; notes: string | null; steps: unknown };
    type Res = { weekStart: string; ok: boolean; reason?: string; seed: { runDays: number[]; longRunDay: number }; suggestion: { items: Item[]; tries: { id: string }[]; chosen: string }; replaces: W[] };
    const s = await get("/api/settings");
    expect((await app.request("/api/settings", json({ ...s, longRunDay: 9 }, "PUT"))).status).toBe(400);
    await app.request("/api/settings", json({ ...s, runDays: [2, 4, 6, 0], longRunDay: 6 }, "PUT"));
    expect(await get("/api/settings")).toMatchObject({ longRunDay: 6 });

    const ws = "2034-01-02";
    const weekOf = async () => (await get<{ weeks: { sessions: { workout: W }[] }[] }>(`/api/plan?from=${ws}&to=2034-01-08`)).weeks.flatMap((w) => w.sessions.map((x) => x.workout));
    expect((await app.request("/api/plan/next-week?weekStart=2034-01-03")).status).toBe(400);
    // A week with sessions already planned: the suggestion replaces them.
    const old = await (await app.request("/api/workouts", json({ date: "2034-01-04", type: "easy", distanceKm: 7, notes: "with Anna" }))).json() as W;
    const r = await get<Res>(`/api/plan/next-week?weekStart=${ws}`);
    expect(r).toMatchObject({ weekStart: ws, ok: true, seed: { longRunDay: 6 } });
    expect(r.replaces.map((w) => w.id)).toEqual([old.id]);
    const long = r.suggestion.items.find((i) => i.type === "long")!;
    expect(long.date).toBe("2034-01-07");
    expect(r.suggestion.tries[0].id).toBe("start");

    // The runner moves the long run to Sunday and adds a session on Monday.
    // The long run gets a faster finish, kept as steps like strides on an easy run.
    const tempo = { v: 1, items: [{ kind: "step", step: { km: 7, target: { kind: "easy" } } }, { kind: "step", step: { km: 3, target: { kind: "pace", secPerKm: 275 } } }] };
    const strides = { v: 1, items: [{ kind: "step", step: { km: 4, target: { kind: "easy" } } }, { kind: "repeat", times: 6, work: { min: 1 / 3, target: { kind: "strides" } }, rest: { min: 1, target: { kind: "jog" } } }] };
    const items = [...r.suggestion.items.map((i) => (i === long ? { ...i, date: "2034-01-08", km: 10, steps: tempo, blueprint: "fast-finish-long#1" } : i)), { date: ws, type: "easy", km: 4.5, durationMin: null, steps: strides }];
    const post = (body: unknown) => app.request("/api/plan/next-week", json(body));
    expect((await post({ weekStart: ws, items: [{ ...items[0], date: "2034-01-20" }], replace: [old.id] })).status).toBe(400);
    expect((await post({ weekStart: ws, items: [{ date: ws, type: "threshold", km: 8, steps: { v: 1, items: [{ kind: "nope" }] } }], replace: [old.id] })).status).toBe(400);
    // Replacing only what was shown: without the old session's id, the week has changed.
    expect(await (await post({ weekStart: ws, items, replace: [] })).json()).toMatchObject({ conflict: "changed" });
    const done = await (await post({ weekStart: ws, items, replace: [old.id] })).json() as { ids: number[]; removed: W[] };
    expect(done.ids).toHaveLength(items.length);
    expect(done.removed.map((w) => w.id)).toEqual([old.id]);
    const written = await weekOf();
    expect(written.find((w) => w.id === old.id)).toBeUndefined();
    expect(written.find((w) => w.type === "long")).toMatchObject({ date: "2034-01-08", distanceKm: 10 });
    expect(written.find((w) => w.type === "long")?.steps).toBeTruthy();
    // The blueprint tag is kept when written and when the session is copied; an unknown tag is refused.
    expect((written.find((w) => w.type === "long") as W & { blueprint: string | null }).blueprint).toBe("fast-finish-long#1");
    expect((written.find((w) => w.date === ws) as W & { blueprint: string | null }).blueprint).toBeNull();
    expect((await post({ weekStart: ws, items: [{ ...items[0], blueprint: "nope#1" }], replace: [old.id] })).status).toBe(400);
    const tagged = written.find((w) => w.type === "long")!;
    const taggedCopy = await (await app.request(`/api/workouts/${tagged.id}/copy`, json({ date: "2034-02-07" }))).json() as W & { blueprint: string | null };
    expect(taggedCopy.blueprint).toBe("fast-finish-long#1");
    expect((await app.request(`/api/workouts/${taggedCopy.id}`, json({}, "DELETE"))).status).toBeLessThan(300);
    expect(written.find((w) => w.date === ws)).toMatchObject({ type: "easy" });
    expect(written.find((w) => w.date === ws)?.steps).toBeTruthy();
    // A week under 20 km has a fartlek, not a threshold session (docs/decisions/fartlek-training-styles.md), and it is written as one.
    expect(written.find((w) => w.type === "fartlek")).toBeTruthy();
    expect(written.find((w) => w.type === "threshold")).toBeUndefined();

    // The week after: that whole week out of nothing leaves form heavy (fatigue 17 on fitness 4, −33 %), so the
    // engine goes lighter for form rather than stepping the long run up from the 10 km of the 30 days before.
    const after = await get<{ seed: { longestKm: number; rung: number; backoffWhy: string | null }; suggestion: { items: Item[]; chosen: string } }>("/api/plan/next-week?weekStart=2034-01-09");
    expect(after.seed).toMatchObject({ longestKm: 10, backoffWhy: "form" });
    expect(after.suggestion.chosen).toBe("backoff");
    expect(after.suggestion.items.find((i) => i.type === "long")!.km).toBeLessThan(10);

    // A plain target on that week is the runner deciding it for the week dialog (no automatic lighter week), but
    // Skapa block still goes lighter for the heavy form; only a "backoff" note counts as asked.
    expect((await app.request("/api/targets/2034-01-09", json({ km: 25 }, "PUT"))).status).toBe(200);
    expect((await get<{ seed: { backoffWhy: string | null } }>("/api/plan/next-week?weekStart=2034-01-09")).seed.backoffWhy).toBeNull();
    const blk = await get<{ ok: boolean; seed: { lighterFirst: boolean; lighterFirstWhy: string | null } }>("/api/plan/block-suggest?startWeek=2034-01-09&weeks=4");
    expect(blk).toMatchObject({ ok: true, seed: { lighterFirst: true, lighterFirstWhy: "form" } });
    expect((await app.request("/api/targets/2034-01-09", json({ km: 25, note: "backoff" }, "PUT"))).status).toBe(200);
    // Asked and tired: tired is the truer reason.
    expect((await get<{ seed: { lighterFirstWhy: string | null } }>("/api/plan/block-suggest?startWeek=2034-01-09&weeks=4")).seed.lighterFirstWhy).toBe("form");
    expect((await app.request("/api/targets/2034-01-09", json({}, "PUT"))).status).toBe(200); // empty: the target goes

    // Undo: the suggestion goes, the old session comes back with its id and notes.
    expect((await app.request("/api/plan/next-week/undo", json({ weekStart: ws, ids: done.ids, restore: done.removed }))).status).toBe(200);
    expect((await weekOf()).map((w) => ({ id: w.id, notes: w.notes, km: w.distanceKm }))).toEqual([{ id: old.id, notes: "with Anna", km: 7 }]);

    // A race in the week keeps it out.
    await app.request("/api/races", json({ date: "2034-01-07", name: "Test race", distanceKm: 10, priority: "C" }));
    expect(await get(`/api/plan/next-week?weekStart=${ws}`)).toEqual({ weekStart: ws, ok: false, reason: "race" });
    expect((await post({ weekStart: ws, items, replace: [old.id] })).status).toBe(409);
    await app.request("/api/settings", json(s, "PUT"));
  });

  it("suggest a block: whole block with a goal, written as a block with targets, undo, then re-plan what is left", async () => {
    type Item = { date: string; type: string; km: number; durationMin: number | null; steps: unknown };
    type Sug = { ok: boolean; reason?: string; seed: { tolerance: { km: number } }; suggestion: { weeks: { weekStart: string; lighter: boolean; items: Item[] }[]; goalKm: number }; replaces: { id: number }[] };
    // By default the block starts after the last block (the demo's taper), and inside a block it is refused.
    const blocks = (await get<{ blocks: { startWeek: string; weeks: number }[] }>("/api/blocks")).blocks;
    const lastEnd = blocks.map((b) => addDays(b.startWeek, b.weeks * 7 - 1)).sort().at(-1)!;
    const first = await get<{ startWeek: string; defaultStart: string; reason?: string }>("/api/plan/block-suggest");
    expect(first.startWeek).toBe(addDays(lastEnd, 1));
    expect(first.defaultStart).toBe(first.startWeek);
    // The week after the demo marathon (a Sunday): the block starts with recovery weeks (docs/decisions/fartlek-post-race-recovery.md).
    const marathon = (await get<{ name: string; date: string; priority: string }[]>("/api/races")).find((r) => r.name === "Demo Marathon")!;
    type RecSug = Omit<Sug, "suggestion"> & { recovery: { priority: string; weeks: number } | null; suggestion: { weeks: { role: string; items: Item[] }[] } };
    const after = await get<RecSug>(`/api/plan/block-suggest?startWeek=${addDays(marathon.date, 1)}&weeks=4`);
    expect(after.ok).toBe(true);
    expect(after.recovery?.priority).toBe(marathon.priority);
    // An A marathon: four recovery weeks, so a 4-week block is all recovery.
    expect(after.recovery?.weeks).toBe(4);
    expect(after.suggestion.weeks.map((w) => w.role)).toEqual(["recovery", "recovery", "recovery", "recovery"]);
    // Days 1–3 after a marathon: no running.
    expect(after.suggestion.weeks[0].items.filter((it) => it.type !== "cross" && it.date <= addDays(marathon.date, 3))).toEqual([]);
    {
      const roles = after.suggestion.weeks.map((w) => w.role);
      const wrote = await app.request("/api/plan/block-suggest", json({ startWeek: addDays(marathon.date, 1), weeks: after.suggestion.weeks.map((w) => w.items), roles, replace: after.replaces.map((w) => w.id) }));
      expect(wrote.status).toBe(200);
      const made = await wrote.json() as { id: number; ids: number[]; removed: unknown[]; targetsBefore: unknown[] };
      expect((await get<{ blocks: { id: number; kind: string }[] }>("/api/blocks")).blocks.find((b) => b.id === made.id)?.kind).toBe("recovery");
      expect((await app.request("/api/plan/block-suggest/undo", json({ id: made.id, ids: made.ids, restore: made.removed, targetsBefore: made.targetsBefore }))).status).toBe(200);
    }
    expect((await get<Sug>(`/api/plan/block-suggest?startWeek=${blocks[blocks.length - 1].startWeek}&weeks=2`)).reason).toBe("block");
    expect((await app.request("/api/plan/block-suggest?startWeek=2035-03-06")).status).toBe(400);

    const start = "2035-03-05";
    const s = await get<Sug>(`/api/plan/block-suggest?startWeek=${start}&weeks=3`);
    expect(s.ok).toBe(true);
    expect(s.suggestion.weeks).toHaveLength(3);
    expect(s.suggestion.weeks[2].lighter).toBe(true);
    const weeks = s.suggestion.weeks.map((w) => w.items);
    const lighter = s.suggestion.weeks.map((w) => w.lighter);
    const body = { startWeek: start, weeks, lighter, name: "Bygga volym säkert", replace: s.replaces.map((w) => w.id) };
    const r = await app.request("/api/plan/block-suggest", json(body));
    expect(r.status).toBe(200);
    const made = await r.json() as { id: number; ids: number[]; removed: unknown[]; targetsBefore: unknown[] };
    expect(made.ids.length).toBe(weeks.flat().length);
    const block = (await get<{ blocks: { id: number; name: string; weeks: number; goalKm: number }[] }>("/api/blocks")).blocks.find((b) => b.id === made.id)!;
    expect(block).toMatchObject({ name: "Bygga volym säkert", weeks: 3 });
    expect(block.goalKm).toBeCloseTo(s.suggestion.goalKm, 0);
    const plan = await get<{ weeks: { weekStart: string; targetKm: number | null; backoff: boolean }[] }>(`/api/plan?from=${start}&to=2035-03-25`);
    expect(plan.weeks.map((w) => w.backoff)).toEqual([false, false, true]);
    expect(plan.weeks.every((w) => (w.targetKm ?? 0) > 0)).toBe(true);
    // The weeks are a block now: suggesting them again is refused, writing them again too.
    expect((await get<Sug>(`/api/plan/block-suggest?startWeek=${start}&weeks=3`)).reason).toBe("block");
    expect((await app.request("/api/plan/block-suggest", json(body))).status).toBe(409);

    expect((await app.request("/api/plan/block-suggest/undo", json({ id: made.id, ids: made.ids, restore: made.removed, targetsBefore: made.targetsBefore }))).status).toBe(200);
    expect((await get<{ blocks: { id: number }[] }>("/api/blocks")).blocks.some((b) => b.id === made.id)).toBe(false);
    expect((await get<{ weeks: { sessions: unknown[] }[] }>(`/api/plan?from=${start}&to=2035-03-25`)).weeks.every((w) => !w.sessions.length)).toBe(true);

    // Re-plan: a block whose weeks haven't started is planned again toward its goal.
    const again = await (await app.request("/api/plan/block-suggest", json(body))).json() as { id: number };
    type Re = { ok: boolean; suggestion: { weeks: { items: Item[]; lighter: boolean }[]; goalKm: number }; replaces: { id: number }[]; before: { km: number }[]; goal: number; done: { km: number } };
    const re = await get<Re>(`/api/blocks/${again.id}/replan`);
    expect(re.ok).toBe(true);
    expect(re.before).toHaveLength(3);
    expect(re.done.km).toBe(0);
    expect(re.goal).toBeCloseTo(s.suggestion.goalKm, 0);
    const w = await app.request(`/api/blocks/${again.id}/replan`, json({ weeks: re.suggestion.weeks.map((x) => x.items), lighter: re.suggestion.weeks.map((x) => x.lighter), replace: re.replaces.map((x) => x.id) }));
    expect(w.status).toBe(200);
    expect((await w.json() as { goalKm: number }).goalKm).toBeCloseTo(re.suggestion.goalKm, 0);
    // A stale "shown" set is refused.
    expect((await app.request(`/api/blocks/${again.id}/replan`, json({ weeks: re.suggestion.weeks.map((x) => x.items), replace: re.replaces.map((x) => x.id) }))).status).toBe(409);

    // The same engine with other input: a week more (a pause). It shows what changes and writes a longer block.
    type Ext = Re & { extend: number; diff: { weeks: { weekStart: string; kmBefore: number; kmAfter: number }[]; before: { km: number; endsOn: string } | null; after: { km: number; endsOn: string; deepestForm: number | null } } };
    const ext = await get<Ext>(`/api/blocks/${again.id}/replan?extend=1`);
    expect(ext).toMatchObject({ ok: true, extend: 1 });
    expect(ext.suggestion.weeks).toHaveLength(4);
    expect(ext.diff.weeks).toHaveLength(4);
    expect(ext.diff.before).toMatchObject({ endsOn: "2035-03-25" });
    expect(ext.diff.after.endsOn).toBe("2035-04-01");
    expect(ext.diff.weeks[3].kmBefore).toBe(0);
    expect(ext.diff.weeks[3].kmAfter).toBeGreaterThan(0);
    const longer = await app.request(`/api/blocks/${again.id}/replan`, json({ extend: 1, weeks: ext.suggestion.weeks.map((x) => x.items), lighter: ext.suggestion.weeks.map((x) => x.lighter), replace: ext.replaces.map((x) => x.id) }));
    expect(longer.status).toBe(200);
    expect((await get<{ blocks: { id: number; weeks: number }[] }>("/api/blocks")).blocks.find((b) => b.id === again.id)!.weeks).toBe(4);
    // The next block right after it: a pause can't grow the block, so the rest is compressed into the weeks left, and it says so.
    const nextBlock = await makeBlock({ kind: "base", name: "Next", startWeek: "2035-04-02", weeks: 2 }, [
      { date: "2035-04-03", type: "easy", distanceKm: 6 }, { date: "2035-04-08", type: "long", distanceKm: 10 }, { date: "2035-04-10", type: "easy", distanceKm: 6 }, { date: "2035-04-15", type: "long", distanceKm: 10 },
    ]);
    const comp = await get<Ext & { compressed: { by: string; name: string } | null }>(`/api/blocks/${again.id}/replan?extend=1`);
    expect(comp).toMatchObject({ ok: true, extend: 0, compressed: { by: "block", name: "Next" } });
    expect(comp.suggestion.weeks).toHaveLength(4);
    expect(comp.diff.after.endsOn).toBe("2035-04-01");
    await app.request(`/api/blocks/${nextBlock.id}?workouts=1`, { method: "DELETE", headers: { origin: ORIGIN } });
    await app.request(`/api/blocks/${again.id}?workouts=1`, { method: "DELETE", headers: { origin: ORIGIN } });
  });

  it("caps the road's build weeks at the race's peakKm and re-projects the stored skeleton (docs/decisions/fartlek-long-run-ceiling.md)", async () => {
    const db = createDb(":memory:"), a = createApp(db, config);
    const g = async <T>(p: string) => (await a.request(p)).json() as Promise<T>;
    await a.request("/api/settings");
    const S = addDays(weekStartOf(todayIn("Europe/Stockholm"), "monday"), 7);
    const fields = { name: "Vårmaran", date: addDays(S, 15 * 7 + 6), distanceKm: 42.195, priority: "A" };
    const [race] = await (await a.request("/api/races", json(fields))).json() as { id: number }[];
    type S2 = { road: { cap: { km: number | null; suggestedKm: number | null } }; racePlan: { chunks: { weeks: number; kind: string; blockKind?: string }[]; now: number };
      suggestion: { weeks: { role: string; items: unknown[] }[] }; replaces: { id: number }[] };
    const s = await g<S2>(`/api/plan/block-suggest?startWeek=${S}`);
    expect(s.road.cap).toMatchObject({ km: null, suggestedKm: null }); // no proven week yet
    const blocks = s.racePlan.chunks.slice(0, s.racePlan.now).map((c) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind }));
    await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks: s.suggestion.weeks.map((w) => w.items), roles: s.suggestion.weeks.map((w) => w.role), blocks, replace: [] }));
    const builds = () => repo.planWeeksOf(db, 1, race.id).filter((r) => r.km != null && r.role === "build").map((r) => r.km!);
    expect(Math.max(...builds())).toBeGreaterThan(12);
    await a.request(`/api/races/${race.id}`, json({ ...fields, peakKm: 12 }, "PUT"));
    expect(Math.max(...builds())).toBeLessThanOrEqual(12);
    expect((await g<S2>(`/api/plan/block-suggest?startWeek=${addDays(S, 28)}`)).road.cap.km).toBe(12);
    // An edit that doesn't send the cap keeps it.
    await a.request(`/api/races/${race.id}`, json({ ...fields, goalSeconds: 3 * 3600 }, "PUT"));
    expect(repo.listRaces(db, 1)[0].peakKm).toBe(12);
  });

  it("plans the road to an A marathon as a skeleton: shown, stored with the block, undone, dropped with the race (docs/decisions/fartlek-race-plan-skeleton.md)", async () => {
    const fresh = () => { const db = createDb(":memory:"); return { db, app: createApp(db, config) }; };
    const g = async <T>(a: ReturnType<typeof createApp>, p: string) => (await a.request(p)).json() as Promise<T>;
    const today = todayIn("Europe/Stockholm");
    const S = addDays(weekStartOf(today, "monday"), 7);
    const raceOn = (weeks: number) => addDays(S, (weeks - 1) * 7 + 6);
    type Road = { weeks: { weekStart: string; source: string; km: number | null }[]; short: { minWeeks: number } | null; lengths: { base: number; build: number; specific: number; taper: number }; stored: boolean };
    type S2 = { ok: boolean; road: Road | null; farRace: { planFrom: string } | null; toward?: { name: string; week: number; of: number; phase: string; lengths: Road["lengths"] } | null; racePlan: { chunks: { weeks: number; kind: string; blockKind?: string }[]; now: number } | null;
      suggestion: { weeks: { weekStart: string; role: string; items: unknown[] }[] }; replaces: { id: number }[] };

    const { db, app: a } = fresh();
    await a.request("/api/settings");
    const [race] = await (await a.request("/api/races", json({ name: "Vårmaran", date: raceOn(16), distanceKm: 42.195, priority: "A" }))).json() as { id: number }[];
    const s = await g<S2>(a, `/api/plan/block-suggest?startWeek=${S}`);
    expect(s.ok).toBe(true);
    expect(s.road!.weeks).toHaveLength(16 + 4);
    // 16 weeks out: two 2:1 blocks bring the road in phase (never 1:1), then the 3:1 into the template, the form peak 3:1 and
    // the 0:2 taper (docs/decisions/fartlek-phased-road.md).
    expect(s.racePlan!.chunks.map((c) => c.weeks)).toEqual([3, 3, 4, 4, 2]);
    expect(s.road!.weeks.slice(0, 3).map((w) => w.source)).toEqual(["now", "now", "now"]);
    expect(s.road!.weeks.slice(3).every((w) => w.source === "skeleton" && (w.km ?? 0) > 0)).toBe(true);
    expect(s.racePlan!.chunks[0].blockKind).toBe("base");
    // Skapa block says what the block is instead of asking for a goal (docs/decisions/fartlek-phased-road.md, step 2),
    // also while a plain block is chosen, so Justera can offer the way back.
    expect(s.toward).toMatchObject({ name: "Vårmaran", week: 1, of: 16, phase: "base", lengths: { base: 2, build: 6, specific: 6, taper: 2 } });
    expect((await g<S2>(a, `/api/plan/block-suggest?startWeek=${S}&goal=none`)).toward).toMatchObject({ name: "Vårmaran", week: 1 });

    // A target set before in one of the block's weeks goes; the block's weeks hold the block's targets.
    const w2 = addDays(S, 7);
    await a.request(`/api/targets/${w2}`, json({ km: 99, note: "old" }, "PUT"));
    const weeks = s.suggestion.weeks.map((w) => w.items), roles = s.suggestion.weeks.map((w) => w.role);
    const blocks = s.racePlan!.chunks.slice(0, s.racePlan!.now).map((c) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind }));
    const r = await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks, roles, blocks, replace: s.replaces.map((x) => x.id) }));
    expect(r.status).toBe(200);
    const made = await r.json() as { id: number; blockIds: number[]; ids: number[]; removed: unknown[]; targetsBefore: unknown[]; planBefore: unknown[] };
    expect(made.planBefore).toEqual([]);
    const rows = repo.planWeeksOf(db, 1, race.id);
    expect(rows).toHaveLength(20);
    expect(rows.slice(0, 3).every((x) => x.km == null)).toBe(true);
    const targets = repo.getTargets(db, 1, S, addDays(S, 21));
    expect(targets.get(w2)?.note).not.toBe("old");
    expect(targets.get(w2)?.km).not.toBe(99);
    expect((await g<{ kind: string }[]>(a, "/api/blocks").then((x) => (x as unknown as { blocks: { kind: string }[] }).blocks.map((b) => b.kind)))).toEqual(["base"]);

    // Undo: plan rows and targets as they were.
    const undo = await a.request("/api/plan/block-suggest/undo", json({ id: made.id, blockIds: made.blockIds, ids: made.ids, restore: made.removed, targetsBefore: made.targetsBefore, planBefore: made.planBefore }));
    expect(undo.status, await undo.clone().text()).toBe(200);
    expect(repo.planWeeksOf(db, 1, race.id)).toEqual([]);
    expect(repo.getTargets(db, 1, w2, w2).get(w2)).toMatchObject({ km: 99, note: "old" });

    // A skeleton row is never planned load: tolerance and the weeks before stay.
    const seedOf = async () => {
      const { kmBefore, tolerance } = (await g<{ seed: { kmBefore: number[]; tolerance: unknown } }>(a, `/api/plan/block-suggest?startWeek=${addDays(S, 28)}`)).seed;
      return { kmBefore, tolerance };
    };
    const before = await seedOf();
    db.$client.prepare("insert into race_plan_weeks (user_id, week_start, race_id, phase, role, km, long_km, computed_on) values (1, ?, ?, 'base', 'build', 80, 20, ?)").run(addDays(S, 21), race.id, today);
    expect(await seedOf()).toEqual(before);

    // Written again, then a new goal keeps the rows, a new date drops them; deleting the race drops them and keeps the block.
    await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks, roles, blocks, replace: s.replaces.map((x) => x.id) }));
    expect(repo.planWeeksOf(db, 1, race.id).length).toBeGreaterThan(0);
    const fields = { name: "Vårmaran", date: raceOn(16), distanceKm: 42.195, priority: "A" };
    await a.request(`/api/races/${race.id}`, json({ ...fields, goalSeconds: 3 * 3600 }, "PUT"));
    expect(repo.planWeeksOf(db, 1, race.id).length).toBeGreaterThan(0);
    await a.request(`/api/races/${race.id}`, json({ ...fields, date: raceOn(17) }, "PUT"));
    expect(repo.planWeeksOf(db, 1, race.id)).toEqual([]);
    await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks, roles, blocks, replace: [] }));
    await a.request(`/api/races/${race.id}`, { method: "DELETE" });
    expect(repo.planWeeksOf(db, 1, race.id)).toEqual([]);
    expect(repo.listBlocks(db, 1).length).toBeGreaterThan(0);

    // Further out than the window: when the plan starts, no road. A 10K A race: no road (only marathon and half).
    const far = fresh();
    await far.app.request("/api/settings");
    await far.app.request("/api/races", json({ name: "Höstmaran", date: raceOn(44), distanceKm: 42.195, priority: "A" }));
    const f = await g<S2>(far.app, `/api/plan/block-suggest?startWeek=${S}`);
    expect(f.road).toBeNull();
    expect(f.farRace!.planFrom).toBe(addDays(S, (44 - 40) * 7));
    const ten = fresh();
    await ten.app.request("/api/settings");
    await ten.app.request("/api/races", json({ name: "Milen", date: raceOn(20), distanceKm: 10, priority: "A" }));
    expect((await g<S2>(ten.app, `/api/plan/block-suggest?startWeek=${S}`)).road).toBeNull();

    // Ten weeks to a marathon: short, base gone, the 8-week template kept and 2 build weeks before it.
    const short = fresh();
    await short.app.request("/api/settings");
    await short.app.request("/api/races", json({ name: "Snabbmaran", date: raceOn(10), distanceKm: 42.195, priority: "A" }));
    const sh = await g<S2>(short.app, `/api/plan/block-suggest?startWeek=${S}`);
    expect(sh.road!.short!.minWeeks).toBe(12);
    expect(sh.road!.lengths).toEqual({ base: 0, build: 2, specific: 6, taper: 2 });
  });

  it("keeps a base week's rotating session, hills on a treadmill and a spiced long run through saving (docs/decisions/fartlek-phased-road.md, steps 5 and 6)", async () => {
    const db = createDb(":memory:"), a = createApp(db, config);
    await a.request("/api/settings");
    const S = addDays(weekStartOf(todayIn("Europe/Stockholm"), "monday"), 7);
    const week = (k: number, focus: string) => [{ date: addDays(S, k * 7 + 1), type: "threshold", km: 10, focus }, { date: addDays(S, k * 7 + 6), type: "long", km: 16, ...(k === 0 ? { spice: "hilly" } : {}) }];
    // Hill repeats on a treadmill keep their focus (step 5's "Löpband i lutning"); a treadmill flag on anything else is dropped.
    const onBelt = (ws: Record<string, unknown>[]) => ws.map((x) => (x.focus ? { ...x, treadmill: true } : x));
    const r = await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks: [onBelt(week(0, "hills")), onBelt(week(1, "fartlek")), week(2, "tempo")], name: "Bas" }));
    expect(r.status, await r.clone().text()).toBe(200);
    const saved = repo.listWorkouts(db, 1, S, addDays(S, 20)).filter((w) => w.focus);
    // Hills as intervals, fartlek as fartlek, tempo as threshold, each with its focus.
    // A long run's spice (step 6) is kept the same way.
    expect(saved.map((w) => [w.type, w.focus])).toEqual([["intervals", "hills"], ["long", "hilly"], ["fartlek", "fartlek"], ["threshold", "tempo"]]);
    expect(saved.map((w) => !!w.treadmill)).toEqual([true, false, false, false]);
  });

  it("offers to spice the week's easy long run on Idag and saves the choice to the workout (docs/decisions/fartlek-phased-road.md, step 6)", async () => {
    const db2 = createDb(":memory:"), a = createApp(db2, config);
    const today = todayIn(((await (await a.request("/api/settings")).json()) as { timezone: string }).timezone);
    const ws = weekStartOf(today, "monday");
    await a.request("/api/thresholds", json({ effectiveDate: addDays(today, -30), paceSecPerKm: 270, hr: 170 }));
    const long = await (await a.request("/api/workouts", json({ date: addDays(ws, 6), type: "long", distanceKm: 24 }))).json() as { id: number };
    type Home = { spice: { workout: { id: number }; km: number; mp: number; fastKm: number } | null };
    const home = await (await a.request("/api/home")).json() as Home;
    // Every other week by the calendar, only for an easy long run of at least SPICE.fromKm.
    if (spiceWeek(ws)) expect(home.spice).toMatchObject({ workout: { id: long.id }, km: 24, fastKm: 3 });
    else expect(home.spice).toBeNull();
    // Saving a choice writes its steps at marathon pace and the choice; the km stay.
    const r = await a.request(`/api/workouts/${long.id}/spice`, json({ spice: "progressive" }));
    expect(r.status, await r.clone().text()).toBe(200);
    const w = await r.json() as { distanceKm: number; focus: string; steps: { items: { kind: string; step: { target: { kind: string; secPerKm?: number } } }[] } };
    expect(w).toMatchObject({ distanceKm: 24, focus: "progressive" });
    // The pace is marathon pace from threshold (no A race), the same the plan's offers use.
    expect(w.steps.items.at(-1)!.step.target).toEqual({ kind: "pace", secPerKm: Math.round(mpFromThreshold(270)) });
    // Hilly has no steps; null puts the easy long run back.
    expect(await (await a.request(`/api/workouts/${long.id}/spice`, json({ spice: "hilly" }))).json()).toMatchObject({ focus: "hilly", steps: null });
    expect(await (await a.request(`/api/workouts/${long.id}/spice`, json({ spice: null }))).json()).toMatchObject({ focus: null, steps: null, distanceKm: 24 });
    // Not on a run that is not an easy long run.
    const easy = await (await a.request("/api/workouts", json({ date: addDays(ws, 6), type: "easy", distanceKm: 8 }))).json() as { id: number };
    expect((await a.request(`/api/workouts/${easy.id}/spice`, json({ spice: "hilly" }))).status).toBe(400);
  });

  it("fits an A plan's first blocks so a B race before the template lands on a lighter week (docs/decisions/fartlek-phased-road.md, 9)", async () => {
    const db2 = createDb(":memory:"), a = createApp(db2, config);
    await a.request("/api/settings");
    const S = addDays(weekStartOf(todayIn("Europe/Stockholm"), "monday"), 7);
    const raceOn = (weeks: number) => addDays(S, (weeks - 1) * 7 + 6);
    type S2 = { ok: boolean; racePlan: { chunks: { weeks: number; kind: string; roles: string[] }[]; now: number } | null; suggestion: { weeks: { role: string }[] } };
    await a.request("/api/races", json({ name: "Vårmaran", date: raceOn(24), distanceKm: 42.195, priority: "A" }));
    const plain = await (await a.request(`/api/plan/block-suggest?startWeek=${S}`)).json() as S2;
    // A B half 16 weeks out (the A race week = 1): week 9 of the plan, where the plain blocks have no lighter week.
    await a.request("/api/races", json({ name: "Halvan", date: raceOn(9), distanceKm: 21.0975, priority: "B" }));
    const s = await (await a.request(`/api/plan/block-suggest?startWeek=${S}`)).json() as S2;
    expect(s.ok).toBe(true);
    const roles = s.racePlan!.chunks.flatMap((c) => c.roles);
    const out = (wip: number) => roles[24 - wip];
    expect(out(16)).toBe("lighter");
    expect(plain.racePlan!.chunks.flatMap((c) => c.roles)[24 - 16]).toBe("build");
    expect([out(7), out(3)]).toEqual(["lighter", "lighter"]);
    // A block ends on the half's week, so its recovery is in the next block; without the half the blocks were not cut there.
    let end = 0;
    expect(s.racePlan!.chunks.some((c) => (end += c.weeks) === 9)).toBe(true);
  });

  it("caps only the first block after a break, not every block planned ahead of it (docs/decisions/fartlek-race-plan-skeleton.md)", async () => {
    // Nothing run: a break. The block that starts next is the way back; a block after it starts from the planned weeks.
    const db = createDb(":memory:"), a = createApp(db, config);
    const g = async <T>(p: string) => (await a.request(p)).json() as Promise<T>;
    const S = addDays(weekStartOf(todayIn("Europe/Stockholm"), "monday"), 7);
    await a.request("/api/settings");
    await a.request("/api/races", json({ name: "Halvan", date: addDays(S, 19 * 7 + 5), distanceKm: 21.0975, priority: "A" }));
    type Sug = { suggestion: { weeks: { items: unknown[]; role: string }[] }; racePlan: { chunks: { weeks: number; kind: string; blockKind?: string }[]; now: number } | null; replaces: { id: number }[]; seed: { backKm?: number | null } };
    const first = await g<Sug>(`/api/plan/block-suggest?startWeek=${S}`);
    const n = first.suggestion.weeks.length;
    const next = addDays(S, n * 7);
    const blocks = first.racePlan!.chunks.slice(0, first.racePlan!.now).map((c) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind }));
    const r = await a.request("/api/plan/block-suggest", json({ startWeek: S, weeks: first.suggestion.weeks.map((w) => w.items), roles: first.suggestion.weeks.map((w) => w.role), blocks, replace: first.replaces.map((x) => x.id) }));
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await g<Sug>(`/api/plan/block-suggest?startWeek=${next}`)).seed.backKm ?? null).toBeNull();
  });

  it("re-plans the weeks after an A half inside a block as recovery, not lighter (docs/decisions/fartlek-post-race-recovery.md)", async () => {
    const made = await makeBlock({ kind: "base", name: "Half block", startWeek: "2037-01-05", weeks: 4 }, [
      { date: "2037-01-06", type: "easy", distanceKm: 6 }, { date: "2037-01-08", type: "threshold", distanceKm: 9 }, { date: "2037-01-10", type: "long", distanceKm: 15 },
      { date: "2037-01-13", type: "easy", distanceKm: 6 }, { date: "2037-01-15", type: "threshold", distanceKm: 9 }, { date: "2037-01-17", type: "long", distanceKm: 15 },
      { date: "2037-01-20", type: "easy", distanceKm: 6 }, { date: "2037-01-27", type: "easy", distanceKm: 6 },
    ]);
    const race = await (await app.request("/api/races", json({ date: "2037-01-18", name: "Test half", distanceKm: 21.1, priority: "A" }))).json() as { id: number };
    const re = await get<{ ok: boolean; suggestion: { weeks: { role: string }[] } }>(`/api/blocks/${made.id}/replan`);
    expect(re.ok).toBe(true);
    expect(re.suggestion.weeks.map((w) => w.role)).toEqual(["taper", "race", "recovery", "recovery"]);
    await app.request(`/api/races/${race.id}`, { method: "DELETE" });
    await app.request(`/api/blocks/${made.id}`, { method: "DELETE" });
  });

  it("next week counts today's session that hasn't been run yet", async () => {
    // Planned for today and not synced yet: it is neither history nor plan-from-tomorrow, but it still happens.
    type Seed = { seed: { ctl: number; atl: number; kmBefore: number[] } };
    const s = await get<{ timezone: string }>("/api/settings");
    const today = todayIn(s.timezone);
    const before = (await get<Seed>("/api/plan/next-week")).seed;
    const w = await (await app.request("/api/workouts", json({ date: today, type: "threshold", durationMin: 50 }))).json() as { id: number };
    const after = (await get<Seed>("/api/plan/next-week")).seed;
    expect(after.kmBefore.at(-1)! - before.kmBefore.at(-1)!).toBeCloseTo(50 / 6, 1);
    expect(after.ctl - after.atl).toBeLessThan(before.ctl - before.atl);
    await app.request(`/api/workouts/${w.id}`, { method: "DELETE", headers: { origin: ORIGIN } });
  });

  it("workout steps: stored, amount derived, dropped by a non-running type", async () => {
    type W = { id: number; distanceKm: number | null; durationMin: number | null; steps: { items: unknown[] } | null };
    await app.request("/api/thresholds", json({ effectiveDate: "2032-01-01", paceSecPerKm: 255, hr: 169 }));
    const refs = await get<{ thresholdPace: number }>("/api/workouts/step-refs?date=2032-02-03");
    expect(refs).toMatchObject({ thresholdPace: 255, thresholdHr: 169 });

    const bad = await app.request("/api/workouts", json({ date: "2032-02-03", type: "threshold", stepsText: "3x8 min @trsökel" }));
    expect(bad.status).toBe(400);
    const w = await (await app.request("/api/workouts", json({ date: "2032-02-03", type: "threshold", distanceKm: 5, stepsText: "2 km lugnt, 3x8 min @tröskel / 2 min jogg, 1.5 km lugnt" }))).json() as W;
    expect(w.steps?.items).toHaveLength(3);
    expect(w.distanceKm).toBeGreaterThan(9); // derived from the steps, not the 5 sent
    expect(w.durationMin).toBeNull();

    // Steps again, then a copy keeps them and a type without running drops them.
    const again = await (await app.request(`/api/workouts/${w.id}`, json({ stepsText: "20 min lugnt, 20 min @tröskel" }, "PATCH"))).json() as W;
    expect(again).toMatchObject({ durationMin: 40 });
    expect(again.distanceKm).toBeGreaterThan(40 / 6); // a timed session keeps its km too
    const copy = await (await app.request(`/api/workouts/${w.id}/copy`, json({ date: "2032-02-05" }))).json() as W;
    expect(copy.steps).toEqual(again.steps);
    const cross = await (await app.request(`/api/workouts/${w.id}`, json({ type: "cross" }, "PATCH"))).json() as W;
    expect(cross.steps).toBeNull();
    expect((await app.request(`/api/workouts/${w.id}`, json({ stepsText: "20 min lugnt" }, "PATCH"))).status).toBe(400);
  });

  it("structured sessions: the activity shows each step, a split fixes a forgotten lap, the plan chip gets the reps", async () => {
    type Planned = { workout: { id: number; steps: unknown }; match: { ok: boolean; workTotal: number; workJudged: number; steps: { status: string; merged: { lap: number; at: number } | null }[]; splits: number[] } };
    await app.request("/api/demo", json({}));
    const from = new Date(Date.now() - 35 * 864e5).toISOString().slice(0, 10);
    const plan = await get<{ weeks: { sessions: { workout: { date: string; steps: unknown }; activity: { id: string } | null; stepSummary?: { workIn: number; workTotal: number } }[] }[] }>(`/api/plan?from=${from}`);
    const done = plan.weeks.flatMap((w) => w.sessions).filter((s) => s.workout.steps && s.activity);
    expect(done.length).toBeGreaterThan(0);
    for (const s of done) expect(s.stepSummary?.workTotal).toBeGreaterThan(0);

    const latest = await get<{ id: string | null }>("/api/activities/latest-structured");
    expect(done.map((x) => x.activity!.id)).toContain(latest.id);
    const id = encodeURIComponent(done[0].activity!.id);
    const detail = await get<{ planned: Planned }>(`/api/activities/${id}`);
    expect(detail.planned.match.ok).toBe(true);
    expect(detail.planned.match.workJudged).toBe(detail.planned.match.workTotal);

    const res = await app.request(`/api/activities/${id}/splits`, json({ atS: 600 }));
    const split = await res.json() as { planned: Planned };
    expect(split.planned.match.splits).toEqual([600]);
    const undo = await (await app.request(`/api/activities/${id}/splits`, json({}, "DELETE"))).json() as { planned: Planned };
    expect(undo.planned.match.splits).toEqual([]);

    // The laps fit, so the stream has nothing to offer; taking a set of step changes replaces the splits.
    expect((detail.planned as Planned & { suggestion: unknown }).suggestion).toBeNull();
    await app.request(`/api/activities/${id}/splits`, json({ atS: 900 }));
    const all = await (await app.request(`/api/activities/${id}/splits`, json({ all: [600, 300, 300] }))).json() as { planned: Planned };
    expect(all.planned.match.splits).toEqual([300, 600]);
    expect((await app.request(`/api/activities/${id}/splits`, json({ all: [] }))).status).toBe(400);
    expect((await app.request(`/api/activities/${id}/splits`, json({ all: ["x"] }))).status).toBe(400);
    await app.request(`/api/activities/${id}/splits`, json({}, "DELETE"));

    // Last week's demo threshold run has auto-laps only: the stream offers the steps, and taking them judges every rep.
    type Suggested = { planned: Planned & { suggestion: { splits: number[]; preview: { workTotal: number } } | null } };
    const auto = done.filter((x) => x.workout.date >= new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)).map((x) => encodeURIComponent(x.activity!.id));
    const offered = (await Promise.all(auto.map(async (x) => [x, await get<Suggested>(`/api/activities/${x}`)] as const))).find(([, d]) => d.planned.suggestion);
    expect(offered).toBeDefined();
    const [autoId, autoDetail] = offered!;
    expect(autoDetail.planned.suggestion!.splits).toHaveLength(6);
    const taken = await (await app.request(`/api/activities/${autoId}/splits`, json({ all: autoDetail.planned.suggestion!.splits }))).json() as Suggested;
    expect(taken.planned.suggestion).toBeNull();
    expect(taken.planned.match.workJudged).toBe(3);
  });

  it("gym: own routines follow their last session, own exercises, statistics against the run week", async () => {
    const db = createDb(":memory:");
    const a = createApp(db, config);
    await a.request("/api/settings");
    const layout = [{ exercise: "bench_press", slot: "push", scheme: { sets: 3, low: 5, high: 8 } }, { exercise: "x:Sled push", slot: null, scheme: { sets: 2, low: 20, high: 30 } }];
    type Routine = { id: number; name: string; tag: string; entries: { exercise: string; scheme: { sets: number } }[] };
    // A routine needs a name and a valid layout; the tag says what it trains.
    expect((await a.request("/api/gym/routines", json({ name: "", entries: layout }))).status).toBe(400);
    expect((await a.request("/api/gym/routines", json({ name: "Push", tag: "arms", entries: layout }))).status).toBe(400);
    const made = await a.request("/api/gym/routines", json({ name: "Push day", tag: "upper", entries: layout }));
    expect(made.status).toBe(201);
    const r = await made.json() as Routine;
    expect(r).toMatchObject({ name: "Push day", tag: "upper", entries: [{ exercise: "bench_press" }, { exercise: "x:Sled push" }] });
    // Renamed and retagged without touching the layout.
    expect(await (await a.request(`/api/gym/routines/${r.id}`, json({ name: "Push", tag: "full" }, "PUT"))).json()).toMatchObject({ name: "Push", tag: "full", entries: [{}, {}] });
    expect((await a.request("/api/gym/routines/999", json({ name: "Nope" }, "PUT"))).status).toBe(404);

    // A session started from the routine makes its layout the routine's, and the history names the routine.
    const session = { clientId: "routine-session-1", date: "2026-11-30", startedAt: Date.parse("2026-11-30T17:00:00Z"), finishedAt: Date.parse("2026-11-30T17:50:00Z"), template: null, feel: null, workoutId: null, routineId: r.id,
      layout: [{ ...layout[0], scheme: { sets: 4, low: 5, high: 8 } }],
      entries: [{ exercise: "bench_press", slot: "push", sets: [{ kind: "work", kg: 60, reps: 6, seconds: null }, { kind: "work", kg: 60, reps: 6, seconds: null }] }] };
    expect((await a.request("/api/gym/sessions", json(session))).status).toBe(201);
    const [after] = await (await a.request("/api/gym/routines")).json() as Routine[];
    expect(after.entries).toEqual([{ exercise: "bench_press", slot: "push", scheme: { sets: 4, low: 5, high: 8 } }]);
    const [listed] = await (await a.request("/api/gym/sessions")).json() as { routineId: number; routineName: string }[];
    expect(listed).toMatchObject({ routineId: r.id, routineName: "Push" });
    type Day = { routines: Routine[]; own: unknown[]; keyTomorrow: string | null };
    expect((await (await a.request("/api/gym?date=2026-11-30")).json() as Day).routines.map((x) => x.name)).toEqual(["Push"]);

    // Own exercises: described by name, replaced when described again; a bad one is refused.
    expect((await a.request("/api/gym/exercises", json({ name: "Sled push", load: "lbs", pattern: "push", step: 5 }, "PUT"))).status).toBe(400);
    await a.request("/api/gym/exercises", json({ name: "Sled push", load: "kg", pattern: "knee_double", step: 10 }, "PUT"));
    await a.request("/api/gym/exercises", json({ name: "  Sled   push ", load: "kg", pattern: "knee_double", step: 5 }, "PUT"));
    expect(await (await a.request("/api/gym/exercises")).json()).toEqual([{ name: "Sled push", load: "kg", pattern: "knee_double", step: 5 }]);
    expect((await (await a.request("/api/gym?date=2026-11-30")).json() as Day).own).toHaveLength(1);

    // Statistics: a heavy leg session the day before a threshold session is counted; the own exercise counts as legs now.
    await a.request("/api/workouts", json({ date: "2026-12-03", type: "threshold", distanceKm: 9 }));
    await a.request("/api/workouts", json({ date: "2026-12-02", type: "strength" }));
    await a.request("/api/gym/sessions", json({ ...session, clientId: "routine-session-2", date: "2026-12-02", routineId: null, layout: null,
      entries: [{ exercise: "x:Sled push", slot: null, sets: [{ kind: "work", kg: 80, reps: 20, seconds: null }] }, { exercise: "bench_press", slot: "push", sets: [{ kind: "work", kg: 62.5, reps: 5, seconds: null }] }] }));
    expect((await (await a.request("/api/gym?date=2026-12-02")).json() as Day).keyTomorrow).toBe("threshold");
    type Stats = { sessions: number; planned: number; minutes: number; legSessions: number; legsBeforeKey: number; easyAfter: number; weeks: { start: string; done: number; planned: number }[]; lifts: { exercise: string; first: number; last: number }[] };
    const st = await (await a.request("/api/gym/stats?to=2026-12-06&weeks=2")).json() as Stats;
    expect(st).toMatchObject({ sessions: 2, planned: 2, minutes: 50, legSessions: 1, legsBeforeKey: 1, easyAfter: 1 });
    expect(st.weeks.map((w) => [w.start, w.done, w.planned])).toEqual([["2026-11-23", 0, 0], ["2026-11-30", 2, 2]]);
    expect(st.lifts).toEqual([expect.objectContaining({ exercise: "bench_press", first: 60, last: 62.5 })]);

    // Deleting the routine keeps its sessions.
    await a.request(`/api/gym/routines/${r.id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect(await (await a.request("/api/gym/routines")).json()).toEqual([]);
    expect(((await (await a.request("/api/gym/sessions")).json()) as unknown[])).toHaveLength(2);
  });

  it("gym: suggested template from the run week, save once per client id, last time, improvements, Bolt import", async () => {
    const db = createDb(":memory:");
    const a = createApp(db, config);
    await a.request("/api/settings");
    const day = "2026-11-23";
    await a.request("/api/workouts", json({ date: day, type: "strength" }));
    await a.request("/api/workouts", json({ date: "2026-11-27", type: "threshold", distanceKm: 9 }));
    type Day = { planned: { type: string } | null; suggested: { id: string; why: { key: string } }; last: Record<string, { date: string; sets: { kg: number; reps: number }[] }>; logged: unknown[]; recent: { done: number; planned: number } };
    const d0 = await (await a.request(`/api/gym?date=${day}`)).json() as Day;
    expect(d0.planned?.type).toBe("strength");
    // One planned gym session this week: full body. A second one makes it A/B again.
    expect(d0.suggested).toMatchObject({ id: "F", why: { key: "gym.why.oncePerWeek" } });
    await a.request("/api/workouts", json({ date: "2026-11-25", type: "strength" }));
    expect((await (await a.request(`/api/gym?date=${day}`)).json() as Day).suggested).toMatchObject({ id: "A", why: { key: "gym.why.legsBefore" } });
    expect(d0.last).toEqual({});

    const session = { clientId: "test-session-1", date: day, startedAt: 1, finishedAt: 2, template: "A", feel: "none", workoutId: null, entries: [
      { exercise: "stiff_leg_deadlift", slot: "hinge", sets: [{ kind: "warmup", kg: 40, reps: 10, seconds: null }, { kind: "work", kg: 60, reps: 10, seconds: null }, { kind: "work", kg: 60, reps: 10, seconds: null }] },
    ] };
    const first = await a.request("/api/gym/sessions", json(session));
    expect(first.status).toBe(201);
    const again = await a.request("/api/gym/sessions", json(session));
    expect(again.status).toBe(200);
    const firstId = (await first.json() as { id: number }).id;
    expect((await again.json() as { id: number }).id).toBe(firstId);
    expect((await a.request("/api/gym/sessions", json({ ...session, clientId: "x" }))).status).toBe(400);

    const d1 = await (await a.request(`/api/gym?date=${day}`)).json() as Day;
    expect(d1.logged).toHaveLength(1);
    // Two days later, with the A session done this week: no full body again, B after A.
    const d25 = await (await a.request(`/api/gym?date=2026-11-25`)).json() as Day & { gaps: { pattern: string; exercise: string }[] };
    expect(d25.suggested.id).toBe("B");
    // Only a hinge was trained: calves come first among the gaps B doesn't cover.
    expect(d25.gaps[0]).toEqual({ pattern: "calf", exercise: "seated_calf_raise" });
    expect(d25.gaps.length).toBeLessThanOrEqual(2);
    expect(d1.last.stiff_leg_deadlift).toEqual({ date: day, sets: [{ kind: "work", kg: 60, reps: 10, seconds: null }, { kind: "work", kg: 60, reps: 10, seconds: null }] });
    expect(d1.logged).toHaveLength(1);
    expect(d1.recent).toEqual({ done: 1, planned: 1 });
    // The day after an A session, B is next.
    expect((await (await a.request("/api/gym?date=2026-11-25")).json() as Day).suggested.id).toBe("B");

    const better = await (await a.request("/api/gym/sessions", json({ ...session, clientId: "test-session-2", date: "2026-11-30", entries: [{ exercise: "stiff_leg_deadlift", slot: "hinge", sets: [{ kind: "work", kg: 62.5, reps: 8, seconds: null }] }] }))).json() as { improvements: { exercise: string; kg: number }[] };
    expect(better.improvements).toEqual([expect.objectContaining({ exercise: "stiff_leg_deadlift", kg: 2.5 })]);

    // The runner's own version of a template: the layout of the last finished session on it, skipped exercises included.
    type Layouts = { layouts: Record<string, { date: string; entries: { exercise: string; slot: string | null; scheme: { sets: number } }[] }> };
    expect((await (await a.request(`/api/gym?date=${day}`)).json() as Layouts).layouts).toEqual({});
    const layout = [{ exercise: "single_leg_rdl", slot: "hinge", scheme: { sets: 4, low: 8, high: 10 } }, { exercise: "seated_calf_raise", slot: "calf", scheme: { sets: 3, low: 12, high: 15 } }];
    expect((await a.request("/api/gym/sessions", json({ ...session, clientId: "test-session-3", date: "2026-12-02", layout }))).status).toBe(201);
    expect((await a.request("/api/gym/sessions", json({ ...session, clientId: "test-session-4", layout: [{ exercise: "x", scheme: { sets: -1 } }] }))).status).toBe(400);
    const own = (await (await a.request("/api/gym?date=2026-12-07")).json() as Layouts).layouts;
    expect(own).toEqual({ A: { date: "2026-12-02", entries: layout } });
    // Warm-up and cool-down sets: stored with the session and its layout, never counted as last time.
    const withExtras = [{ ...layout[0], warmup: [{ kg: 20, reps: 10, seconds: null }], cooldown: [{ kg: 10, reps: 15, seconds: null }] }];
    const res5 = await a.request("/api/gym/sessions", json({ ...session, clientId: "test-session-5", template: null, date: "2026-12-03", layout: withExtras, entries: [
      { exercise: "single_leg_rdl", slot: "hinge", sets: [{ kind: "warmup", kg: 20, reps: 10, seconds: null }, { kind: "work", kg: 30, reps: 8, seconds: null }, { kind: "cooldown", kg: 10, reps: 15, seconds: null }] },
    ] }));
    expect(res5.status).toBe(201);
    const s5 = await (await a.request(`/api/gym/sessions/${(await res5.json() as { id: number }).id}`)).json() as { layout: unknown; entries: { sets: { kind: string }[] }[] };
    expect(s5.layout).toEqual(withExtras);
    expect(s5.entries[0].sets.map((x) => x.kind)).toEqual(["warmup", "work", "cooldown"]);
    expect((await (await a.request("/api/gym?date=2026-12-07")).json() as Day).last.single_leg_rdl.sets).toEqual([{ kind: "work", kg: 30, reps: 8, seconds: null }]);
    expect((await (await a.request("/api/gym?date=2026-12-07")).json() as Layouts).layouts).toEqual(own);
    await a.request(`/api/gym/sessions/${(s5 as unknown as { id: number }).id}`, { method: "DELETE", headers: { origin: ORIGIN } });

    // A logged session fills the planned gym session of its week until Garmin syncs; then the Garmin activity does, tied to it.
    type Plan = { weeks: { sessions: { workout: { type: string }; outcome: string; activity: { id: string } | null }[]; extras: { id: string }[] }[] };
    const gymWeek = async () => (await (await a.request("/api/plan?from=2026-11-23&to=2026-11-29")).json() as Plan).weeks[0];
    const wk = await gymWeek();
    const gymSessions = wk.sessions.filter((x) => x.workout.type === "strength");
    expect(gymSessions.map((x) => x.outcome)).toEqual(["done", "missed"]);
    expect(gymSessions[0].activity?.id).toBe(`gym:${firstId}`);
    db.insert(schema.activities).values({ userId: 1, id: "garmin-gym", name: "Strength", typeKey: "strength_training", startTimeLocal: `${day} 18:00:00`, date: day, durationS: 3000, isRun: false }).run();
    const wk2 = await gymWeek();
    expect(wk2.sessions.filter((x) => x.workout.type === "strength").map((x) => x.activity?.id)).toContain("garmin-gym");
    expect(wk2.extras).toEqual([]);
    const garminDetail = await (await a.request("/api/activities/garmin-gym")).json() as { gymSession: { date: string; entries: unknown[] } | null };
    expect(garminDetail.gymSession).toMatchObject({ date: day, entries: [expect.anything()] });
    const firstListed = (await (await a.request("/api/gym/sessions")).json() as { date: string; activityId: string | null }[]).find((x) => x.date === day);
    expect(firstListed?.activityId).toBe("garmin-gym");
    db.delete(schema.activities).run();

    const csv = 'Date,Workout Name,Exercise Name,Set,Weight,Reps,Distance,Duration,Level,Notes\n"2026-01-05 12:00:00","Upper","Bench Press (Barbell)","1","62,5","6","0","0","0",""\n"2026-01-05 12:00:00","Upper","Odd Machine","1","20","12","0","0","0",""';
    const imp = await (await a.request("/api/gym/import", json({ csv }))).json();
    expect(imp).toEqual({ added: 1, skipped: 0, sets: 2, unknown: ["Odd Machine"], rowErrors: 0 });
    expect(await (await a.request("/api/gym/import", json({ csv }))).json()).toMatchObject({ added: 0, skipped: 1 });
    expect((await a.request("/api/gym/import", json({ csv: "a,b\n1,2" }))).status).toBe(400);

    const list = await (await a.request("/api/gym/sessions")).json() as { id: number; date: string; source: string; volume: number }[];
    expect(list.map((s) => [s.date, s.source])).toEqual([["2026-12-02", "fartlek"], ["2026-11-30", "fartlek"], [day, "fartlek"], ["2026-01-05", "bolt"]]);
    expect(list[2].volume).toBe(1200);
    const full = await (await a.request(`/api/gym/sessions/${list[3].id}`)).json() as { entries: { exercise: string }[] };
    expect(full.entries.map((e) => e.exercise)).toEqual(["bench_press", "x:Odd Machine"]);
    await a.request(`/api/gym/sessions/${list[3].id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect((await a.request(`/api/gym/sessions/${list[3].id}`)).status).toBe(404);
  });

  it("gym: a race's taper spares the legs, and a Garmin gym activity with no logged session counts as done", async () => {
    const db = createDb(":memory:");
    const a = createApp(db, config);
    await a.request("/api/settings");
    type Day = { suggested: { id: string; why: { key: string; params?: Record<string, unknown> } }; taper: { name: string; priority: string } | null; garmin: { id: string; name: string; durationS: number }[]; logged: unknown[]; recent: { done: number } };
    const day = async (d: string) => (await (await a.request(`/api/gym?date=${d}`)).json()) as Day;
    const garmin = (id: string, date: string) => db.insert(schema.activities).values({ userId: 1, id, name: "Strength", typeKey: "strength_training", startTimeLocal: `${date} 18:00:00`, date, durationS: 3000, isRun: false }).run();

    // One planned gym session in the week (Monday 2026-11-23): full body until one is done.
    await a.request("/api/workouts", json({ date: "2026-11-23", type: "strength" }));
    expect((await day("2026-11-25")).suggested.id).toBe("F");
    // Done on Tuesday, known only from Garmin: the week's session is done, and it counts as full body, so upper body is next.
    garmin("g-tue", "2026-11-24");
    const wed = await day("2026-11-25");
    expect(wed.suggested).toMatchObject({ id: "B", why: { key: "gym.why.afterFull" } });
    expect(wed.recent.done).toBe(1);
    // Logged in Fartlek as upper body that day too: the same session (shared/gymlink.ts), counted once, and it was B, so legs are next.
    expect((await a.request("/api/gym/sessions", json({ clientId: "taper-test-1", date: "2026-11-24", startedAt: null, finishedAt: null, template: "B", feel: null, workoutId: null, entries: [] }))).status).toBe(201);
    const thu = await day("2026-11-26");
    expect(thu.suggested.id).toBe("A");
    expect(thu.recent.done).toBe(1);
    // A Garmin-only gym activity today: shown as done, with its length.
    garmin("g-fri", "2026-11-27");
    const fri = await day("2026-11-27");
    expect(fri.garmin).toEqual([{ id: "g-fri", name: "Strength", durationS: 3000 }]);
    expect(fri.logged).toEqual([]);
    expect((await day("2026-11-24")).garmin).toEqual([]);

    // Races: the two weeks before an A race and the last week before a B race are upper body; a C race changes nothing.
    await a.request("/api/races", json({ date: "2034-01-15", name: "Test 10k", distanceKm: 10, priority: "A" }));
    await a.request("/api/races", json({ date: "2034-03-12", name: "Test half", distanceKm: 21.1, priority: "B" }));
    await a.request("/api/races", json({ date: "2034-05-14", name: "Test 5k", distanceKm: 5, priority: "C" }));
    const inTaper = await day("2034-01-02");
    expect(inTaper.suggested).toEqual({ id: "B", why: { key: "gym.why.taper", params: { race: "Test 10k" } } });
    expect(inTaper.taper).toMatchObject({ name: "Test 10k", priority: "A" });
    expect((await day("2033-12-31")).taper).toBeNull();
    expect((await day("2034-03-04")).taper).toBeNull();
    expect((await day("2034-03-05")).suggested).toMatchObject({ id: "B", why: { key: "gym.why.taper" } });
    expect((await day("2034-05-10")).taper).toBeNull();
  });

  it("deleting training data reaches every per-user table except the account's own", () => {
    // intervals.icu rows mirror what was sent there; the next push deletes the events of wiped workouts.
    // Notification devices, the morning time and the Claude connection (OAuth tokens) are the account's settings, like the Garmin connection.
    // The Apple Health automation link is a connection too, like the calendar feed.
    const keep = new Set(["users", "sessions", "user_settings", "engine_tuning", "garmin_accounts", "intervals_accounts", "intervals_events", "calendar_feeds", "apple_push", "push_subscriptions", "morning_push", "oauth_codes", "oauth_tokens"]);
    const perUser = Object.values(schema).filter((v): v is typeof schema.laps => is(v, SQLiteTable) && "userId" in v).map((tb) => getTableName(tb));
    const wiped = new Set(repo.TRAINING_TABLES.map((tb) => getTableName(tb)));
    expect(perUser.filter((n) => !keep.has(n) && !wiped.has(n))).toEqual([]);
  });

  it("activity log: save, derive sRPE and g/h, validate, clear, and feed the fuel trend", async () => {
    const list = await get<{ items: { id: string; isRun: boolean; durationS: number }[] }>("/api/activities?limit=50");
    const long = list.items.find((a) => a.isRun && a.durationS >= 75 * 60) ?? list.items.find((a) => a.isRun && a.durationS >= 30 * 60)!;
    const url = `/api/activities/${encodeURIComponent(long.id)}`;
    const hours = long.durationS / 3600;

    expect((await app.request(`${url}/log`, json({ rpe: 11 }, "PUT"))).status).toBe(400);
    expect((await app.request(`${url}/log`, json({ carbsG: -5 }, "PUT"))).status).toBe(400);
    expect((await app.request("/api/activities/nope/log", json({ rpe: 3 }, "PUT"))).status).toBe(404);

    expect((await app.request(`${url}/log`, json({ note: "Felt good", rpe: 6, carbsG: 120, nausea: 2, bloating: 4, cramps: 1, feel: 7 }, "PUT"))).status).toBe(200);
    const d = await get<{ log: { note: string; rpe: number }; logMetrics: { srpe: number; gPerH: number; gi: number }; durability: unknown }>(url);
    expect(d.log).toMatchObject({ note: "Felt good", rpe: 6 });
    expect(d.logMetrics).toEqual({ srpe: Math.round(6 * (long.durationS / 60)), gPerH: Math.round(120 / hours), gi: 4 });

    const trends = await get<{ log: { fuel: { id: string; gi: number }[]; fuelAdvice: { action: string }; srpe?: unknown } }>("/api/trends");
    expect(trends.log.fuel.find((f) => f.id === long.id)?.gi).toBe(4);
    expect(trends.log.srpe).toBeUndefined();
    expect(trends.log.fuelAdvice.action).toBe("hold");

    expect((await app.request(`${url}/log`, json({}, "PUT"))).status).toBe(200);
    const cleared = await get<{ log: { rpe: number | null }; logMetrics: { srpe: number | null } }>(url);
    expect(cleared.log.rpe).toBeNull();
    expect(cleared.logMetrics.srpe).toBeNull();
  });

  it("best efforts, automatic CS and race predictions from the demo runs", async () => {
    type Best = { best: { pending: number; allTime: { durationS: number; paceSecPerKm: number }[]; rolling: { kind: string; currentCurve: unknown[] } } };
    const tr = await get<Best>("/api/trends");
    expect(tr.best.pending).toBe(0);
    expect(tr.best.allTime.map((p) => p.durationS)).toContain(600);
    // Longer efforts are never faster than shorter ones from the same pool.
    const p60 = tr.best.allTime.find((p) => p.durationS === 60)!.paceSecPerKm, p600 = tr.best.allTime.find((p) => p.durationS === 600)!.paceSecPerKm;
    expect(p60).toBeLessThanOrEqual(p600);
    expect(tr.best.rolling.kind).toBe("rolling");
    type Pred = { raceId: number; current: { seconds: number; model: string; estimates: { model: string }[] | null } | null; history: unknown[]; training: { weeklyKm: number | null } };
    const pr = await get<{ predictions: Pred[] }>("/api/races/predictions");
    expect(pr.predictions.length).toBeGreaterThan(0);
    expect(pr.predictions[0].history.length).toBeGreaterThan(20);
    expect(pr.predictions[0].training.weeklyKm).toBeGreaterThan(0);
    // The "From a race" calculator's column: one prediction per standard distance.
    const std = await get<{ predictions: { km: number; seconds: number | null }[] }>("/api/predictions/standard");
    expect(std.predictions.map((x) => x.km)).toEqual([5, 10, 21.0975, 42.195]);
    expect(std.predictions.find((x) => x.km === 10)!.seconds).toBeGreaterThan(0);
    // The demo marathon gets the volume- and training-based estimates.
    const races = await get<{ id: number; distanceKm: number }[]>("/api/races");
    const mara = races.find((r) => r.distanceKm > 40);
    if (mara) {
      const m = pr.predictions.find((p) => p.raceId === mara.id)!;
      expect(m.current?.model).toBe("marathon");
      expect(m.current?.estimates?.map((e) => e.model)).toEqual(expect.arrayContaining(["vickers", "tanda"]));
    }
  });

  it("critical speed: time trials and 3-minute test, validation, comparison in trends, TRIMP", async () => {
    const trials = { date: "2026-11-01", kind: "trials", efforts: [{ distanceM: 900, durationS: 180 }, { distanceM: 3000, durationS: 720 }] };
    const saved = await (await app.request("/api/cs-tests", json(trials))).json() as { id: number; csMps: number; dPrimeM: number; paceSecPerKm: number }[];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ dPrimeM: 200, paceSecPerKm: 257 });
    expect(saved[0].csMps).toBeCloseTo(3.889, 3);

    // The demo's hard runs are newer than the test, so CS comes from them and the test is shown as older.
    type CsRes = { cs: { tests: unknown[]; olderTest: { id: number } | null; latest: { source: string; paceSecPerKm: number; csMps: number; zones: { firstThreshold: { pace: number } }; comparison: { status: string; gapSecPerKm: number } | null } } };
    const t0 = await get<CsRes>("/api/trends");
    expect(t0.cs.tests).toHaveLength(1);
    expect(t0.cs.latest.source).toBe("auto");
    expect(t0.cs.olderTest?.id).toBe(saved[0].id);
    const csPace = t0.cs.latest.paceSecPerKm;
    expect(t0.cs.latest.zones.firstThreshold.pace).toBe(Math.round(1000 / (t0.cs.latest.csMps * 0.823)));

    // Garmin-style threshold faster than CS gets flagged in trends. Dated yesterday, so it is the newest one: the demo's own
    // thresholds are seeded relative to today and would win over a fixed date as time passes.
    const thrDay = addDays(todayIn("UTC"), -1);
    await app.request("/api/thresholds", json({ effectiveDate: thrDay, paceSecPerKm: csPace - 30, hr: 170 }));
    const t1 = await get<CsRes>("/api/trends");
    expect(t1.cs.latest.comparison?.status).toBe("above_cs");
    await app.request("/api/thresholds", json({ effectiveDate: thrDay, paceSecPerKm: csPace + 18, hr: 170 }));
    const t2 = await get<CsRes>("/api/trends");
    expect(t2.cs.latest.comparison).toEqual({ gapSecPerKm: 18, status: "consistent" });

    expect((await app.request("/api/cs-tests", json({ date: "2026-11-03", kind: "three_min", totalM: 900, last30M: 115 }))).status).toBe(200);
    expect((await app.request("/api/cs-tests", json({ date: "2026-11-03", kind: "three_min", totalM: 600, last30M: 115 }))).status).toBe(400);
    expect((await app.request("/api/cs-tests", json({ ...trials, efforts: [{ distanceM: 900, durationS: 180 }] }))).status).toBe(400);
    expect((await app.request("/api/cs-tests", json({ ...trials, efforts: [{ distanceM: 900, durationS: 180 }, { distanceM: 1000, durationS: 200 }] }))).status).toBe(400);
    expect((await app.request("/api/cs-tests", json({ ...trials, kind: "bogus" }))).status).toBe(400);

    const list = await get<{ id: number; kind: string }[]>("/api/cs-tests");
    expect(list.map((x) => x.kind)).toEqual(["trials", "three_min"]);
    expect((await app.request(`/api/cs-tests/${list[0].id}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect(await get<unknown[]>("/api/cs-tests")).toHaveLength(1);

    const acts = await get<{ items: { id: string; isRun: boolean }[] }>("/api/activities?limit=5");
    const detail = await get<{ metrics: { trimp: number | null; zoneSecs: number[] | null } }>(`/api/activities/${encodeURIComponent(acts.items[0].id)}`);
    const zs = detail.metrics.zoneSecs!;
    expect(detail.metrics.trimp).toBe(Math.round(zs.reduce((a, s, i) => a + (s / 60) * (i + 1), 0)));
  });

  it("races, blocks, thresholds, pain, check-ins validate input", async () => {
    expect((await app.request("/api/races", json({ name: "X", date: "2030-05-01", distanceKm: 21.0975, goalSeconds: 5700, priority: "B" }))).status).toBe(200);
    expect((await app.request("/api/races", json({ name: "", date: "2030-05-01" }))).status).toBe(400);
    expect((await app.request("/api/thresholds", json({ effectiveDate: "2030-01-01", paceSecPerKm: 281, hr: 170 }))).status).toBe(200);
    expect((await app.request("/api/pain", json({ date: "2030-01-01", area: "knee", level: 11 }))).status).toBe(400);
    expect((await app.request("/api/pain", json({ date: "2030-01-01", area: "knee", level: 3 }))).status).toBe(200);
    expect((await app.request("/api/checkins/2030-01-01", json({ soreness: 2 }, "PUT"))).status).toBe(200);
  });

  it("check-in pain: replaces the day's entry for that area, null clears the day, absent leaves it", async () => {
    const day = "2030-02-02";
    const put = (b: unknown) => app.request(`/api/checkins/${day}`, json(b, "PUT"));
    const pains = async () => ((await (await app.request("/api/trends")).json()) as { pain: { entries: { date: string; area: string; level: number }[] } }).pain.entries.filter((p) => p.date === day);
    expect((await put({ pain: { area: "knee", level: 6 } })).status).toBe(200);
    expect((await pains()).map((p) => [p.area, p.level])).toEqual([["knee", 6]]);
    expect((await put({ soreness: 3, pain: { area: "calf", level: 4 } })).status).toBe(200);
    expect((await pains()).map((p) => [p.area, p.level]).sort()).toEqual([["calf", 4], ["knee", 6]]);
    expect((await put({ pain: { area: "knee", level: 2 } })).status).toBe(200);
    expect((await pains()).map((p) => [p.area, p.level]).sort()).toEqual([["calf", 4], ["knee", 2]]);
    expect((await put({ soreness: 2 })).status).toBe(200);
    expect((await pains()).length).toBe(2);
    for (const bad of [{ area: "elbow", level: 4 }, { area: "knee", level: 11 }, { area: "knee", level: 0 }, { area: "knee", level: 2.5 }, "knee"]) {
      expect((await put({ pain: bad })).status).toBe(400);
    }
    expect((await pains()).length).toBe(2);
    expect((await put({ pain: null })).status).toBe(200);
    expect(await pains()).toEqual([]);
  });

  it("weigh-ins: one per day, validated, and a run's kcal follows the weight on its day", async () => {
    const today = todayIn("UTC");
    expect((await app.request(`/api/weights/${today}`, json({ kg: 10 }, "PUT"))).status).toBe(400);
    expect((await app.request(`/api/weights/${addDays(today, 3)}`, json({ kg: 75 }, "PUT"))).status).toBe(400);
    await app.request(`/api/weights/${addDays(today, -30)}`, json({ kg: 82.04 }, "PUT"));
    await app.request(`/api/weights/${addDays(today, -30)}`, json({ kg: 81.5 }, "PUT"));
    const mine = (l: { date: string }[]) => l.filter((w) => w.date === today || w.date === addDays(today, -30));
    const list = await (await app.request(`/api/weights/${today}`, json({ kg: 73 }, "PUT"))).json();
    expect(mine(list)).toEqual([{ date: addDays(today, -30), kg: 81.5 }, { date: today, kg: 73 }]);
    const after = await (await app.request(`/api/weights/${today}`, { method: "DELETE", headers: { origin: ORIGIN } })).json();
    expect(mine(after)).toEqual([{ date: addDays(today, -30), kg: 81.5 }]);
  });

  it("cross-site writes are blocked", async () => {
    // A "simple" cross-site request (no preflight) must be refused before the body is read.
    const r = await app.request("/api/workouts", { method: "POST", body: '{"date":"2030-01-01","type":"easy"}', headers: { "content-type": "text/plain", origin: "https://evil.example" } });
    expect(r.status).toBe(403);
  });

  it("garmin status never exposes the key", async () => {
    expect(await get("/api/garmin")).toEqual({ connected: false, source: null, light: false, syncing: false, autoSyncDue: false });
    expect((await app.request("/api/sync", json({}))).status).toBe(400);
  });

  it("delete training data", async () => {
    expect((await app.request("/api/data", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect((await get<{ hasData: boolean }>("/api/home")).hasData).toBe(false);
  });

  it("exports everything as a ZIP without keys, and deleting the account removes it all", async () => {
    const d = createDb(":memory:");
    const a = createApp(d, config);
    await a.request("/api/settings");
    await a.request("/api/demo", json({}));
    const cipher = createCipher(config.masterKey);
    d.insert(schema.intervalsAccounts).values({ userId: 1, keyEnc: cipher.encrypt("secret-key"), athleteId: "i1", connectedAt: 1 }).run();
    const res = await a.request("/api/data/export");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const doc = JSON.parse(strFromU8(files["fartlek.json"])) as { tables: Record<string, Record<string, unknown>[]>; connections: { intervalsIcu: Record<string, unknown> } };
    expect(doc.tables.activities.length).toBeGreaterThan(10);
    expect(doc.tables.activities[0]).not.toHaveProperty("userId");
    expect(doc.connections.intervalsIcu).toMatchObject({ athleteId: "i1" });
    expect(strFromU8(files["fartlek.json"])).not.toContain("keyEnc");
    expect(Object.keys(files).some((f) => f.startsWith("streams/") && !f.includes(":"))).toBe(true);

    expect(await (await a.request("/api/privacy")).json()).toEqual({ controller: null });
    const named = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev", PRIVACY_CONTROLLER: " Fartlek AB, data@example.com " } as NodeJS.ProcessEnv));
    expect(await (await named.request("/api/privacy")).json()).toEqual({ controller: "Fartlek AB, data@example.com" });

    expect((await a.request("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect(d.select().from(schema.activities).all()).toEqual([]);
    expect(d.select().from(schema.intervalsAccounts).all()).toEqual([]);
  });
});

describe("crypto", () => {
  it("round-trips with a fresh nonce and rejects tampering", () => {
    const c = createCipher("secret");
    const a = c.encrypt("my-garmin-key"), b = c.encrypt("my-garmin-key");
    expect(a).not.toBe(b);
    expect(a).not.toContain("my-garmin-key");
    expect(c.decrypt(a)).toBe("my-garmin-key");
    expect(() => createCipher("other").decrypt(a)).toThrow();
    const parts = a.split(".");
    parts[3] = Buffer.from("x").toString("base64");
    expect(() => c.decrypt(parts.join("."))).toThrow();
  });
});

function makeFit(zones?: { bounds: number[]; maxHr: number; thresholdHr: number }): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  const start = new Date("2026-11-01T07:00:00Z");
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: start, serialNumber: 1 } as unknown as M);
  for (let i = 0; i < 120; i++) {
    enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + i * 1000), heartRate: 140 + (i % 10), enhancedSpeed: 3.3, distance: i * 3.3, cadence: 85, fractionalCadence: 0.5 } as unknown as M);
  }
  const lap = (from: number, secs: number, trigger: string) => ({
    timestamp: new Date(start.getTime() + (from + secs) * 1000), startTime: new Date(start.getTime() + from * 1000), totalElapsedTime: secs, totalTimerTime: secs,
    totalDistance: secs * 3.3, avgHeartRate: 145, maxHeartRate: 149, sport: "running", avgCadence: 85, avgFractionalCadence: 0.5, totalAscent: 3, totalDescent: 1, lapTrigger: trigger,
  });
  enc.onMesg(Profile.MesgNum.LAP, lap(0, 60, "manual") as unknown as M);
  enc.onMesg(Profile.MesgNum.LAP, lap(60, 60, "distance") as unknown as M);
  if (zones) {
    enc.onMesg(Profile.MesgNum.TIME_IN_ZONE, {
      timestamp: new Date(start.getTime() + 120_000), referenceMesg: "session", referenceIndex: 0,
      hrZoneHighBoundary: zones.bounds, maxHeartRate: zones.maxHr, thresholdHeartRate: zones.thresholdHr, hrCalcType: "percentMaxHr",
    } as unknown as M);
  }
  return enc.close();
}

describe("garmin provider", () => {
  it("says Garmin is refusing the server when the token request gets a 5xx", async () => {
    const answer = (status: number) => (async () => new Response("", { status })) as unknown as typeof fetch;
    await expect(exchangeKey("https://g", "key-12345", answer(500))).rejects.toThrow(/refusing this server/);
    await expect(exchangeKey("https://g", "key-12345", answer(401))).rejects.toThrow(/rejected the API key/);
  });

  it("maps list items and body battery", () => {
    const a = mapActivity({ activityId: 42, activityName: "Tröskel", startTimeLocal: "2026-11-01 07:00:00", activityType: { typeKey: "running" }, distance: 10000, duration: 2900, averageHR: 160, hrTimeInZone_1: 10, hrTimeInZone_4: 1000 });
    expect(a).toMatchObject({ id: "garmin:42", distanceM: 10000, durationS: 2900, zoneSecs: [10, 0, 0, 1000, 0] });
    expect(maxBodyBattery({ bodyBatteryValuesArray: [[1, 40], [2, 88], [3, 60]] })).toBe(88);
    // Real shape seen 2026-11-08: descriptor list names the level column.
    expect(maxBodyBattery({
      date: "2026-11-07",
      bodyBatteryValueDescriptorDTOList: [{ bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: "timestamp" }, { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: "bodyBatteryLevel" }],
      bodyBatteryValuesArray: [[1793920320000, 6], [1793930320000, 76], [1793940320000, 80], [1793950320000, 19]],
    })).toBe(80);
    expect(dateChunks(["2026-11-01", "2026-11-02", "2026-11-03"], 2)).toEqual([["2026-11-01", "2026-11-02"], ["2026-11-03", "2026-11-03"]]);
  });

  it("parses a zipped FIT into laps and a 5 s stream", () => {
    const fit = makeFit();
    const d = parseFit(zipSync({ "42_ACTIVITY.fit": fit }));
    expect(d.laps).toEqual([
      { index: 0, distanceM: 198, durationS: 60, avgHr: 145, startS: 0, trigger: "manual", maxHr: 149, cadence: 171, elevGain: 3, elevLoss: 1 },
      { index: 1, distanceM: 198, durationS: 60, avgHr: 145, startS: 60, trigger: "distance", maxHr: 149, cadence: 171, elevGain: 3, elevLoss: 1 },
    ]);
    expect(d.stream!.t.slice(0, 3)).toEqual([0, 5, 10]);
    expect(d.stream!.speed[0]).toBe(3.3);
    expect(d.stream!.cad![0]).toBe(171);
    expect(d.fit).toEqual(fit);
  });

  it("reads the watch's zones from a FIT file's time-in-zone message", () => {
    // Garmin's defaults for max 195: zone 0 top first, then zones 1–5.
    const fit = makeFit({ bounds: [98, 117, 137, 156, 176, 195], maxHr: 195, thresholdHr: 175 });
    expect(watchZonesFromFit(zipSync({ "42_ACTIVITY.fit": fit }))).toEqual({ bounds: [117, 137, 156, 176], maxHr: 195, thresholdHr: 175 });
    expect(watchZonesFromFit(makeFit())).toBeNull();
  });

  it("serves the watch's zones from the newest kept FIT file", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    expect(await (await app.request("/api/settings/watch-zones")).json()).toBeNull();
    const add = (id: string, date: string, fit: Uint8Array) => {
      db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, is_run) values (1, ?, 'Run', 'running', ?, ?, 5000, 1500, 1)`)
        .run(id, `${date} 07:00:00`, date);
      repo.saveDetail(db, 1, id, { laps: [], stream: null, fit }, DETAIL_VERSION);
    };
    add("g:old", "2026-10-01", makeFit({ bounds: [90, 110, 130, 150, 170, 190], maxHr: 190, thresholdHr: 170 }));
    add("g:new", "2026-11-01", makeFit({ bounds: [98, 117, 137, 156, 176, 195], maxHr: 195, thresholdHr: 175 }));
    add("g:nozones", "2026-11-02", makeFit());
    expect(await (await app.request("/api/settings/watch-zones")).json()).toEqual({ bounds: [117, 137, 156, 176], maxHr: 195, thresholdHr: 175, date: "2026-11-01" });
  });

  it("syncs through a fake Garmin: token once, pages, details, wellness, stops on unchanged page", async () => {
    const calls: string[] = [];
    const fit = zipSync({ "1_ACTIVITY.fit": makeFit() });
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      const u = new URL(String(url));
      calls.push(u.pathname);
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      if (u.pathname === TOKEN_PATH) {
        expect(auth).toBe("ApiKey k-123");
        const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 })).toString("base64url");
        return new Response(`x.${payload}.y`);
      }
      expect(auth.startsWith("Bearer ")).toBe(true);
      if (u.pathname.includes("activities/search")) {
        const start = Number(u.searchParams.get("start"));
        return Response.json(start === 0 ? [
          { activityId: 1, activityName: "Run", startTimeLocal: "2026-11-01 07:00:00", activityType: { typeKey: "running" }, distance: 396, duration: 120 },
          { activityId: 2, activityName: "Ride", startTimeLocal: "2026-10-31 07:00:00", activityType: { typeKey: "cycling" }, distance: 9000, duration: 1800 },
        ] : []);
      }
      if (u.pathname.startsWith("/download-service")) return new Response(fit);
      if (u.pathname.startsWith("/hrv-service")) return Response.json({ hrvSummary: { weeklyAvg: 60, lastNightAvg: 58, baseline: { balancedLow: 55 } } });
      if (u.pathname.includes("dailyHeartRate")) return Response.json({ restingHeartRate: 50 });
      if (u.pathname.includes("bodyBattery")) return Response.json([]);
      if (u.pathname === "/wellness-service/wellness/dailySleep") return Response.json({ calendarDate: u.searchParams.get("date"), sleepTimeSeconds: 25140, sleepScores: { overall: { value: 77, qualifierKey: "FAIR" } } });
      return new Response("nope", { status: 404 });
    }) as typeof fetch;

    const db = createDb(":memory:");
    db.$client.prepare("insert into users (sub, created_at) values ('u', 0)").run();
    let stored: { token: string; exp: number } | null = null;
    const provider = createGarminProvider({ baseUrl: "https://g.test", apiKey: "k-123", fetchFn: fakeFetch, tokens: { get: () => stored, set: (token, exp) => { stored = { token, exp }; } } });
    const r1 = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 3 });
    expect(r1).toMatchObject({ added: 2, details: 1, detailFailed: 0, wellnessDays: 3 });
    expect(r1.newRuns.length).toBeGreaterThan(0); // the runs that came in, for the app to open
    expect(r1.newRuns.length).toBeLessThanOrEqual(r1.added);
    const r2 = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 3 });
    expect(r2).toMatchObject({ added: 0, updated: 0, details: 0, newRuns: [], wellnessDays: 2 });
    expect(db.$client.prepare("select sleep_score as s from wellness where date = '2026-11-02'").get()).toEqual({ s: 77 });
    expect(calls.filter((p) => p === TOKEN_PATH)).toHaveLength(1);
  });

  it("fetches a year of VO2max on the first sync, then the last two weeks", async () => {
    const db = createDb(":memory:");
    const q = (sql: string) => db.$client.prepare(sql);
    q("insert into users (sub, created_at) values ('u', 0)").run();
    const ranges: string[][] = [];
    const provider = {
      name: "fake", pageSize: 20, activities: async () => [], detail: async () => ({ laps: [], stream: null }), wellness: async () => [],
      vo2max: async (from: string, to: string) => {
        ranges.push([from, to]);
        return [mapVo2max({ generic: { calendarDate: to, vo2MaxPreciseValue: 51.94, vo2MaxValue: 52 }, cycling: null })!];
      },
    };
    expect(await syncVo2max(db, 1, provider, "2026-11-13")).toBe(13);
    expect(ranges[0]).toEqual(["2026-10-15", "2026-11-13"]);
    expect(ranges.at(-1)![0]).toBe("2025-11-14");
    ranges.length = 0;
    await syncVo2max(db, 1, provider, "2026-11-14");
    expect(ranges).toEqual([["2026-11-01", "2026-11-14"]]);
    expect(q("select value from vo2max where date = '2026-11-13'").get()).toEqual({ value: 51.9 });
    expect(mapVo2max({ generic: null, cycling: { calendarDate: "2026-11-01" } })).toBeNull();
  });

  it("refreshes outdated details in place: user data stays, a failed refresh keeps the old laps, the kept FIT is re-read", async () => {
    const db = createDb(":memory:");
    const q = (sql: string) => db.$client.prepare(sql);
    q("insert into users (sub, created_at) values ('u', 0)").run();
    q(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, is_run, threshold_flag, detail_status)
       values (1, 'garmin:7', 'Tröskel', 'running', '2026-11-01 07:00:00', '2026-11-01', 396, 120, 1, 1, 'done')`).run();
    q("insert into laps (user_id, activity_id, idx, distance_m, duration_s, avg_hr) values (1, 'garmin:7', 0, 396, 120, 145)").run();
    q("insert into activity_logs (user_id, activity_id, note, rpe) values (1, 'garmin:7', 'tungt', 7)").run();

    let mode: "fail" | "ok" = "fail";
    let detailCalls = 0;
    const provider = {
      name: "fake", pageSize: 20,
      activities: async () => [],
      detail: async () => { detailCalls++; if (mode === "fail") throw new Error("garmin down"); return parseFit(makeFit()); },
      wellness: async () => [],
    };
    const lapsNow = () => q("select idx, start_s as startS, trigger from laps where activity_id = 'garmin:7' order by idx").all();
    const act = () => q("select detail_status as s, detail_version as v, threshold_flag as flag from activities where id = 'garmin:7'").get();

    const r1 = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 0 });
    expect(r1).toMatchObject({ details: 0, detailFailed: 1 });
    expect(act()).toEqual({ s: "done", v: 0, flag: 1 });
    expect(lapsNow()).toEqual([{ idx: 0, startS: null, trigger: null }]);

    mode = "ok";
    const r2 = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 0 });
    expect(r2).toMatchObject({ details: 1, detailFailed: 0, moreDetails: 0 });
    expect(act()).toEqual({ s: "done", v: DETAIL_VERSION, flag: 1 });
    expect(lapsNow()).toEqual([{ idx: 0, startS: 0, trigger: "manual" }, { idx: 1, startS: 60, trigger: "distance" }]);
    expect(q("select note, rpe from activity_logs where activity_id = 'garmin:7'").get()).toEqual({ note: "tungt", rpe: 7 });
    expect(q("select count(*) as n from activity_files").get()).toEqual({ n: 1 });

    // A later parser bump re-reads the kept file; Garmin is not asked.
    q("update activities set detail_version = 0").run();
    mode = "fail";
    const calls = detailCalls;
    const r3 = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 0 });
    expect(r3).toMatchObject({ details: 1, detailFailed: 0 });
    expect(detailCalls).toBe(calls);
    expect(act()).toMatchObject({ v: DETAIL_VERSION });
  });

  it("sync runner: joins a running sync, auto sync only when over an hour old, no retry storm on failure", async () => {
    const db = createDb(":memory:");
    db.$client.prepare("insert into users (sub, created_at) values ('u', 0)").run();
    db.$client.prepare("insert into garmin_accounts (user_id, key_enc, connected_at) values (1, 'x', 0)").run();
    let clock = 10 * AUTO_SYNC_AFTER_MS;
    const runner = createSyncRunner(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), () => clock);
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let fail = false;
    const provider = {
      pageSize: 20,
      activities: async () => { calls++; await gate; if (fail) throw new Error("garmin down"); return []; },
      detail: async () => ({ laps: [], stream: [] }),
      wellness: async () => [],
    } as unknown as Parameters<typeof runner.run>[1];

    expect(runner.autoDue(1)).toBe(true);
    const a = runner.run(1, provider)!;
    const b = runner.run(1, provider)!;
    expect(a).toBe(b);
    expect(runner.isSyncing(1)).toBe(true);
    expect(runner.autoDue(1)).toBe(false);
    release();
    expect((await a).ok).toBe(true);
    expect(calls).toBe(1);
    expect(runner.isSyncing(1)).toBe(false);
    expect(runner.autoDue(1)).toBe(false);
    clock += AUTO_SYNC_AFTER_MS + 1;
    expect(runner.autoDue(1)).toBe(true);

    fail = true;
    const out = await runner.run(1, provider)!;
    expect(out).toEqual({ ok: false, error: "garmin down" });
    expect(runner.autoDue(1)).toBe(false); // the failed attempt counts, so no retry on every visit
    clock += AUTO_SYNC_AFTER_MS + 1;
    expect(runner.autoDue(1)).toBe(true);
  });
});

describe("garmin sleep score", () => {
  it("reads the overall score from the usual response shapes", async () => {
    const { sleepScoreOf } = await import("./providers/garmin");
    expect(sleepScoreOf({ calendarDate: "2026-11-11", sleepTimeSeconds: 25140, sleepScores: { overall: { value: 77 } } })).toBe(77); // Personal API
    expect(sleepScoreOf({ dailySleepDTO: { sleepScores: { overall: { value: 82 } } } })).toBe(82);
    expect(sleepScoreOf({ sleepScores: { overall: { value: 71 } } })).toBe(71);
    expect(sleepScoreOf({ dailySleepDTO: { sleepScore: 64 } })).toBe(64);
    expect(sleepScoreOf({ dailySleepDTO: {} })).toBeNull();
    expect(sleepScoreOf(null)).toBeNull();
  });

  it("tuning: an admin reads, saves and resets the engine's values, and they change the plans made for that runner", async () => {
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const db = createDb(":memory:");
    const a = createApp(db, config);
    const t = await (await a.request("/api/admin/tuning")).json() as { values: object; fields: { path: string }[] };
    expect(t.values).toEqual({});
    expect(t.fields.map((f) => f.path)).toContain("long.floorShare");

    expect((await a.request("/api/admin/tuning", json({ values: { ramp: { from: 0.5 } } }, "PUT"))).status).toBe(400);
    expect((await a.request("/api/admin/tuning", json({ values: { nope: 1 } }, "PUT"))).status).toBe(400);
    const saved = await (await a.request("/api/admin/tuning", json({ values: { easy: { ofLong: 0.8 } } }, "PUT"))).json();
    expect(saved).toEqual({ values: { easy: { ofLong: 0.8 } } });
    expect((await (await a.request("/api/admin/tuning")).json() as { values: object }).values).toEqual({ easy: { ofLong: 0.8 } });
    expect(repo.getTuning(db, 1)).toEqual({ easy: { ofLong: 0.8 } });

    // The saved values are in force while this runner's plans are made, and only then.
    await a.request("/api/admin/tuning", json({ values: { daysFromKm: { d4: 35 } } }, "PUT"));
    expect(daysFor(30)).toBe(4);
    expect(repo.tuned(db, 1, () => daysFor(30))).toBe(3);
    expect(daysFor(30)).toBe(4);
    await a.request("/api/admin/tuning", { method: "DELETE", headers: { origin: ORIGIN } });
    expect(repo.getTuning(db, 1)).toBeNull();
  });

  it("tuning: only an admin may reach the panel's routes (a demo visitor never)", async () => {
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const a = createApp(createDb(":memory:"), { ...config, authMode: "demo" });
    expect((await a.request("/api/admin/tuning")).status).toBe(403);
    expect((await a.request("/api/admin/tuning", json({ values: {} }, "PUT"))).status).toBe(403);
    expect((await a.request("/api/admin/tuning", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(403);
  });
});


describe("period stats", () => {
  const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
  type Stats = import("../shared/periodstats").StatsResponse;

  /** A run with a 5 s stream at one pace and heart rate. */
  function addRun(db: ReturnType<typeof createDb>, id: string, date: string, secs: number, pace: number, hr: number) {
    const s = { t: [] as number[], hr: [] as number[], speed: [] as number[], alt: [] as number[] };
    for (let x = 0; x < secs; x += 5) { s.t.push(x); s.hr.push(hr); s.speed.push(1000 / pace); s.alt.push(0); }
    db.$client.prepare(`insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, avg_hr, is_run, zone1, zone2, zone3, zone4, zone5)
      values (1, ?, 'Run', 'running', ?, ?, ?, ?, ?, 1, 0, ?, 0, 0, 0)`).run(id, `${date} 07:00:00`, date, Math.round((secs / pace) * 1000), secs, hr, secs);
    repo.saveDetail(db, 1, id, { laps: [], stream: s }, DETAIL_VERSION);
  }

  it("sums stored bands per period, judges an old run by its own threshold and recomputes the target when it moves", async () => {
    const db = createDb(":memory:");
    const a = createApp(db, config);
    const g = async (p: string) => (await a.request(p)).json() as Promise<Stats>;
    await a.request("/api/settings");
    const today = todayIn("UTC");
    const old = addDays(today, -60), recent = addDays(today, -3);
    // Threshold 4:50 back then, 4:20 now.
    await a.request("/api/thresholds", json({ effectiveDate: addDays(today, -90), paceSecPerKm: 290, hr: 168 }));
    await a.request("/api/thresholds", json({ effectiveDate: addDays(today, -30), paceSecPerKm: 260, hr: 170 }));
    // An A marathon at 5:00 /km (12660 s).
    const race = (await (await a.request("/api/races", json({ name: "Goal race", date: addDays(today, 40), distanceKm: 42.195, goalSeconds: 12660, priority: "A" }))).json() as { id: number }[])[0];
    addRun(db, "r:old", old, 600, 290, 165);
    addRun(db, "r:new", recent, 600, 290, 165);
    // Named as threshold, as an easy-zone run never fills a threshold session by size alone (shared/matching.ts).
    db.$client.prepare("update activities set name = 'Tröskel' where id = 'r:new'").run();
    await a.request("/api/workouts", json({ date: recent, type: "threshold", distanceKm: 2 }));
    await a.request("/api/workouts", json({ date: addDays(recent, 1), type: "long", distanceKm: 20 }));

    const q = `from=${addDays(today, -6)}&to=${today}&cmpFrom=${addDays(old, -3)}&cmpTo=${addDays(old, 3)}`;
    const s = await g(`/api/stats?${q}`);
    expect(s.pending).toBe(0);
    expect(s.threshold).toEqual({ pace: 260, low: 250.9, high: 269.1 });
    expect(s.target).toMatchObject({ pace: 300, low: 289.5, raceName: "Goal race", goalSeconds: 12660 });
    // Period A: the new run is slower than today's threshold band; B: the old run sat on the threshold of its day.
    expect(s.a.durationS).toBe(s.runs.reduce((x, r) => x + r.durationS, 0));
    expect(s.a).toMatchObject({ runs: 1, totalS: 600, belowS: 600, atS: 0, targetS: 600, easyShare: 1 });
    expect(s.b).toMatchObject({ runs: 1, belowS: 0, atS: 600, overS: 0, targetS: 600 });
    expect(s.runs.map((r) => [r.id, r.kind])).toEqual([["r:new", "threshold"]]);
    expect(s.runsB.map((r) => r.id)).toEqual(["r:old"]);
    expect(s.a.plan).toMatchObject({ sessions: 2, doneSessions: 1, key: 2, doneKey: 1, long: 1, doneLong: 0, km: 22 });
    expect(s.a.plan.soFar.sessions).toBeLessThanOrEqual(s.a.plan.sessions);
    expect(s.a.plan.soFar.km).toBeLessThanOrEqual(s.a.plan.km);
    // The weekly chart: at least 8 weeks up to this one (nothing planned ahead), oldest first.
    expect(s.weeks.length).toBe(8);
    expect(s.weeks.at(-1)).toMatchObject({ weekStart: weekStartOf(today, "monday"), current: true, future: false });
    expect(s.weeks.every((w, i) => i === 0 || w.weekStart > s.weeks[i - 1].weekStart)).toBe(true);
    expect(s.weeks.reduce((x, w) => x + w.km, 0)).toBeCloseTo(2.1, 5);
    expect(s.weeks.reduce((x, w) => Math.max(x, w.longestKm), 0)).toBeCloseTo(2.1, 5);
    const wk = s.weeks.find((w) => w.km > 0)!;
    expect(wk.intensity.low + wk.intensity.mid + wk.intensity.high).toBeGreaterThan(0);
    expect(s.a.form).toMatchObject({ date: today });

    // A new goal moves today's target: every run's target time is computed again, the threshold bands stay.
    await a.request(`/api/races/${race.id}`, json({ name: "Goal race", date: addDays(today, 40), distanceKm: 42.195, goalSeconds: 11400, priority: "A" }, "PUT"));
    const rows = () => db.select().from(schema.activityBands).all();
    expect(rows().every((r) => r.targetPace === 300.04)).toBe(true);
    const s2 = await g(`/api/stats?${q}`);
    expect(s2.target!.pace).toBe(270.2);
    expect(s2.a.targetS).toBe(0);
    expect(s2.b).toMatchObject({ atS: 600, targetS: 0 });
    expect(rows().every((r) => Math.abs(r.targetPace! - 11400 / 42.195) < 0.01)).toBe(true);
    // A new estimate on the old run's date judges it against that one.
    await a.request("/api/thresholds", json({ effectiveDate: addDays(today, -61), paceSecPerKm: 320, hr: 160 }));
    expect((await g(`/api/stats?${q}`)).b).toMatchObject({ atS: 0, overS: 600 });
    // No A race left: no target, and no time at target.
    await a.request(`/api/races/${race.id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    const s3 = await g(`/api/stats?${q}`);
    expect(s3.target).toBeNull();
    expect(s3.b.targetS).toBe(0);
  });

  it("thins long wellness windows to weekly means ending today", () => {
    const today = "2026-11-29";
    const days = range("2026-11-09", today).map((d, i) => ({ date: d, hrvWeeklyAvg: i < 7 ? 50 : 60, restingHr: i % 2 ? 50 : null, hrvBaselineLow: 40 }));
    const weeks = thinWellness(days, today);
    expect(weeks.map((w) => w.date)).toEqual(["2026-11-15", "2026-11-22", "2026-11-29"]);
    expect(weeks[0]).toMatchObject({ hrvWeeklyAvg: 50, restingHr: 50, hrvBaselineLow: 40 });
    expect(weeks[1]!.hrvWeeklyAvg).toBe(60);
  });

  it("adds the planned weeks ahead when the period reaches this week, and flags a ramp", async () => {
    const a = createApp(createDb(":memory:"), config);
    await a.request("/api/settings");
    const today = todayIn("UTC");
    const ws = weekStartOf(today, "monday");
    const plan = async (week: number, km: number) => a.request("/api/workouts", json({ date: addDays(ws, 7 * week + 6), type: "long", distanceKm: km }));
    await plan(-2, 20); await plan(-1, 20); await plan(0, 20); await plan(1, 20); await plan(2, 30); await plan(6, 10);
    const s = await (await a.request(`/api/stats?from=${ws}&to=${today}`)).json() as Stats;
    // This week, then planned weeks up to four ahead; the plan six weeks out is past the window.
    expect(s.weeks.at(-1)!.weekStart).toBe(addDays(ws, 14));
    expect(s.weeks.filter((w) => w.future).map((w) => w.plannedKm)).toEqual([20, 30]);
    expect(s.weeks.find((w) => w.current)).toMatchObject({ plannedKm: 20, overCap: null });
    expect(s.weeks.find((w) => w.future)).toMatchObject({ plannedKm: 20, overCap: null });
    // 30 km after two weeks of 20 (and nothing run before): over what the engine would plan, which holds the level of 20.
    expect(s.weeks.at(-1)!.overCap).toBe(20);
    expect(s.weeks.length).toBe(8);
    // A past period gets no weeks ahead.
    const past = await (await a.request(`/api/stats?from=${addDays(ws, -14)}&to=${addDays(ws, -8)}`)).json() as Stats;
    expect(past.weeks.some((w) => w.future)).toBe(false);
  });

  it("validates the periods and defaults to this month against the same days of last month", async () => {
    const a = createApp(createDb(":memory:"), config);
    await a.request("/api/settings");
    for (const q of ["from=2026-13-01&to=2026-12-31", "from=2026-11-10&to=2026-11-01", "from=2025-01-01&to=2026-11-01", "from=2026-11-01", "from=2026-11-01&to=2026-11-07&cmpFrom=2020-01-01&cmpTo=2020-01-07"]) {
      expect((await a.request(`/api/stats?${q}`)).status, q).toBe(400);
    }
    const today = todayIn("UTC");
    const s = await (await a.request("/api/stats")).json() as Stats;
    expect(s.a.period).toEqual({ from: `${today.slice(0, 7)}-01`, to: today });
    expect(s.b.period.from).toBe(addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7) + "-01");
    expect(Number(s.b.period.to.slice(8))).toBeLessThanOrEqual(Number(today.slice(8)));
    expect(s).toMatchObject({ runs: [], runsB: [], threshold: null, target: null, pending: 0 });
    expect(s.a).toMatchObject({ runs: 0, totalS: 0, easyShare: null });
    // Only A: compared with as many days just before it.
    const one = await (await a.request("/api/stats?from=2026-11-08&to=2026-11-14")).json() as Stats;
    expect(one.b.period).toEqual({ from: "2026-11-01", to: "2026-11-07" });
    // A past period shows its own weeks, padded back to eight, and nothing ahead.
    const old = await (await a.request(`/api/stats?from=${addDays(today, -200)}&to=${addDays(today, -190)}`)).json() as Stats;
    expect(old.weeks.at(-1)!.weekStart).toBe(weekStartOf(addDays(today, -190), "monday"));
    expect(old.weeks).toHaveLength(8);
    expect(old.weeks.some((w) => w.future || w.current)).toBe(false);
  });

  it("the demo has stats: bands for every run, a threshold and a target", async () => {
    const db = createDb(":memory:");
    const a = createApp(db, config);
    await a.request("/api/demo", json({}));
    const today = todayIn("UTC");
    const s = await (await a.request(`/api/stats?from=${addDays(today, -27)}&to=${today}&cmpFrom=${addDays(today, -55)}&cmpTo=${addDays(today, -28)}`)).json() as Stats;
    expect(s.pending).toBe(0);
    expect(s.threshold).not.toBeNull();
    expect(s.target?.raceName).toBe("Demo Marathon");
    expect(s.a.runs).toBeGreaterThan(5);
    expect(s.a.atS).toBeGreaterThan(0);
    expect(s.a.belowS).toBeGreaterThan(s.a.atS);
    expect(s.a.easyShare).toBeGreaterThan(0.5);
    expect(s.a.plan.sessions).toBeGreaterThan(5);
    expect(s.runs.some((r) => r.kind === "threshold")).toBe(true);
    expect(s.blocks.length).toBeGreaterThan(0);
    const runs = db.select().from(schema.activities).all().filter((x) => x.isRun).length;
    expect(db.select().from(schema.activityBands).all()).toHaveLength(runs);
  });
});
