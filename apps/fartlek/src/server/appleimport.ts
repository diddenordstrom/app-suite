import { Encoder, Profile } from "@garmin/fitsdk";
import { sql } from "drizzle-orm";
import * as t from "./db/schema";
import type { Db } from "./db";
import type { AppleDay, AppleLap, AppleWorkout } from "../shared/applehealth";
import { FIT_PRODUCT, importFit, type FitImportResult } from "./fitimport";

/**
 * Apple Health workouts in (docs/decisions/fartlek-apple-health.md). Each workout is written as a FIT file
 * and goes through the FIT upload, so it is matched, kept and analysed exactly like a file from a watch:
 * a run Garmin also wrote to Apple Health is found as the same run and not counted twice.
 */
export const MAX_APPLE_BATCH = 25;
const MAX_POINTS = 50_000;
const MAX_SPAN_S = 48 * 3600;

const FIT_EPOCH_S = 631065600;
const SEMI = 2 ** 31 / 180;

/** HealthKit's activity type as FIT sport and sub-sport, so `typeKeyOf` gives Garmin's type key. */
export function fitSportOf(w: Pick<AppleWorkout, "type" | "indoor" | "route">): { sport: string; subSport: string } {
  const indoor = w.indoor && !w.route.length;
  switch (w.type) {
    case "Running": return { sport: "running", subSport: indoor ? "treadmill" : "generic" };
    case "Walking": return { sport: "walking", subSport: "generic" };
    case "Hiking": return { sport: "hiking", subSport: "generic" };
    case "Cycling": return { sport: "cycling", subSport: indoor ? "indoorCycling" : "generic" };
    case "Swimming": return { sport: "swimming", subSport: w.route.length ? "openWater" : "lapSwimming" };
    case "TraditionalStrengthTraining": case "FunctionalStrengthTraining": case "CoreTraining":
      return { sport: "training", subSport: "strengthTraining" };
    case "Rowing": return indoor ? { sport: "fitnessEquipment", subSport: "indoorRowing" } : { sport: "rowing", subSport: "generic" };
    case "Elliptical": return { sport: "fitnessEquipment", subSport: "elliptical" };
    case "CrossCountrySkiing": return { sport: "crossCountrySkiing", subSport: "generic" };
    case "Yoga": return { sport: "training", subSport: "yoga" };
    default: return { sport: "generic", subSport: "generic" };
  }
}

export class AppleInputError extends Error {}

const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** A workout from the request body, checked; throws AppleInputError on one that can't be used. */
export function parseAppleWorkout(x: unknown): AppleWorkout {
  if (!x || typeof x !== "object") throw new AppleInputError("not a workout");
  const o = x as Record<string, unknown>;
  const startMs = num(o.startMs, Date.UTC(2000, 0, 1), Date.now() + 86400000);
  const endMs = num(o.endMs, 0, Date.now() + 2 * 86400000);
  if (startMs == null || endMs == null || endMs <= startMs || endMs - startMs > MAX_SPAN_S * 1000) throw new AppleInputError("start and end are missing or wrong");
  const span = (endMs - startMs) / 1000;
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, MAX_POINTS) : []);
  const hr: AppleWorkout["hr"] = [];
  for (const p of list(o.hr)) {
    if (!Array.isArray(p)) continue;
    const s = num(p[0], 0, span), b = num(p[1], 20, 260);
    if (s != null && b != null) hr.push([Math.round(s), Math.round(b)]);
  }
  const route: AppleWorkout["route"] = [];
  for (const p of list(o.route)) {
    if (!Array.isArray(p)) continue;
    const s = num(p[0], -60, span + 60), lat = num(p[1], -90, 90), lon = num(p[2], -180, 180);
    if (s != null && lat != null && lon != null) route.push([Math.round(s), lat, lon, num(p[3], -500, 9000), num(p[4], 0, 100)]);
  }
  const laps: AppleLap[] = [];
  for (const l of list(o.laps).slice(0, 500)) {
    const r = (l ?? {}) as Record<string, unknown>;
    const s = num(r.startS, 0, span), d = num(r.durationS, 1, span);
    if (s != null && d != null) laps.push({ startS: Math.round(s), durationS: Math.round(d), kind: r.kind === "lap" ? "lap" : "segment" });
  }
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return {
    type: str(o.type, 60) ?? "Other",
    startMs, endMs,
    utcOffsetMin: num(o.utcOffsetMin, -14 * 60, 14 * 60) ?? 0,
    durationS: num(o.durationS, 1, span + 1) ?? span,
    distanceM: num(o.distanceM, 0, 1_000_000),
    elevGainM: num(o.elevGainM, 0, 20_000),
    kcal: num(o.kcal, 0, 50_000),
    avgHr: num(o.avgHr, 20, 260),
    maxHr: num(o.maxHr, 20, 260),
    indoor: o.indoor === true,
    source: str(o.source, 100),
    name: str(o.name, 200),
    hr: hr.sort((a, b) => a[0] - b[0]),
    route: route.sort((a, b) => a[0] - b[0]),
    laps,
  };
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Laps or splits that follow one another without overlapping; the watch's own laps before its splits. */
export function lapWindows(laps: AppleLap[], spanS: number): AppleLap[] {
  const pick = (kind: AppleLap["kind"]) => {
    const out: AppleLap[] = [];
    for (const l of laps.filter((x) => x.kind === kind).sort((a, b) => a.startS - b.startS)) {
      const prev = out.at(-1);
      if (prev && l.startS < prev.startS + prev.durationS - 2) continue;
      if (l.startS < spanS) out.push(l);
    }
    return out;
  };
  const own = pick("lap");
  return own.length >= 2 ? own : pick("segment");
}

/** The workout as a FIT activity file: records by the second, laps, the session and the local time. */
export function appleToFit(w: AppleWorkout, from: AppleOrigin = "export"): Uint8Array {
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  const put = (num: number, m: Record<string, unknown>) => enc.onMesg(num, m as unknown as M);
  const at = (s: number) => new Date(w.startMs + s * 1000);
  const spanS = Math.round((w.endMs - w.startMs) / 1000);
  const { sport, subSport } = fitSportOf(w);

  // Distance along the route, stretched to the workout's own total (Apple's figure is what the runner saw).
  const cum: number[] = [];
  let total = 0;
  w.route.forEach((p, i) => {
    if (i > 0) { const q = w.route[i - 1]!; total += haversine(q[1], q[2], p[1], p[2]); }
    cum.push(total);
  });
  const scale = w.distanceM && total > 0 ? w.distanceM / total : 1;

  interface Rec { hr?: number; lat?: number; lon?: number; ele?: number | null; speed?: number | null; dist?: number }
  const recs = new Map<number, Rec>();
  const rec = (s: number) => { let r = recs.get(s); if (!r) { r = {}; recs.set(s, r); } return r; };
  w.route.forEach((p, i) => {
    const s = Math.max(0, Math.min(spanS, p[0]));
    let speed = p[4];
    if (speed == null && i > 0) {
      const dt = p[0] - w.route[i - 1]![0];
      speed = dt > 0 ? ((cum[i]! - cum[i - 1]!) * scale) / dt : null;
    }
    Object.assign(rec(s), { lat: p[1], lon: p[2], ele: p[3], speed, dist: cum[i]! * scale });
  });
  for (const [s, b] of w.hr) rec(Math.max(0, Math.min(spanS, s))).hr = b;

  put(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: from === "shortcut" ? FIT_PRODUCT.appleShortcut : FIT_PRODUCT.appleExport, timeCreated: at(0), serialNumber: 1 });
  put(Profile.MesgNum.EVENT, { timestamp: at(0), event: "timer", eventType: "start" });
  for (const s of [...recs.keys()].sort((a, b) => a - b)) {
    const r = recs.get(s)!;
    const m: Record<string, unknown> = { timestamp: at(s) };
    if (r.hr != null) m.heartRate = r.hr;
    if (r.lat != null && r.lon != null) { m.positionLat = Math.round(r.lat * SEMI); m.positionLong = Math.round(r.lon * SEMI); }
    if (r.ele != null) m.enhancedAltitude = r.ele;
    if (r.speed != null) m.enhancedSpeed = Math.round(r.speed * 1000) / 1000;
    if (r.dist != null) m.distance = Math.round(r.dist * 100) / 100;
    put(Profile.MesgNum.RECORD, m);
  }

  const distAt = (s: number): number | null => {
    if (!w.route.length) return null;
    let lo = 0, hi = w.route.length - 1;
    if (s <= w.route[0]![0]) return 0;
    if (s >= w.route[hi]![0]) return cum[hi]! * scale;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (w.route[mid]![0] <= s) lo = mid; else hi = mid; }
    const a = w.route[lo]!, b = w.route[hi]!;
    const f = b[0] > a[0] ? (s - a[0]) / (b[0] - a[0]) : 0;
    return (cum[lo]! + (cum[hi]! - cum[lo]!) * f) * scale;
  };
  const hrIn = (from: number, to: number) => {
    const xs = w.hr.filter(([s]) => s >= from && s < to).map(([, b]) => b);
    return xs.length ? { avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), max: Math.max(...xs) } : null;
  };

  const windows = w.route.length ? lapWindows(w.laps, spanS) : [];
  const laps = windows.length ? windows : [{ startS: 0, durationS: spanS, kind: "end" as const }];
  laps.forEach((l, i) => {
    const end = Math.min(spanS, l.startS + l.durationS);
    const from = distAt(l.startS), to = distAt(end);
    const h = hrIn(l.startS, end);
    const whole = laps.length === 1;
    put(Profile.MesgNum.LAP, {
      timestamp: at(end), startTime: at(l.startS), messageIndex: i,
      totalElapsedTime: end - l.startS, totalTimerTime: whole ? w.durationS : end - l.startS,
      totalDistance: whole && w.distanceM != null ? w.distanceM : from != null && to != null ? Math.round((to - from) * 100) / 100 : undefined,
      avgHeartRate: h?.avg ?? (whole ? w.avgHr ?? undefined : undefined), maxHeartRate: h?.max ?? (whole ? w.maxHr ?? undefined : undefined),
      sport, subSport, event: "lap", eventType: "stop",
      lapTrigger: l.kind === "lap" ? "manual" : l.kind === "segment" ? "distance" : "sessionEnd",
    });
  });

  const h = hrIn(0, spanS + 1);
  const first = w.route[0];
  put(Profile.MesgNum.EVENT, { timestamp: at(spanS), event: "timer", eventType: "stopAll" });
  put(Profile.MesgNum.SESSION, {
    timestamp: at(spanS), startTime: at(0), totalElapsedTime: spanS, totalTimerTime: w.durationS,
    totalDistance: w.distanceM ?? (total > 0 ? Math.round(total) : undefined),
    avgHeartRate: w.avgHr ?? h?.avg, maxHeartRate: w.maxHr ?? h?.max,
    totalAscent: w.elevGainM != null ? Math.round(w.elevGainM) : undefined,
    totalCalories: w.kcal ?? undefined,
    startPositionLat: first ? Math.round(first[1] * SEMI) : undefined, startPositionLong: first ? Math.round(first[2] * SEMI) : undefined,
    sport, subSport, event: "session", eventType: "stop", firstLapIndex: 0, numLaps: laps.length, messageIndex: 0,
  });
  put(Profile.MesgNum.ACTIVITY, {
    timestamp: at(spanS), localTimestamp: Math.round(w.endMs / 1000) - FIT_EPOCH_S + w.utcOffsetMin * 60,
    totalTimerTime: w.durationS, numSessions: 1, type: "manual", event: "activity", eventType: "stop",
  });
  return enc.close();
}

export type AppleImportResult = (FitImportResult & { ok: true }) | { ok: false; error: string };

/** Where a workout came from: Health's export (route, splits) or a Shortcuts automation (totals and heart rate). */
export type AppleOrigin = "export" | "shortcut";

export function importAppleWorkouts(db: Db, userId: number, items: unknown[], from: AppleOrigin = "export"): AppleImportResult[] {
  return items.slice(0, MAX_APPLE_BATCH).map((x) => {
    try {
      const w = parseAppleWorkout(x);
      const res = importFit(db, userId, appleToFit(w, from), { fileName: `apple-${w.startMs}.fit`, name: w.name });
      return { ok: true as const, ...res };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message.slice(0, 200) };
    }
  });
}

export const MAX_APPLE_DAYS = 400;

/**
 * Resting heart rate and time asleep per day from the export. They only fill in: a resting heart rate a
 * synced source already stored stays, and the row is marked as not fetched (fetchedAt 0), so a provider's
 * sync still fetches that day. Apple's HRV (SDNN) is not taken: readiness reads Garmin's rMSSD.
 */
export function importAppleDays(db: Db, userId: number, items: unknown[]): number {
  let n = 0;
  for (const x of items.slice(0, MAX_APPLE_DAYS)) {
    const d = (x ?? {}) as Partial<AppleDay>;
    if (typeof d.date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(d.date)) continue;
    const rhr = num(d.restingHr, 25, 150), sleepS = num(d.sleepS, 600, 20 * 3600);
    if (rhr == null && sleepS == null) continue;
    db.insert(t.wellness).values({ userId, date: d.date, restingHr: rhr, sleepS: sleepS == null ? null : Math.round(sleepS), fetchedAt: 0 })
      .onConflictDoUpdate({
        target: [t.wellness.userId, t.wellness.date],
        set: { restingHr: sql`coalesce(${t.wellness.restingHr}, excluded.resting_hr)`, sleepS: sql`coalesce(excluded.sleep_s, ${t.wellness.sleepS})` },
      }).run();
    n++;
  }
  return n;
}
