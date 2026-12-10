import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { fitPlace } from "./providers/fit";
import { WEATHER, weatherUrl } from "./weather";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });
const DEG = 2 ** 31 / 180;
// A made-up spot, nobody's route.
const LAT = 10.123456, LON = 20.654321;

/** A 50-minute run with a position, or a treadmill run without one. */
function runFit(start: Date, opts: { position?: boolean } = {}): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  const at = (s: number) => new Date(start.getTime() + s * 1000);
  const pos = opts.position !== false;
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: start, serialNumber: 1 } as unknown as M);
  for (let i = 0; i < 3000; i += 5) {
    enc.onMesg(Profile.MesgNum.RECORD, { timestamp: at(i), heartRate: 140, enhancedSpeed: 3.3, distance: i * 3.3,
      ...(pos ? { positionLat: Math.round((LAT + i * 1e-5) * DEG), positionLong: Math.round(LON * DEG) } : {}) } as unknown as M);
  }
  enc.onMesg(Profile.MesgNum.LAP, { timestamp: at(3000), startTime: start, totalElapsedTime: 3000, totalTimerTime: 3000, totalDistance: 9900, sport: "running" } as unknown as M);
  enc.onMesg(Profile.MesgNum.SESSION, { timestamp: at(3000), startTime: start, totalElapsedTime: 3000, totalTimerTime: 3000, totalDistance: 9900,
    sport: "running", subSport: pos ? "generic" : "treadmill",
    ...(pos ? { startPositionLat: Math.round(LAT * DEG), startPositionLong: Math.round(LON * DEG) } : {}) } as unknown as M);
  enc.onMesg(Profile.MesgNum.ACTIVITY, { timestamp: at(3000), localTimestamp: Math.round(at(3000).getTime() / 1000) - 631065600, numSessions: 1 } as unknown as M);
  return enc.close();
}

/** Open-Meteo's answer: hourly values from a few hours before to a few after. */
function meteo(fromS: number, hours: number) {
  const time = Array.from({ length: hours }, (_, i) => fromS + i * 3600);
  return {
    hourly: {
      time,
      temperature_2m: time.map((_, i) => 8 + i), relative_humidity_2m: time.map(() => 80), dew_point_2m: time.map(() => 5),
      apparent_temperature: time.map((_, i) => 6 + i), precipitation: time.map(() => 0), cloud_cover: time.map(() => 40),
      wind_speed_10m: time.map(() => 3), wind_direction_10m: time.map(() => 225), wind_gusts_10m: time.map(() => 7),
    },
  };
}

function fakeMeteo(answer: (url: URL) => { status: number; body: unknown }) {
  const urls: URL[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    urls.push(url);
    const a = answer(url);
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetch: f, urls };
}

const upload = (app: ReturnType<typeof createApp>, bytes: Uint8Array, file: string) =>
  app.request(`/api/activities/upload?file=${file}`, { method: "POST", body: Buffer.from(bytes), headers: { "content-type": "application/octet-stream", origin: ORIGIN } });

describe("weather add-on", () => {
  const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
  const hourStart = (ms: number) => Math.floor(ms / 3_600_000) * 3600;

  it("reads where and when from the FIT file, and none from a treadmill run", () => {
    const start = new Date(Date.UTC(2026, 10, 3, 6, 10));
    const p = fitPlace(runFit(start))!;
    expect(p.lat).toBeCloseTo(LAT, 5);
    expect(p.lon).toBeCloseTo(LON, 5);
    expect(p.endMs - p.startMs).toBe(3000_000);
    expect(fitPlace(runFit(start, { position: false }))).toBeNull();
  });

  it("asks the forecast API for recent runs and the archive for old ones, with the position rounded", () => {
    const now = Date.UTC(2026, 11, 10);
    const place = { lat: LAT, lon: LON, startMs: Date.UTC(2026, 11, 1, 23, 30), endMs: Date.UTC(2026, 11, 2, 0, 20) };
    const recent = weatherUrl(config, place, now);
    expect(recent.source).toBe("forecast");
    const u = new URL(recent.url);
    expect(u.pathname).toBe("/v1/forecast");
    expect(u.searchParams.get("latitude")).toBe("10.12");
    expect(u.searchParams.get("longitude")).toBe("20.65");
    expect(u.searchParams.get("start_date")).toBe("2026-12-01");
    expect(u.searchParams.get("end_date")).toBe("2026-12-02");
    expect(u.searchParams.get("wind_speed_unit")).toBe("ms");
    const old = weatherUrl(config, place, now + (WEATHER.forecastDays + 1) * 86400_000);
    expect(new URL(old.url).pathname).toBe("/v1/archive");
  });

  it("is off until turned on, then fills runs with samples and a summary; treadmill runs get none", async () => {
    const start = new Date(Date.now() - 3 * 86400_000);
    const meteoFake = fakeMeteo(() => ({ status: 200, body: meteo(hourStart(start.getTime()) - 3 * 3600, 8) }));
    const app = createApp(createDb(":memory:"), config, { fetch: meteoFake.fetch });
    await app.request("/api/settings");
    expect((await upload(app, runFit(start), "outdoor.fit")).status).toBe(200);
    expect((await upload(app, runFit(new Date(start.getTime() - 86400_000), { position: false }), "treadmill.fit")).status).toBe(200);

    // Off by default: an add-on.
    expect(await (await app.request("/api/weather")).json()).toMatchObject({ available: true, on: false, ok: 0, pending: 2 });
    expect(meteoFake.urls).toHaveLength(0);

    expect((await app.request("/api/weather", json({ on: true }, "PUT"))).status).toBe(200);
    const res = await (await app.request("/api/weather/fetch", json({}))).json() as { added: number; ok: number; pending: number };
    expect(res).toMatchObject({ ok: 1, pending: 0 });
    expect(meteoFake.urls.every((u) => u.searchParams.get("latitude") === "10.12")).toBe(true);

    const list = await (await app.request("/api/activities?limit=10")).json() as { items: { id: string; typeKey: string }[] };
    const outdoor = list.items.find((a) => a.typeKey !== "treadmill_running")!;
    const d = await (await app.request(`/api/activities/${encodeURIComponent(outdoor.id)}`)).json() as { weather: { temp: number; tempStart: number; tempEnd: number; wind: number; dir: number; samples: { min: number }[] } };
    expect(d.weather.samples.map((s) => s.min)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(d.weather.tempEnd).toBeGreaterThan(d.weather.tempStart);
    expect(d.weather.wind).toBe(3);
    expect(d.weather.dir).toBe(225);
    const treadmill = list.items.find((a) => a.typeKey === "treadmill_running")!;
    expect((await (await app.request(`/api/activities/${encodeURIComponent(treadmill.id)}`)).json() as { weather: unknown }).weather).toBeNull();
  });

  it("tries a failed lookup again later, at most three times", async () => {
    const start = new Date(Date.now() - 86400_000);
    const meteoFake = fakeMeteo(() => ({ status: 429, body: { error: true, reason: "Daily API request limit exceeded" } }));
    const db = createDb(":memory:");
    const app = createApp(db, config, { fetch: meteoFake.fetch });
    await app.request("/api/settings");
    await upload(app, runFit(start), "outdoor.fit");
    await app.request("/api/weather", json({ on: true }, "PUT"));
    const s = await (await app.request("/api/weather/fetch", json({}))).json() as { ok: number; pending: number; lastError: string };
    expect(s.lastError).toContain("limit exceeded");
    expect(s.pending).toBe(0); // not again before the retry time
    // Pretend the retry time has passed, three times over.
    for (let i = 0; i < 3; i++) {
      db.update(schema.activityWeather).set({ fetchedAt: 0 }).run();
      await app.request("/api/weather/fetch", json({}));
    }
    expect(db.select().from(schema.activityWeather).get()!.tries).toBe(WEATHER.maxTries);
    expect(meteoFake.urls).toHaveLength(WEATHER.maxTries);
  });

  it("is not offered in the demo or when the server has it off", async () => {
    const demo = createApp(createDb(":memory:"), { ...config, authMode: "demo" });
    await demo.request("/api/settings");
    expect((await (await demo.request("/api/weather")).json() as { available: boolean }).available).toBe(false);
    expect((await demo.request("/api/weather", json({ on: true }, "PUT"))).status).toBe(403);
    const off = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev", WEATHER: "off" } as NodeJS.ProcessEnv));
    await off.request("/api/settings");
    expect((await (await off.request("/api/weather")).json() as { available: boolean }).available).toBe(false);
  });
});
