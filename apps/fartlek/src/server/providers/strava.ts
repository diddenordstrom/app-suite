import type { Lap, Stream } from "../../shared/types";
import { typeKeyOfIcu } from "./intervalsicu";
import type { Provider, ProviderActivity, ProviderDetail, ProviderShoe } from "./types";

/**
 * Strava as a source of runs, for runners who record with the Strava phone app and have no watch that reaches
 * Fartlek another way (docs/decisions/fartlek-strava.md). OAuth: the access token lasts six hours and is renewed
 * with the refresh token, which Strava may replace on each renewal. Strava has no recovery data, so this provider
 * has no `wellness`, and no original file, so laps and the stream are built from its JSON.
 */

type FetchFn = typeof fetch;

export class StravaError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

/** Activities per page of `/athlete/activities`. */
export const STRAVA_PAGE = 50;

/** Renew the access token when it has less than this left. */
const REFRESH_MARGIN_S = 120;

/** What Fartlek asks for: all activities, private ones too, and the profile (where the shoes are). */
export const STRAVA_SCOPE = "read,activity:read_all,profile:read_all";

export interface StravaTokens { access: string; refresh: string; expiresAt: number }

export interface StravaApp { baseUrl: string; clientId: string; clientSecret: string }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The athlete and tokens from Strava's token endpoint, for a new code or a refresh token. */
export async function stravaToken(
  app: StravaApp, grant: { code: string } | { refresh: string }, fetchFn: FetchFn = fetch,
): Promise<StravaTokens & { athlete: { id: string; name: string | null } | null; scope: string | null }> {
  const form = new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret });
  if ("code" in grant) { form.set("grant_type", "authorization_code"); form.set("code", grant.code); }
  else { form.set("grant_type", "refresh_token"); form.set("refresh_token", grant.refresh); }
  const r = await fetchFn(`${app.baseUrl}/oauth/token`, { method: "POST", body: form, headers: { Accept: "application/json" } });
  if (r.status === 400 || r.status === 401) throw new StravaError("Strava refused the connection; connect Strava again", r.status);
  if (!r.ok) throw new StravaError(`Strava token request failed (HTTP ${r.status})`, r.status);
  const b = await r.json() as Record<string, unknown>;
  if (typeof b.access_token !== "string" || typeof b.refresh_token !== "string" || num(b.expires_at) == null) throw new StravaError("Strava sent no token");
  const a = b.athlete as Record<string, unknown> | undefined;
  const name = a ? [a.firstname, a.lastname].filter((x) => typeof x === "string" && x).join(" ") || null : null;
  return {
    access: b.access_token, refresh: b.refresh_token, expiresAt: num(b.expires_at)!,
    athlete: a?.id != null ? { id: String(a.id), name } : null,
    scope: typeof b.scope === "string" ? b.scope : null,
  };
}

/** Tells Strava the runner disconnected, so Fartlek drops out of their list of apps. Best effort. */
export async function stravaDeauthorize(baseUrl: string, access: string, fetchFn: FetchFn = fetch): Promise<void> {
  await fetchFn(`${baseUrl}/oauth/deauthorize`, { method: "POST", headers: { Authorization: `Bearer ${access}` } }).catch(() => {});
}

/**
 * One activity from `/athlete/activities`. Strava's sport types are the same names intervals.icu uses, so the
 * same mapping applies. `start_date_local` is local time with a misleading `Z`. A run marked as a race in
 * Strava (`workout_type` 1) is a race.
 */
export function mapStravaActivity(a: Record<string, unknown>): ProviderActivity | null {
  if (a.id == null || typeof a.start_date_local !== "string") return null;
  const typeKey = typeKeyOfIcu(a.sport_type ?? a.type, a.trainer === true);
  return {
    id: `strava:${String(a.id)}`,
    name: typeof a.name === "string" && a.name ? a.name : typeKey.replace(/_/g, " "),
    typeKey,
    startTimeLocal: a.start_date_local.slice(0, 19).replace("T", " "),
    distanceM: num(a.distance) ?? 0,
    durationS: num(a.moving_time) ?? num(a.elapsed_time) ?? 0,
    avgHr: a.has_heartrate === false ? null : num(a.average_heartrate),
    maxHr: a.has_heartrate === false ? null : num(a.max_heartrate),
    elevationGain: num(a.total_elevation_gain),
    zoneSecs: null, // worked out from the stream with the runner's own zones
    eventType: a.workout_type === 1 ? "race" : undefined,
  };
}

type StreamSet = Partial<Record<"time" | "heartrate" | "velocity_smooth" | "altitude" | "cadence", { data: (number | null)[] }>>;

const avg = (xs: number[], d: number) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10 ** d) / 10 ** d : null);

/**
 * Strava's streams (`key_by_type=true`) as Fartlek's ~5 s stream, bucketed the same way as a FIT file. Strava's
 * running cadence is per foot, so it is doubled to steps per minute.
 */
export function mapStravaStreams(s: StreamSet, bucket = 5): Stream | null {
  const time = s.time?.data;
  if (!time?.length) return null;
  const buckets = new Map<number, { hr: number[]; sp: number[]; alt: number[]; cad: number[] }>();
  time.forEach((ts, i) => {
    if (ts == null) return;
    const k = Math.floor(ts / bucket) * bucket;
    const b = buckets.get(k) ?? { hr: [], sp: [], alt: [], cad: [] };
    const hr = s.heartrate?.data[i]; if (hr != null) b.hr.push(hr);
    const sp = s.velocity_smooth?.data[i]; if (sp != null) b.sp.push(sp);
    const alt = s.altitude?.data[i]; if (alt != null) b.alt.push(alt);
    const cad = s.cadence?.data[i]; if (cad != null && cad > 0) b.cad.push(cad * 2);
    buckets.set(k, b);
  });
  const keys = [...buckets.keys()].sort((a, b) => a - b);
  return {
    t: keys,
    hr: keys.map((k) => avg(buckets.get(k)!.hr, 0)),
    speed: keys.map((k) => avg(buckets.get(k)!.sp, 2)),
    alt: keys.map((k) => avg(buckets.get(k)!.alt, 1)),
    cad: keys.map((k) => avg(buckets.get(k)!.cad, 0)),
  };
}

/**
 * Strava's laps. A lap's start is its `start_index` in the stream when the stream is there, else the time since
 * the first lap began. Strava says nothing about what ended a lap, so `trigger` stays empty.
 */
export function mapStravaLaps(laps: Record<string, unknown>[], time: (number | null)[] | null): Lap[] {
  const t0 = typeof laps[0]?.start_date === "string" ? Date.parse(laps[0].start_date) : NaN;
  return laps.map((l, index) => {
    const si = num(l.start_index);
    const fromStream = si != null && time ? time[si] ?? null : null;
    const fromDate = typeof l.start_date === "string" && Number.isFinite(t0) ? Math.max(0, Math.round((Date.parse(l.start_date) - t0) / 1000)) : null;
    const cad = num(l.average_cadence);
    return {
      index,
      distanceM: num(l.distance) ?? 0,
      durationS: num(l.elapsed_time) ?? num(l.moving_time) ?? 0,
      avgHr: num(l.average_heartrate),
      startS: fromStream ?? fromDate,
      trigger: null,
      maxHr: num(l.max_heartrate),
      cadence: cad != null && cad > 0 ? Math.round(cad * 2) : null,
      elevGain: num(l.total_elevation_gain) != null ? Math.round(num(l.total_elevation_gain)!) : null,
      elevLoss: null,
    };
  });
}

/** One pair from the athlete's `shoes`; the model needs a call per pair, so it is left out. */
export function mapStravaShoe(g: Record<string, unknown>): ProviderShoe | null {
  if (g.id == null) return null;
  const name = typeof g.name === "string" && g.name ? g.name : typeof g.nickname === "string" && g.nickname ? g.nickname : "Shoes";
  return { id: `strava:${String(g.id)}`, name: name.slice(0, 120), model: null, distanceM: num(g.distance) ?? 0, limitM: null, firstUsed: null, retired: g.retired === true };
}

export function createStravaProvider(opts: {
  app: StravaApp;
  tokens: { get(): StravaTokens; set(t: StravaTokens): void };
  now?: () => number;
  fetchFn?: FetchFn;
}): Provider {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? Date.now;

  async function access(): Promise<string> {
    const cur = opts.tokens.get();
    if (cur.expiresAt - REFRESH_MARGIN_S > now() / 1000) return cur.access;
    const next = await stravaToken(opts.app, { refresh: cur.refresh }, fetchFn);
    opts.tokens.set({ access: next.access, refresh: next.refresh, expiresAt: next.expiresAt });
    return next.access;
  }

  async function json<T>(path: string): Promise<T> {
    const r = await fetchFn(`${opts.app.baseUrl}/api/v3${path}`, { headers: { Authorization: `Bearer ${await access()}`, Accept: "application/json" } });
    if (r.status === 401) throw new StravaError("Strava refused the connection; connect Strava again", r.status);
    if (r.status === 429) throw new StravaError("Strava's request limit is reached; try again in 15 minutes", r.status);
    if (!r.ok) throw new StravaError(`Strava ${path.split("?")[0]} failed (HTTP ${r.status})`, r.status);
    return await r.json() as T;
  }

  const stravaId = (id: string) => {
    if (!id.startsWith("strava:")) throw new StravaError("Not a Strava activity");
    return id.slice(7);
  };

  return {
    name: "strava",
    pageSize: STRAVA_PAGE,
    // Like intervals.icu: a fallback source never rewrites what is stored.
    addOnly: true,
    async activities(page) {
      const raw = await json<Record<string, unknown>[]>(`/athlete/activities?page=${page + 1}&per_page=${STRAVA_PAGE}`);
      return (Array.isArray(raw) ? raw : []).map(mapStravaActivity).filter((a): a is ProviderActivity => !!a)
        .sort((x, y) => (x.startTimeLocal < y.startTimeLocal ? 1 : -1));
    },
    async detail(id): Promise<ProviderDetail> {
      const sid = stravaId(id);
      const streams = await json<StreamSet>(`/activities/${sid}/streams?keys=time,heartrate,velocity_smooth,altitude,cadence&key_by_type=true`);
      const laps = await json<Record<string, unknown>[]>(`/activities/${sid}/laps`);
      return { laps: mapStravaLaps(Array.isArray(laps) ? laps : [], streams.time?.data ?? null), stream: mapStravaStreams(streams) };
    },
    async shoes() {
      const me = await json<{ shoes?: Record<string, unknown>[] }>("/athlete");
      return (me.shoes ?? []).map(mapStravaShoe).filter((g): g is ProviderShoe => !!g);
    },
  };
}
