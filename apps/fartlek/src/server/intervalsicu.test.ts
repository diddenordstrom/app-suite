import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { createIntervalsProvider, mapIcuActivity, mapIcuWellness, typeKeyOfIcu } from "./providers/intervalsicu";
import { createSyncRunner, syncProvider } from "./sync";

const ORIGIN = "http://localhost:5173";

function fitFile(start: Date): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: start, serialNumber: 1 } as unknown as M);
  for (let i = 0; i < 300; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + i * 1000), heartRate: 140, enhancedSpeed: 3.3, distance: i * 3.3 } as unknown as M);
  enc.onMesg(Profile.MesgNum.LAP, { timestamp: new Date(start.getTime() + 300_000), startTime: start, totalElapsedTime: 300, totalTimerTime: 300, totalDistance: 990, sport: "running" } as unknown as M);
  return enc.close();
}

describe("intervals.icu as a source", () => {
  it("maps activities: Garmin's id kept, types, races; Strava-only rows dropped", () => {
    expect(mapIcuActivity({ id: "i1", start_date_local: "2026-11-01T07:00:00", type: "Run", name: "Tröskel", source: "GARMIN_CONNECT", external_id: "21234567890", distance: 10000, moving_time: 2900, average_heartrate: 160, sub_type: "RACE" }))
      .toMatchObject({ id: "garmin:21234567890", typeKey: "running", startTimeLocal: "2026-11-01 07:00:00", distanceM: 10000, durationS: 2900, avgHr: 160, eventType: "race", zoneSecs: null });
    expect(mapIcuActivity({ id: 7, start_date_local: "2026-11-01T07:00:00", type: "Run", trainer: true, source: "OAUTH_CLIENT" })).toMatchObject({ id: "icu:7", typeKey: "treadmill_running" });
    expect(mapIcuActivity({ id: "i2", source: "STRAVA", _note: "STRAVA activities are not available via the API" })).toBeNull();
    expect(typeKeyOfIcu("WeightTraining")).toBe("strength_training");
    expect(typeKeyOfIcu("AlpineSki")).toBe("alpine_ski");
  });

  it("maps wellness, with HRV's weekly mean from the nights before", () => {
    const rows = [55, 60, 65, 70].map((hrv, i) => ({ id: `2026-11-0${i + 1}`, hrv, restingHR: 48, sleepScore: 80 + i }));
    const [w] = mapIcuWellness(rows, ["2026-11-04"]);
    expect(w).toEqual({ date: "2026-11-04", hrvLastNight: 70, hrvWeeklyAvg: 63, hrvBaselineLow: null, restingHr: 48, bodyBatteryMax: null, sleepScore: 83 });
    expect(mapIcuWellness([], ["2026-11-04"])[0]).toMatchObject({ hrvLastNight: null, hrvWeeklyAvg: null });
  });

  it("syncs: adds new runs with their file, leaves Garmin's rows alone, no copies of a run already here", async () => {
    const db = createDb(":memory:");
    const q = (sql: string) => db.$client.prepare(sql);
    q("insert into users (sub, created_at) values ('u', 0)").run();
    // Synced from Garmin earlier: must not be rewritten with intervals.icu's numbers.
    q("insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, is_run, detail_status, detail_version) values (1, 'garmin:100', 'Lugnt', 'running', '2026-11-20 07:00:00', '2026-11-20', 8000, 2700, 1, 'done', 1)").run();
    // Uploaded as a FIT file: becomes Garmin's id when intervals.icu brings the same run.
    q("insert into activities (user_id, id, name, type_key, start_time_local, date, distance_m, duration_s, is_run, detail_status, detail_version) values (1, 'fit:1', 'Uppladdat pass', 'running', '2026-11-22 18:00:00', '2026-11-22', 5000, 1500, 1, 'done', 1)").run();

    const paths: string[] = [];
    const fetchFn = (async (url: string | URL, init?: RequestInit) => {
      const u = new URL(String(url));
      paths.push(u.pathname + u.search);
      expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${Buffer.from("API_KEY:k-1").toString("base64")}`);
      if (u.pathname === "/api/v1/athlete/a9/activities") {
        const oldest = u.searchParams.get("oldest")!;
        if (oldest > "2026-11-01") {
          return Response.json([
            { id: "i1", start_date_local: "2026-11-20T07:00:00", type: "Run", name: "Lugnt", source: "GARMIN_CONNECT", external_id: "100", distance: 8012, moving_time: 2690 },
            { id: "i2", start_date_local: "2026-11-22T18:00:30", type: "Run", name: "Kväll", source: "GARMIN_CONNECT", external_id: "101", distance: 5000, moving_time: 1500 },
            { id: "i3", start_date_local: "2026-11-24T07:00:00", type: "Run", name: "Intervaller", source: "GARMIN_CONNECT", external_id: "102", distance: 9000, moving_time: 2800 },
            { id: "i4", start_date_local: "2026-11-24T07:00:20", type: "Run", name: "Samma, manuellt", source: "MANUAL", distance: 9000, moving_time: 2800 },
            { id: "i5", start_date_local: "2026-11-25T12:00:00", type: "WeightTraining", name: "Gym", source: "GARMIN_CONNECT", external_id: "103", moving_time: 3000 },
          ]);
        }
        return Response.json([]);
      }
      if (u.pathname === "/api/v1/activity/i3/file") return new Response(zlib.gzipSync(fitFile(new Date("2026-11-24T06:00:00Z"))));
      if (u.pathname === "/api/v1/athlete/a9/wellness") {
        const day = { id: "2026-11-30", hrv: 62, restingHR: 47, sleepScore: 81, vo2max: 54.3 };
        return Response.json(u.searchParams.get("oldest")! <= day.id && day.id <= u.searchParams.get("newest")! ? [day] : []);
      }
      return new Response("nope", { status: 404 });
    }) as typeof fetch;

    const provider = createIntervalsProvider({ baseUrl: "https://icu.test", apiKey: "k-1", athleteId: "a9", today: "2026-11-30", fetchFn, dateOf: () => null });
    const res = await syncProvider(db, 1, provider, { today: "2026-11-30", wellnessDays: 1 });
    // Newest first: the manual copy (i4) comes before Garmin's (i3) and is turned into it, like the upload (fit:1).
    expect(res).toMatchObject({ added: 2, updated: 2, details: 1, detailFailed: 0, wellnessDays: 1, vo2maxDays: 1 });
    const rows = q("select id, name, distance_m as d, detail_status as s from activities order by start_time_local").all();
    expect(rows).toEqual([
      { id: "garmin:100", name: "Lugnt", d: 8000, s: "done" },
      { id: "garmin:101", name: "Kväll", d: 5000, s: "done" },
      { id: "garmin:102", name: "Intervaller", d: 9000, s: "done" },
      { id: "garmin:103", name: "Gym", d: 0, s: "na" },
    ]);
    expect(q("select hrv_last_night as h, resting_hr as r from wellness where date = '2026-11-30'").get()).toEqual({ h: 62, r: 47 });
    // The second window (before 2026-11-03) was empty: the sync stopped there.
    expect(paths.filter((p) => p.includes("/activities?")).length).toBe(2);
  });

  it("finds a run's file again in a later sync by its date", async () => {
    const fetchFn = (async (url: string | URL) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith("/activities")) return Response.json([{ id: "i9", start_date_local: "2026-11-24T07:00:00", type: "Run", source: "GARMIN_CONNECT", external_id: "555" }]);
      if (u.pathname === "/api/v1/activity/i9/file") return new Response(Buffer.from(fitFile(new Date("2026-11-24T06:00:00Z"))));
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const provider = createIntervalsProvider({ baseUrl: "https://icu.test", apiKey: "k", today: "2026-11-30", fetchFn, dateOf: (id) => (id === "garmin:555" ? "2026-11-24" : null) });
    expect((await provider.detail("garmin:555")).laps).toHaveLength(1);
    await expect(provider.detail("garmin:999")).rejects.toThrow(/Not found/);
  });

  it("the pull switch makes intervals.icu the source, and Garmin takes over again when it's off", async () => {
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const db = createDb(":memory:");
    const app = createApp(db, config);
    const put = (pull: boolean) => app.request("/api/intervals/pull", { method: "PUT", body: JSON.stringify({ pull }), headers: { "content-type": "application/json", origin: ORIGIN } });
    await app.request("/api/settings");
    expect((await put(true)).status).toBe(404); // not connected
    db.$client.prepare("insert into garmin_accounts (user_id, key_enc, connected_at) values (1, 'x', 0)").run();
    db.$client.prepare("insert into intervals_accounts (user_id, key_enc, athlete_id, connected_at) values (1, 'x', 'a9', 0)").run();
    const runner = createSyncRunner(db, config);
    expect(runner.source(1)?.name).toBe("garmin");
    expect(await (await put(true)).json()).toMatchObject({ pull: true });
    expect(runner.source(1)?.name).toBe("intervals");
    expect(await (await app.request("/api/garmin")).json()).toMatchObject({ connected: true, source: "intervals" });
    await put(false);
    expect(runner.source(1)?.name).toBe("garmin");
  });
});
