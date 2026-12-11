import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { mcpTools, STRAVA_BLOCKED } from "./mcp";
import { createStravaProvider, mapStravaActivity, mapStravaLaps, mapStravaStreams } from "./providers/strava";
import { syncProvider } from "./sync";

const ORIGIN = "http://localhost:5173";
const STRAVA = "https://strava.test";
const env = { AUTH_MODE: "dev", STRAVA_CLIENT_ID: "123", STRAVA_CLIENT_SECRET: "s3cret", STRAVA_BASE_URL: STRAVA } as unknown as NodeJS.ProcessEnv;
const app = { baseUrl: STRAVA, clientId: "123", clientSecret: "s3cret" };

/** A fake Strava: one run with laps and streams, one ride, the athlete with a pair of shoes. */
function fakeStrava(calls: string[] = []) {
  return (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push(`${init?.method ?? "GET"} ${u.pathname}${u.search}`);
    if (u.pathname === "/oauth/token") {
      const form = new URLSearchParams(String(init?.body));
      if (form.get("grant_type") === "authorization_code" && form.get("code") !== "good") return new Response("{}", { status: 400 });
      return Response.json({ access_token: "acc-2", refresh_token: "ref-2", expires_at: 4_000_000_000, scope: "read,activity:read_all,profile:read_all", athlete: { id: 77, firstname: "Test", lastname: "Runner" } });
    }
    if (u.pathname === "/oauth/deauthorize") return Response.json({});
    if (u.pathname === "/api/v3/athlete/activities") {
      if (u.searchParams.get("page") !== "1") return Response.json([]);
      return Response.json([
        { id: 11, name: "Morgonjogg", sport_type: "Run", start_date_local: "2026-12-01T07:00:00Z", distance: 5000, moving_time: 1500, elapsed_time: 1560, average_heartrate: 145, max_heartrate: 160, has_heartrate: true, total_elevation_gain: 20, workout_type: 0 },
        { id: 12, name: "Cykel", sport_type: "Ride", start_date_local: "2026-12-02T17:00:00Z", distance: 20000, moving_time: 3600 },
      ]);
    }
    if (u.pathname === "/api/v3/activities/11/streams") {
      return Response.json({ time: { data: [0, 1, 2, 5, 6, 10] }, heartrate: { data: [140, 142, 144, 146, 148, 150] }, velocity_smooth: { data: [3, 3, 3, 3.2, 3.2, 3.4] }, altitude: { data: [10, 10, 10, 11, 11, 12] }, cadence: { data: [85, 86, 87, 88, 88, 90] } });
    }
    if (u.pathname === "/api/v3/activities/11/laps") {
      return Response.json([
        { lap_index: 1, start_index: 0, start_date: "2026-12-01T06:00:00Z", distance: 1000, elapsed_time: 300, moving_time: 295, average_heartrate: 141, max_heartrate: 150, average_cadence: 86 },
        { lap_index: 2, start_index: 3, start_date: "2026-12-01T06:05:00Z", distance: 4000, elapsed_time: 1200, average_heartrate: 148 },
      ]);
    }
    if (u.pathname === "/api/v3/athlete") return Response.json({ id: 77, shoes: [{ id: "g1", name: "Lätta skor", distance: 321000, retired: false }] });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

describe("Strava as a source", () => {
  it("maps activities, streams and laps", () => {
    expect(mapStravaActivity({ id: 5, name: "Lopp", sport_type: "Run", start_date_local: "2026-12-01T09:00:00Z", distance: 10000, moving_time: 2700, average_heartrate: 170, workout_type: 1 }))
      .toMatchObject({ id: "strava:5", typeKey: "running", startTimeLocal: "2026-12-01 09:00:00", durationS: 2700, avgHr: 170, eventType: "race", zoneSecs: null });
    expect(mapStravaActivity({ id: 6, sport_type: "Run", trainer: true, start_date_local: "2026-12-01T09:00:00Z", has_heartrate: false, average_heartrate: 0 }))
      .toMatchObject({ typeKey: "treadmill_running", avgHr: null });
    expect(mapStravaActivity({ id: 7 })).toBeNull();

    const s = mapStravaStreams({ time: { data: [0, 1, 2, 5, 6] }, heartrate: { data: [140, 142, 144, 150, null] }, velocity_smooth: { data: [3, 3, 3, 3.5, 3.5] }, cadence: { data: [85, 86, 0, 88, 88] } })!;
    expect(s.t).toEqual([0, 5]);
    expect(s.hr).toEqual([142, 150]);
    expect(s.cad).toEqual([171, 176]); // per foot doubled; a zero is a pause, not a cadence
    expect(s.alt).toEqual([null, null]);
    expect(mapStravaStreams({})).toBeNull();

    const laps = mapStravaLaps([{ start_index: 0, start_date: "2026-12-01T06:00:00Z", distance: 1000, elapsed_time: 300, average_cadence: 86 }, { start_index: 4, start_date: "2026-12-01T06:05:00Z", distance: 1000, elapsed_time: 290 }], [0, 1, 2, 5, 300]);
    expect(laps.map((l) => l.startS)).toEqual([0, 300]);
    expect(laps[0]).toMatchObject({ index: 0, distanceM: 1000, durationS: 300, cadence: 172, trigger: null });
    expect(mapStravaLaps([{ start_date: "2026-12-01T06:00:00Z" }, { start_date: "2026-12-01T06:04:10Z" }], null).map((l) => l.startS)).toEqual([0, 250]);
  });

  it("renews the access token when it runs out and keeps the new refresh token", async () => {
    const calls: string[] = [];
    let saved = { access: "acc-1", refresh: "ref-1", expiresAt: 1000 };
    const p = createStravaProvider({ app, tokens: { get: () => saved, set: (t) => { saved = t; } }, now: () => 2_000_000, fetchFn: fakeStrava(calls) });
    const list = await p.activities(0);
    expect(list.map((a) => a.id)).toEqual(["strava:12", "strava:11"]);
    expect(saved).toEqual({ access: "acc-2", refresh: "ref-2", expiresAt: 4_000_000_000 });
    expect(calls[0]).toBe("POST /oauth/token");
    await p.activities(1);
    expect(calls.filter((c) => c.startsWith("POST /oauth/token"))).toHaveLength(1);
  });

  it("syncs runs with laps and stream, and leaves stored wellness alone", async () => {
    const db = createDb(":memory:");
    const q = (sql: string) => db.$client.prepare(sql);
    q("insert into users (sub, created_at) values ('u', 0)").run();
    q("insert into wellness (user_id, date, hrv_last_night, fetched_at) values (1, '2026-12-03', 60, 0)").run();
    // The same run logged from a FIT file first: Strava's copy is skipped.
    q("insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, is_run, detail_status, detail_version) values (1, 'fit:9', 'Uppladdat', 'running', '2026-12-02 17:00:40', '2026-12-02', 20000, 3600, 0, 'na', 1)").run();
    let saved = { access: "acc", refresh: "ref", expiresAt: 4_000_000_000 };
    const p = createStravaProvider({ app, tokens: { get: () => saved, set: (t) => { saved = t; } }, fetchFn: fakeStrava() });
    const res = await syncProvider(db, 1, p, { today: "2026-12-03" });
    expect(res).toMatchObject({ added: 1, details: 1, wellnessDays: 0, shoes: 1 });
    expect(q("select hrv_last_night from wellness where user_id = 1").all()).toEqual([{ hrv_last_night: 60 }]);
    expect(q("select count(*) n from laps where activity_id = 'strava:11'").get()).toEqual({ n: 2 });
    expect(q("select source, distance_m from shoes").get()).toEqual({ source: "strava", distance_m: 321000 });
  });

  it("connects through OAuth, makes Strava the source, blocks MCP, and removes its runs on disconnect", async () => {
    const config = loadConfig(env);
    const db = createDb(":memory:");
    const calls: string[] = [];
    const a = createApp(db, config, { fetch: fakeStrava(calls) });
    const get = <T>(p: string) => Promise.resolve(a.request(p)).then((r) => r.json() as Promise<T>);

    expect(await get("/api/strava")).toEqual({ available: true, connected: false });
    const go = await a.request("/api/strava/connect");
    expect(go.status).toBe(302);
    const to = new URL(go.headers.get("location")!);
    expect(to.origin + to.pathname).toBe(`${STRAVA}/oauth/authorize`);
    expect(to.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/strava/callback`);
    expect(to.searchParams.get("scope")).toBe("read,activity:read_all,profile:read_all");
    const state = to.searchParams.get("state")!;

    // A wrong state or a cancelled approval connects nothing.
    expect((await a.request("/api/strava/callback?state=nope&code=good&scope=read,activity:read_all")).headers.get("location")).toContain("strava=expired");
    const cancelled = await Promise.resolve(a.request(`/api/strava/connect`)).then((r) => new URL(r.headers.get("location")!).searchParams.get("state"));
    expect((await a.request(`/api/strava/callback?state=${cancelled}&error=access_denied`)).headers.get("location")).toContain("strava=denied");

    const done = await a.request(`/api/strava/callback?state=${state}&code=good&scope=read,activity:read_all,profile:read_all`);
    expect(done.headers.get("location")).toBe(`${ORIGIN}/settings?strava=connected#addon-strava`);
    // The state is used up.
    expect((await a.request(`/api/strava/callback?state=${state}&code=good&scope=read,activity:read`)).headers.get("location")).toContain("strava=expired");

    // The first sync started on its own.
    const synced = await Promise.resolve(a.request("/api/sync", { method: "POST", headers: { Origin: ORIGIN } })).then((r) => r.json() as Promise<{ ok?: boolean }>);
    expect(synced).toBeTruthy();
    const st = await get<{ connected: boolean; isSource: boolean; athleteName: string; missing: string[] }>("/api/strava");
    expect(st).toMatchObject({ connected: true, isSource: true, athleteName: "Test Runner", missing: [] });
    expect(await get<{ source: string }>("/api/garmin")).toMatchObject({ source: "strava" });
    const items = (await get<{ items: { id: string }[] }>("/api/activities")).items;
    expect(items.map((x: { id: string }) => x.id)).toContain("strava:11");
    // Tokens never reach the client.
    expect(JSON.stringify(st)).not.toMatch(/acc-|ref-/);

    const user = db.$client.prepare("select id from users").get() as { id: number };
    const tools = mcpTools(db, config, { syncer: undefined } as never);
    const today = tools.find((x) => x.name === "get_today")!;
    expect(() => today.run({ id: user.id } as never, {})).toThrow(STRAVA_BLOCKED);
    expect(tools.find((x) => x.name === "get_methodology")!.run({ id: user.id } as never, {})).toBeTruthy();

    const off = await Promise.resolve(a.request("/api/strava", { method: "DELETE", headers: { Origin: ORIGIN } })).then((r) => r.json() as Promise<{ connected: boolean; removed: number }>);
    expect(off).toMatchObject({ connected: false, removed: 2 });
    expect(calls).toContain("POST /oauth/deauthorize");
    expect(db.$client.prepare("select count(*) n from activities where id like 'strava:%'").get()).toEqual({ n: 0 });
    expect(db.$client.prepare("select count(*) n from laps").get()).toEqual({ n: 0 });
  });

  it("is off without a Strava app and in the demo", async () => {
    const a = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    expect(await Promise.resolve(a.request("/api/strava")).then((r) => r.json())).toEqual({ available: false, connected: false });
    expect((await a.request("/api/strava/connect")).status).toBe(404);
    const demo = createApp(createDb(":memory:"), { ...loadConfig(env), authMode: "demo" });
    expect((await demo.request("/api/strava/connect")).status).not.toBe(302);
    expect(await Promise.resolve(demo.request("/api/strava")).then((r) => r.json())).toMatchObject({ available: false });
  });
});
