import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import { getFit } from "./repo";
import { body, router } from "./routes/util";
import { fitPlace, type FitPlace } from "./providers/fit";
import { summarizeWeather, weatherSamples, type WeatherHour, type WeatherSample, type WeatherSummary } from "../shared/weather";

/*
 * Weather during runs from Open-Meteo (docs/decisions/fartlek-weather.md). The start position comes from
 * the kept FIT file, is rounded to about a kilometre for the request and is not stored. Recent runs use
 * the forecast API (which holds the past three months), older ones the archive.
 */

export const WEATHER = {
  /** Runs looked up per sync, newest first; older ones follow on later syncs. */
  perSync: 20,
  maxTries: 3,
  retryAfterMs: 6 * 3600 * 1000,
  /** Runs that ended within this many days use the forecast API, which serves up to 92 past days. */
  forecastDays: 80,
};

const HOURLY = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "apparent_temperature", "precipitation", "cloud_cover",
  "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m"] as const;

type FetchFn = typeof fetch;

/** Two decimals: about 1 km, finer than the models' grid, so nothing is lost by not sending more. */
const coarse = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function weatherUrl(config: Config, place: FitPlace, now: number): { url: string; source: "forecast" | "archive" } {
  const recent = now - place.endMs < WEATHER.forecastDays * 86400_000;
  const base = recent ? `${config.weather.forecastUrl}/v1/forecast` : `${config.weather.archiveUrl}/v1/archive`;
  const q = new URLSearchParams({
    latitude: coarse(place.lat), longitude: coarse(place.lon),
    // One hour on each side, so the hours around the start and end are both there.
    start_date: utcDate(place.startMs - 3600_000), end_date: utcDate(place.endMs + 3600_000),
    hourly: HOURLY.join(","), wind_speed_unit: "ms", timeformat: "unixtime", timezone: "GMT",
  });
  return { url: `${base}?${q}`, source: recent ? "forecast" : "archive" };
}

/** Open-Meteo's `hourly` block as hours; throws on an error answer. */
export function parseHours(body: unknown): WeatherHour[] {
  const b = body as { error?: boolean; reason?: string; hourly?: Record<string, (number | null)[]> } | null;
  if (!b || b.error) throw new Error(`Open-Meteo: ${b?.reason ?? "no answer"}`);
  const h = b.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error("Open-Meteo: no hourly data");
  const col = (k: string, i: number) => (Array.isArray(h[k]) && typeof h[k][i] === "number" ? h[k][i] : null);
  return h.time.map((time, i) => ({
    t: Number(time),
    temp: col("temperature_2m", i), rh: col("relative_humidity_2m", i), dew: col("dew_point_2m", i), feels: col("apparent_temperature", i),
    precip: col("precipitation", i), cloud: col("cloud_cover", i),
    wind: col("wind_speed_10m", i), dir: col("wind_direction_10m", i), gust: col("wind_gusts_10m", i),
  }));
}

export interface RunWeather { summary: WeatherSummary; samples: WeatherSample[]; source: "forecast" | "archive" }

export async function fetchRunWeather(config: Config, place: FitPlace, fetchFn: FetchFn = fetch, now = Date.now()): Promise<RunWeather | null> {
  const { url, source } = weatherUrl(config, place, now);
  const r = await fetchFn(url, { headers: { Accept: "application/json" } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Open-Meteo: ${(body as { reason?: string } | null)?.reason ?? `HTTP ${r.status}`}`);
  const hours = parseHours(body);
  const startS = place.startMs / 1000, endS = place.endMs / 1000;
  const samples = weatherSamples(hours, startS, endS);
  if (!samples.length || samples.every((s) => s.temp == null)) return null;
  return { summary: summarizeWeather(hours, samples, startS, endS), samples, source };
}

/** Whether this user's runs get weather: turned on in Connections, and not the demo. */
export function weatherOn(db: Db, config: Config, userId: number): boolean {
  if (config.authMode === "demo") return false;
  const s = db.select({ on: t.userSettings.weather }).from(t.userSettings).where(eq(t.userSettings.userId, userId)).get();
  return s?.on ?? false;
}

function save(db: Db, userId: number, activityId: string, row: Partial<typeof t.activityWeather.$inferInsert> & { status: string }, now: number) {
  const prev = db.select({ tries: t.activityWeather.tries }).from(t.activityWeather)
    .where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.activityId, activityId))).get();
  const vals = { tempC: null, tempStartC: null, tempEndC: null, dewC: null, humidity: null, feelsC: null, windMs: null, gustMs: null,
    windDir: null, precipMm: null, cloudPct: null, samples: null, source: null, error: null, ...row,
    fetchedAt: now, tries: row.status === "error" ? (prev?.tries ?? 0) + 1 : 1 };
  db.insert(t.activityWeather).values({ userId, activityId, ...vals })
    .onConflictDoUpdate({ target: [t.activityWeather.userId, t.activityWeather.activityId], set: vals }).run();
}

/** Look up one run. Returns its status. */
export async function weatherFor(db: Db, config: Config, userId: number, activityId: string, fetchFn: FetchFn = fetch, now = Date.now()): Promise<string> {
  const fit = getFit(db, userId, activityId);
  let place: FitPlace | null;
  try { place = fit ? fitPlace(fit) : null; } catch { place = null; }
  if (!place) { save(db, userId, activityId, { status: "none" }, now); return "none"; }
  try {
    const w = await fetchRunWeather(config, place, fetchFn, now);
    if (!w) { save(db, userId, activityId, { status: "none" }, now); return "none"; }
    const s = w.summary;
    save(db, userId, activityId, {
      status: "ok", source: w.source, tempC: s.temp, tempStartC: s.tempStart, tempEndC: s.tempEnd, dewC: s.dew, humidity: s.rh, feelsC: s.feels,
      windMs: s.wind, gustMs: s.gustMax, windDir: s.dir, precipMm: s.precip, cloudPct: s.cloud, samples: JSON.stringify(w.samples),
    }, now);
    return "ok";
  } catch (e) {
    save(db, userId, activityId, { status: "error", error: (e as Error).message.slice(0, 300) }, now);
    return "error";
  }
}

/** Runs with a kept file and no weather yet (or a failed try that may go again), newest first. */
export function pendingWeather(db: Db, userId: number, limit: number, now = Date.now()): string[] {
  const w = t.activityWeather;
  return db.select({ id: t.activities.id }).from(t.activities)
    .innerJoin(t.activityFiles, and(eq(t.activityFiles.userId, t.activities.userId), eq(t.activityFiles.activityId, t.activities.id)))
    .leftJoin(w, and(eq(w.userId, t.activities.userId), eq(w.activityId, t.activities.id)))
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true),
      or(isNull(w.status), and(eq(w.status, "error"), lt(w.tries, WEATHER.maxTries), lt(w.fetchedAt, now - WEATHER.retryAfterMs)))))
    .orderBy(desc(t.activities.startTimeLocal)).limit(limit).all().map((r) => r.id);
}

const running = new Map<number, Promise<number>>();

/** After a sync: look up the newest runs without weather, one request at a time. Returns how many got weather. */
export function ensureWeather(db: Db, config: Config, userId: number, opts: { fetch?: FetchFn; now?: () => number; limit?: number } = {}): Promise<number> {
  if (!weatherOn(db, config, userId)) return Promise.resolve(0);
  const busy = running.get(userId);
  if (busy) return busy;
  const now = opts.now ?? Date.now;
  const p = (async () => {
    let ok = 0;
    for (const id of pendingWeather(db, userId, opts.limit ?? WEATHER.perSync, now())) {
      if ((await weatherFor(db, config, userId, id, opts.fetch, now())) === "ok") ok++;
    }
    return ok;
  })().finally(() => running.delete(userId));
  running.set(userId, p);
  return p;
}

export interface ActivityWeatherView extends WeatherSummary { source: string | null; samples: WeatherSample[] }

/** The stored weather of one run for the activity page; null when there is none. */
export function getWeather(db: Db, userId: number, activityId: string): ActivityWeatherView | null {
  const r = db.select().from(t.activityWeather).where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.activityId, activityId))).get();
  if (!r || r.status !== "ok") return null;
  return {
    temp: r.tempC, tempStart: r.tempStartC, tempEnd: r.tempEndC, dew: r.dewC, rh: r.humidity, feels: r.feelsC,
    wind: r.windMs, gustMax: r.gustMs, dir: r.windDir, precip: r.precipMm, cloud: r.cloudPct,
    source: r.source, samples: r.samples ? JSON.parse(r.samples) as WeatherSample[] : [],
  };
}

/** Mean temperature and dew point of every run with weather, for the heat card (shared/heat.ts). */
export function weatherTemps(db: Db, userId: number): Map<string, { tempC: number; dewC: number | null }> {
  const w = t.activityWeather;
  const rows = db.select({ id: w.activityId, temp: w.tempC, dew: w.dewC }).from(w).where(and(eq(w.userId, userId), eq(w.status, "ok"))).all();
  return new Map(rows.flatMap((r) => (r.temp == null ? [] : [[r.id, { tempC: r.temp, dewC: r.dew }] as const])));
}

/** How many runs have weather, and how many are still to look up (for the Connections row). */
export function weatherCounts(db: Db, userId: number): { ok: number; pending: number } {
  const ok = db.select({ n: sql<number>`count(*)` }).from(t.activityWeather)
    .where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.status, "ok"))).get()?.n ?? 0;
  return { ok, pending: pendingWeather(db, userId, 10_000).length };
}

/** The add-on row in Connections: turn it on or off, see how far it has got, look up the next batch now. */
export function weatherRoutes(db: Db, config: Config, fetchFn?: FetchFn) {
  const r = router();
  const available = config.authMode !== "demo";
  const status = (userId: number) => {
    const on = weatherOn(db, config, userId);
    const lastError = db.select({ e: t.activityWeather.error }).from(t.activityWeather)
      .where(and(eq(t.activityWeather.userId, userId), eq(t.activityWeather.status, "error"))).orderBy(desc(t.activityWeather.fetchedAt)).get()?.e ?? null;
    return { available, on, ...weatherCounts(db, userId), lastError };
  };

  r.get("/weather", (c) => c.json(status(c.get("user").id)));

  r.put("/weather", async (c) => {
    if (!available) return c.json({ error: "Not available in the demo" }, 403);
    const userId = c.get("user").id;
    const on = !!(await body(c)).on;
    db.insert(t.userSettings).values({ userId, weather: on }).onConflictDoUpdate({ target: t.userSettings.userId, set: { weather: on } }).run();
    if (on) void ensureWeather(db, config, userId, { fetch: fetchFn }).catch(() => {});
    return c.json(status(userId));
  });

  /** "Hämta nu": the next batch, waited for, so the row can show the result. */
  r.post("/weather/fetch", async (c) => {
    if (!available) return c.json({ error: "Not available in the demo" }, 403);
    const userId = c.get("user").id;
    const added = await ensureWeather(db, config, userId, { fetch: fetchFn });
    return c.json({ added, ...status(userId) });
  });

  return r;
}
