import zlib from "node:zlib";
import type { ISODate } from "../../shared/dates";
import { addDays } from "../../shared/dates";
import type { Wellness } from "../../shared/types";
import { parseFit } from "./fit";
import type { DayVo2max, Provider, ProviderActivity, ProviderShoe } from "./types";

/**
 * intervals.icu as a source of runs and recovery (docs/decisions/fartlek-connectors.md). intervals.icu
 * gets its Garmin data through its own partner access, so this works when Garmin refuses the personal
 * API key. Same API key as the watch push (Basic auth, user `API_KEY`).
 *
 * Built from intervals.icu's public API docs without a live account to try it on; the field names
 * below are the ones to check first when something comes back empty.
 */

type FetchFn = typeof fetch;

export class IntervalsSourceError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

/** Days per "page" of the activity list: intervals.icu lists by date range, not by offset. */
export const WINDOW_DAYS = 28;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** intervals.icu's activity types as Garmin type keys, so runs are runs. Unknown types are snake_cased. */
export function typeKeyOfIcu(type: unknown, trainer = false): string {
  const t = typeof type === "string" ? type : "Other";
  const map: Record<string, string> = {
    Run: trainer ? "treadmill_running" : "running", TrailRun: "trail_running", VirtualRun: "virtual_run",
    Ride: trainer ? "indoor_cycling" : "cycling", VirtualRide: "virtual_ride", GravelRide: "gravel_cycling", MountainBikeRide: "mountain_biking",
    WeightTraining: "strength_training", Walk: "walking", Hike: "hiking", Swim: "lap_swimming", OpenWaterSwim: "open_water_swimming",
    NordicSki: "cross_country_skiing", Rowing: "rowing", Elliptical: "elliptical", Yoga: "yoga", Workout: "other",
  };
  return map[t] ?? t.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

/**
 * One activity from `/athlete/{id}/activities`. One that came from Garmin Connect carries Garmin's
 * activity id as `external_id`, and keeps Fartlek's `garmin:<id>`, so switching source adds no copies.
 * Zones are left out: intervals.icu's zones are its own, not the watch's.
 */
export function mapIcuActivity(a: Record<string, unknown>): ProviderActivity | null {
  if (a.id == null || typeof a.start_date_local !== "string") return null; // Strava-only activities come back nearly empty
  // The documented stub (a source whose data isn't passed on) has an id, a start and a note, and no type: it must not become a 0 km activity.
  if (typeof a.type !== "string" || !a.type || a._note) return null;
  const ext = typeof a.external_id === "string" || typeof a.external_id === "number" ? String(a.external_id) : "";
  const fromGarmin = /garmin/i.test(String(a.source ?? "")) && /^\d+$/.test(ext);
  const typeKey = typeKeyOfIcu(a.type, a.trainer === true);
  const swumS = num(a.moving_time), wholeS = num(a.icu_recording_time) ?? num(a.elapsed_time);
  return {
    id: fromGarmin ? `garmin:${ext}` : `icu:${String(a.id)}`,
    name: typeof a.name === "string" && a.name ? a.name : typeKey.replace(/_/g, " "),
    typeKey,
    startTimeLocal: a.start_date_local.slice(0, 19).replace("T", " "),
    distanceM: num(a.distance) ?? 0,
    durationS: num(a.moving_time) ?? num(a.elapsed_time) ?? 0,
    avgHr: num(a.average_heartrate),
    maxHr: num(a.max_heartrate),
    elevationGain: num(a.total_elevation_gain),
    zoneSecs: null,
    eventType: String(a.sub_type ?? "").toUpperCase() === "RACE" ? "race" : undefined,
    // For a swim intervals.icu's moving time leaves the rests out (its founder's word); the whole time is the session's.
    ...(/swim/i.test(a.type) && swumS && wholeS ? { swimTime: { swumS, wholeS: Math.max(wholeS, swumS) } } : {}),
  };
}

/** The original file as stored by intervals.icu: FIT, gzipped FIT or a ZIP (parseFit unzips). */
export function unpackFile(bytes: Uint8Array): Uint8Array {
  return bytes[0] === 0x1f && bytes[1] === 0x8b ? new Uint8Array(zlib.gunzipSync(bytes)) : bytes;
}

/** Wellness rows by date; the weekly HRV is the mean of the nights in the seven days up to each date. */
export function mapIcuWellness(rows: Record<string, unknown>[], dates: ISODate[]): Wellness[] {
  const byDate = new Map(rows.filter((r) => typeof r.id === "string").map((r) => [String(r.id).slice(0, 10), r]));
  return dates.map((date) => {
    const r = byDate.get(date);
    const week = Array.from({ length: 7 }, (_, i) => num(byDate.get(addDays(date, -i))?.hrv)).filter((v): v is number => v != null);
    return {
      date,
      hrvLastNight: num(r?.hrv),
      hrvWeeklyAvg: week.length >= 3 ? Math.round(week.reduce((a, b) => a + b, 0) / week.length) : null,
      hrvBaselineLow: null, // Garmin's HRV status baseline isn't passed on
      restingHr: num(r?.restingHR),
      bodyBatteryMax: null, // nor is Body Battery
      sleepScore: num(r?.sleepScore),
    };
  });
}

/** A reminder distance below this is taken as km, above as metres: the docs don't say which. */
const KM_OR_M = 10_000;

/**
 * One pair from `/athlete/{id}/gear`: shoes only (`type` "Shoes"), with the distance in metres. The limit is the
 * shortest distance reminder set on the pair; a pair with a `retired` date is retired.
 */
export function mapIcuShoe(g: Record<string, unknown>): ProviderShoe | null {
  if (g.id == null || String(g.type ?? "").toLowerCase() !== "shoes") return null;
  const reminders = Array.isArray(g.reminders) ? (g.reminders as Record<string, unknown>[]) : [];
  const limits = reminders.map((r) => num(r.distance)).filter((d): d is number => d != null && d > 0).map((d) => (d < KM_OR_M ? d * 1000 : d));
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
  const name = typeof g.name === "string" && g.name ? g.name : "Shoes";
  return {
    id: `icu:${String(g.id)}`,
    name: name.slice(0, 120),
    model: null,
    distanceM: num(g.distance) ?? 0,
    limitM: limits.length ? Math.min(...limits) : null,
    firstUsed: day(g.purchased),
    retired: day(g.retired) != null || g.retired === true,
  };
}

export function createIntervalsProvider(opts: {
  baseUrl: string; apiKey: string; athleteId?: string; today: ISODate;
  /** The stored date of an activity, to find it again on intervals.icu when its detail is fetched in a later sync. */
  dateOf: (id: string) => ISODate | null;
  fetchFn?: FetchFn;
}): Provider {
  const fetchFn = opts.fetchFn ?? fetch;
  const athlete = opts.athleteId ?? "0";
  const auth = `Basic ${Buffer.from(`API_KEY:${opts.apiKey}`).toString("base64")}`;
  /** Fartlek id → intervals.icu id, from the lists seen so far. */
  const icuIds = new Map<string, string>();

  async function get(path: string, accept = "application/json"): Promise<Response> {
    const r = await fetchFn(`${opts.baseUrl}/api/v1${path}`, { headers: { Authorization: auth, Accept: accept } });
    if (r.status === 401 || r.status === 403) throw new IntervalsSourceError("intervals.icu rejected the API key", r.status);
    if (!r.ok) throw new IntervalsSourceError(`intervals.icu ${path.split("?")[0]} failed (HTTP ${r.status})`, r.status);
    return r;
  }
  const json = async <T>(path: string): Promise<T> => {
    const text = await (await get(path)).text();
    return (text ? JSON.parse(text) : null) as T;
  };

  async function list(oldest: ISODate, newest: ISODate): Promise<ProviderActivity[]> {
    const raw = (await json<Record<string, unknown>[] | null>(`/athlete/${athlete}/activities?oldest=${oldest}&newest=${newest}`)) ?? [];
    const out: ProviderActivity[] = [];
    for (const a of raw) {
      const m = mapIcuActivity(a);
      if (!m) continue;
      icuIds.set(m.id, String(a.id));
      out.push(m);
    }
    return out.sort((x, y) => (x.startTimeLocal < y.startTimeLocal ? 1 : -1));
  }

  return {
    name: "intervals.icu",
    // A window counts as a full page whatever it holds; the sync stops on a window with nothing new.
    pageSize: 0,
    addOnly: true,
    async activities(page) {
      const newest = addDays(opts.today, -page * WINDOW_DAYS + 1); // tomorrow, for a run after midnight UTC
      return list(addDays(newest, -WINDOW_DAYS), newest);
    },
    async detail(id, hint) {
      let icuId = icuIds.get(id) ?? (id.startsWith("icu:") ? id.slice(4) : null);
      if (!icuId) {
        const date = opts.dateOf(id);
        if (date) await list(addDays(date, -1), addDays(date, 1));
        icuId = icuIds.get(id) ?? null;
      }
      if (!icuId) throw new IntervalsSourceError("Not found on intervals.icu");
      const r = await get(`/activity/${icuId}/file`, "application/octet-stream, */*");
      return parseFit(unpackFile(new Uint8Array(await r.arrayBuffer())), undefined, { hint });
    },
    async wellness(dates) {
      if (!dates.length) return [];
      const sorted = [...dates].sort();
      const rows = (await json<Record<string, unknown>[] | null>(`/athlete/${athlete}/wellness?oldest=${addDays(sorted[0], -6)}&newest=${sorted.at(-1)}`)) ?? [];
      return mapIcuWellness(rows, dates);
    },
    async vo2max(from, to): Promise<DayVo2max[]> {
      const rows = (await json<Record<string, unknown>[] | null>(`/athlete/${athlete}/wellness?oldest=${from}&newest=${to}`)) ?? [];
      return rows.flatMap((r) => {
        const v = num(r.vo2max);
        return typeof r.id === "string" && v != null && v > 0 ? [{ date: r.id.slice(0, 10), value: Math.round(v * 10) / 10 }] : [];
      });
    },
    async shoes() {
      const rows = (await json<Record<string, unknown>[] | null>(`/athlete/${athlete}/gear`)) ?? [];
      return (Array.isArray(rows) ? rows : []).map(mapIcuShoe).filter((g): g is ProviderShoe => !!g);
    },
  };
}
