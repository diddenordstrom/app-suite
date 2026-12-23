import { Decoder, Stream as FitStream } from "@garmin/fitsdk";
import { unzipSync } from "fflate";
import type { Discipline, Lap, LapTrigger, Segment, Stream, ZoneBounds } from "../../shared/types";
import { MAX_SEGMENTS } from "../../shared/swimrun";
import { MAX_BIKE_POWER, MAX_POWER, powerStats } from "../../shared/power";
import { disciplineOf } from "../../shared/sports";
import type { FitHint, ProviderDetail } from "./types";
import { numIn, sameDay, streamFromLengths, swimExtras, type LengthMesg, type SwimExtras } from "./swimfit";

/** Garmin's download endpoint returns a ZIP holding `<id>_ACTIVITY.fit`. Accepts a raw FIT too. */
export function extractFit(bytes: Uint8Array): Uint8Array {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes);
    const name = Object.keys(files).find((n) => n.toLowerCase().endsWith(".fit"));
    if (!name) throw new Error("no .fit file in the download");
    return files[name];
  }
  return bytes;
}

interface LapMesg {
  startTime?: Date; totalTimerTime?: number; totalElapsedTime?: number; totalDistance?: number; avgHeartRate?: number; maxHeartRate?: number;
  avgRunningCadence?: number; avgCadence?: number; avgFractionalCadence?: number; totalAscent?: number; totalDescent?: number; lapTrigger?: string;
  avgPower?: number; maxPower?: number; normalizedPower?: number; avgSwimmingCadence?: number; swimStroke?: string | number; sport?: string | number; subSport?: string | number;
}
interface RecordMesg {
  /** Undocumented field 140: grade-adjusted speed in mm/s (what Garmin Connect shows as GAP). */
  140?: number;
  /** Running power in watts, as the watch's own power or a pod's (docs/decisions/fartlek-pace-power-zones.md). */
  power?: number;
  /** Developer fields by the decoder's key; Stryd's Connect IQ app writes its power here, named "Power". */
  developerFields?: Record<string, number>;
  positionLat?: number; positionLong?: number;
  timestamp?: Date; heartRate?: number; enhancedSpeed?: number; speed?: number; enhancedAltitude?: number; altitude?: number; cadence?: number; fractionalCadence?: number;
}

const TRIGGERS: Record<string, LapTrigger> = {
  manual: "manual", distance: "distance", time: "time", sessionEnd: "end",
  positionStart: "position", positionLap: "position", positionWaypoint: "position", positionMarked: "position",
};

/** Garmin stores running cadence per foot (strides/min) plus a fraction; Fartlek shows steps per minute. */
export function stepsPerMinute(perFoot: number | undefined, fraction: number | undefined): number | null {
  if (perFoot == null || perFoot <= 0) return null;
  return Math.round((perFoot + (fraction ?? 0)) * 2);
}

/** A ride's rpm or a swim's strokes per minute, as the watch counts them: never doubled. 0 is coasting, left out like a run's. */
export function perMinute(count: unknown, fraction: unknown): number | null {
  const v = numIn(count, 0, 250);
  return v == null || v === 0 ? null : Math.round((v + (numIn(fraction, 0, 1) ?? 0)) * 10) / 10;
}

const round = (v: number | undefined, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

/**
 * Garmin's grade-adjusted speed (m/s) when it looks like one: the field is undocumented, so it is only
 * believed within a plausible factor of the real speed.
 */
export function gapSpeed(r: RecordMesg, speed: number | undefined): number | null {
  const raw = r[140];
  if (raw == null || speed == null) return null;
  const v = raw / 1000;
  if (speed < 0.5) return v < 0.5 ? v : null;
  const f = v / speed;
  return f >= 0.6 && f <= 1.6 ? v : null;
}

/** The key of a developer field named "Power" (in watts) in the file's field descriptions, e.g. Stryd's; null without one. */
export function devPowerKey(fieldDescriptions: { key?: number; fieldName?: string | string[]; units?: string | string[] }[] | undefined): number | null {
  const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const hit = fieldDescriptions?.find((d) => d.key != null && /^power$/i.test(text(d.fieldName).trim()) && /^w(att)?s?$/i.test(text(d.units).trim()));
  return hit?.key ?? null;
}

const validPower = (v: unknown, max = MAX_POWER): v is number => typeof v === "number" && v >= 0 && v <= max;

/**
 * Which power a file's records carry: the standard `power` field (a watch's own running power) or a developer field named
 * "Power" (Stryd), whichever has more samples above zero. Null when neither.
 */
export function powerSource(records: RecordMesg[], devKey: number | null, max = MAX_POWER): "power" | "dev" | null {
  let std = 0, dev = 0;
  for (const r of records) {
    if (validPower(r.power, max) && r.power > 0) std++;
    if (devKey != null && validPower(r.developerFields?.[devKey], max) && r.developerFields![devKey] > 0) dev++;
  }
  return std === 0 && dev === 0 ? null : dev > std ? "dev" : "power";
}

type Messages = ReturnType<Decoder["read"]>["messages"];
interface Leg { session: SessionMesg; /** The session's place in the file. */ index: number; from: number; to: number; sport: Discipline | null }

const sportOfMesg = (m: { sport?: unknown; subSport?: unknown } | undefined): Discipline | null => (m?.sport == null ? null : disciplineOf(typeKeyOf(m.sport, m.subSport)));

/** The legs of a multisport file, in order, transitions left out. Each lasts until the next session starts, so what falls on the border has one owner. */
function legsOf(messages: Messages): Leg[] {
  const all = ((messages.sessionMesgs ?? []) as SessionMesg[]).map((session, index) => ({ session, index })).filter((x) => x.session.startTime)
    .sort((a, b) => a.session.startTime!.getTime() - b.session.startTime!.getTime());
  return all.map((x, i) => ({ ...x, from: x.session.startTime!.getTime(), to: all[i + 1]?.session.startTime!.getTime() ?? Infinity, sport: sportOfMesg(x.session) }))
    .filter((x) => x.session.sport !== "transition");
}
/** Several sessions of one sport are one activity, as before; only different sports make legs. */
const isMultisport = (legs: Leg[]) => new Set(legs.map((l) => l.session.sport)).size > 1;

/* ---------- Swimrun (docs/decisions/fartlek-swimrun.md) ---------- */

/** The sessions of a file in order, the change overs between them included. */
const sessionsInOrder = (messages: Messages): SessionMesg[] =>
  ((messages.sessionMesgs ?? []) as SessionMesg[]).filter((s) => s.startTime).sort((a, b) => a.startTime!.getTime() - b.startTime!.getTime());

/** A session or a lap on foot, in the water or changing over; null for anything else, and for one that doesn't say. */
function stretchSport(m: { sport?: unknown }): Segment["sport"] | null {
  if (m.sport === "running" || m.sport === "walking" || m.sport === "hiking") return "run";
  if (m.sport === "swimming") return "swim";
  return m.sport === "transition" ? "transition" : null;
}

/** Fewer legs of running and open water than this are a run-swim-run or a swim and a run, not a swimrun. */
const SWIMRUN_MIN_LEGS = 4;

/**
 * Whether a file says it is a swimrun: the watch marks it, or it is legs of running and open water in turns, several of them.
 * A triathlon (with its ride) and a pool swim followed by a run are not.
 */
function isSwimrunFile(messages: Messages): boolean {
  const sessions = sessionsInOrder(messages);
  if (sessions.some((s) => s.sport === "cycling")) return false;
  if (sessions.some((s) => s.subSport === "swimRun")) return true;
  const legs = sessions.filter((s) => s.sport !== "transition");
  return legs.length >= SWIMRUN_MIN_LEGS && legs.every((s) => (s.sport === "running" || s.sport === "swimming") && s.subSport !== "lapSwimming")
    && new Set(legs.map((s) => s.sport)).size === 2;
}

/**
 * A swimrun's stretches: the file's sessions when it has several, else the one session's laps. Laps of the same sport in a row are
 * one stretch. Null when any of them doesn't say what it is, or when it isn't both on foot and in the water: nothing is guessed.
 */
function segmentsOf(messages: Messages): Segment[] | null {
  const sessions = sessionsInOrder(messages);
  const parts: (LapMesg | SessionMesg)[] = sessions.length > 1 ? sessions
    : ((messages.lapMesgs ?? []) as LapMesg[]).filter((l) => l.startTime).sort((a, b) => a.startTime!.getTime() - b.startTime!.getTime());
  const t0 = sessions[0]?.startTime?.getTime() ?? parts[0]?.startTime?.getTime();
  if (t0 == null || !parts.length) return null;
  const out: (Segment & { hrS: number })[] = [];
  for (const p of parts) {
    let sport = stretchSport(p);
    const durationS = numIn(p.totalTimerTime, 0, MAX_SWIMRUN_S) ?? numIn(p.totalElapsedTime, 0, MAX_SWIMRUN_S);
    const startS = numIn(Math.round((p.startTime!.getTime() - t0) / 1000), 0, MAX_SWIMRUN_S);
    // A time or a start no session could have says the file is not to be trusted.
    if (!sport || durationS == null || startS == null) return null;
    if (!(durationS > 0)) continue;
    const distanceM = numIn(p.totalDistance, 0, 1_000_000) ?? 0;
    // Standing still on land: a lap on foot that went nowhere.
    if (sport === "run" && distanceM < 1) sport = "transition";
    const hr = numIn(p.avgHeartRate, 20, 250), last = out.at(-1);
    if (last?.sport === sport) {
      if (hr != null) { last.avgHr = ((last.avgHr ?? 0) * last.hrS + hr * durationS) / (last.hrS + durationS); last.hrS += durationS; }
      last.durationS += durationS;
      last.distanceM += distanceM;
    } else out.push({ sport, startS, durationS, distanceM, avgHr: hr, hrS: hr == null ? 0 : durationS });
    if (out.length > MAX_SEGMENTS) return null;
  }
  if (!out.some((s) => s.sport === "run") || !out.some((s) => s.sport === "swim")) return null;
  return out.map((s) => ({ sport: s.sport, startS: s.startS, durationS: Math.round(s.durationS), distanceM: Math.round(s.distanceM), avgHr: s.avgHr == null ? null : Math.round(s.avgHr) }));
}
/** No swimrun is longer than this (s). */
const MAX_SWIMRUN_S = 2 * 86400;

/** The whole of a swimrun's file as one activity. Change overs are in its time, so it is the time from start to end. */
function swimrunSummary(messages: Messages): FitSummary {
  const sessions = sessionsInOrder(messages);
  if (sessions.length < 2) {
    const one = summaryOf(messages), s = sessions[0];
    return { ...one, typeKey: "swimrun", durationS: numIn(s?.totalElapsedTime, 0, MAX_SWIMRUN_S) ?? one.durationS };
  }
  const all = sessions.map((session) => summaryOf(messages, { session, index: ((messages.sessionMesgs ?? []) as SessionMesg[]).indexOf(session), from: session.startTime!.getTime(), to: Infinity, sport: null }));
  const first = all[0], sum = (f: (s: FitSummary) => number) => all.reduce((a, s) => a + f(s), 0);
  const end = Math.max(...sessions.map((s) => s.startTime!.getTime() + (numIn(s.totalElapsedTime ?? s.totalTimerTime, 0, MAX_SWIMRUN_S) ?? 0) * 1000));
  const withHr = all.filter((s) => s.avgHr != null && s.durationS > 0), hrS = withHr.reduce((a, s) => a + s.durationS, 0);
  const zones = all.filter((s) => s.zoneSecs);
  return {
    startMs: first.startMs, utcOffsetS: first.utcOffsetS, typeKey: "swimrun",
    distanceM: sum((s) => s.distanceM),
    durationS: numIn((end - first.startMs) / 1000, 0, MAX_SWIMRUN_S) ?? sum((s) => s.durationS),
    avgHr: hrS ? Math.round(withHr.reduce((a, s) => a + s.avgHr! * s.durationS, 0) / hrS) : null,
    maxHr: all.some((s) => s.maxHr != null) ? Math.max(...all.map((s) => s.maxHr ?? 0)) : null,
    elevationGain: all.some((s) => s.elevationGain != null) ? sum((s) => s.elevationGain ?? 0) : null,
    zoneSecs: zones.length ? ([0, 1, 2, 3, 4].map((i) => zones.reduce((a, s) => a + s.zoneSecs![i], 0)) as FitSummary["zoneSecs"]) : null,
  };
}

/** The leg an activity is: its sport, the nearest start when the sport comes twice. The first leg when none fits. */
function legFor(messages: Messages, hint: FitHint & { sport: Discipline }): Leg | null {
  const legs = legsOf(messages);
  if (!isMultisport(legs)) return null;
  const same = legs.filter((l) => l.sport === hint.sport);
  const want = hint.startLocal ? Date.parse(`${hint.startLocal.replace(" ", "T")}Z`) : NaN;
  if (same.length < 2 || !Number.isFinite(want)) return same[0] ?? legs[0];
  const offset = utcOffset(messages);
  // Without the file's own offset only the minutes within a quarter are comparable: every time zone is a whole number of quarters.
  const off = (l: Leg) => {
    const d = l.from + (offset ?? 0) * 1000 - want;
    return offset != null ? Math.abs(d) : Math.abs(d - Math.round(d / 900_000) * 900_000);
  };
  return same.reduce((a, b) => (off(b) < off(a) ? b : a));
}

/** Parse at most this many metres per second as a speed on a bike or in water: above it is a sensor fault. */
const MAX_SPEED = 45;

/**
 * Parse once on sync into laps + a ~5 s stream (D25). `gap: true` also reads Garmin's grade-adjusted
 * speed, for step detection's on-demand parse (shared/streamsteps.ts); it is never stored.
 * `hint` says which activity the file is read for: it picks the leg of a multisport file and the sport when the file doesn't
 * say. Without one, a multisport file is read whole, as a run.
 */
export function parseFit(bytes: Uint8Array, bucket = 5, opts: { gap?: boolean; hint?: FitHint | null } = {}): ProviderDetail {
  const fit = extractFit(bytes);
  const decoder = new Decoder(FitStream.fromByteArray(Array.from(fit)));
  if (!decoder.isFIT()) throw new Error("not a FIT file");
  const { messages, errors } = decoder.read(opts.gap ? { includeUnknownData: true } : undefined);

  const swimrun = opts.hint?.swimrun === "listed" || (opts.hint?.swimrun === "maybe" && isSwimrunFile(messages));
  const leg = opts.hint?.sport && !swimrun ? legFor(messages, { ...opts.hint, sport: opts.hint.sport }) : null;
  const inLeg = (d: Date | undefined) => !leg || (d != null && d.getTime() >= leg.from && d.getTime() < leg.to);
  const sessions = (messages.sessionMesgs ?? []) as SessionMesg[];
  const session = leg?.session ?? sessions[0] ?? null;
  const lapMesgs = ((messages.lapMesgs ?? []) as LapMesg[]).filter((l) => inLeg(l.startTime));
  const lengthMesgs = sameDay((messages.lengthMesgs ?? []) as LengthMesg[], session?.startTime).filter((l) => inLeg(l.startTime));
  // A swimrun is read whole and as none of the three.
  const sport: Discipline | null = swimrun ? null : opts.hint?.sport ?? (isMultisport(legsOf(messages)) ? null : session ? sportOfMesg(session) : sportOfMesg(lapMesgs[0])) ?? "run";
  const run = sport === "run", bike = sport === "bike", swim = sport === "swim";

  // A cut-off file: a ride or a swim is still worth its laps or lengths.
  if (errors.length && !messages?.recordMesgs?.length && (run || (!lapMesgs.length && !lengthMesgs.length))) throw new Error(`FIT decode failed: ${String(errors[0])}`);

  const records = ((messages.recordMesgs ?? []) as RecordMesg[]).filter((r) => r.timestamp && inLeg(r.timestamp));
  let t0: number | null = records[0]?.timestamp!.getTime() ?? null;
  // A pool swim's first record can come as late as the end of the first length, or never.
  if (swim) {
    const starts = [session?.startTime, records[0]?.timestamp, lengthMesgs.find((l) => l.startTime)?.startTime].filter((d) => d != null).map((d) => d.getTime());
    t0 = starts.length ? Math.min(...starts) : null;
  }
  const devKey = devPowerKey(messages.fieldDescriptionMesgs as Parameters<typeof devPowerKey>[0]);
  const maxW = bike ? MAX_BIKE_POWER : MAX_POWER;
  let pSource = swim ? null : powerSource(records, devKey, maxW);
  // A developer field named Power is a running pod's idea; on a bike the meter's own field goes first.
  if (bike && pSource === "dev" && powerSource(records, null, maxW)) pSource = "power";
  const powerAt = (r: RecordMesg): number | null => {
    const v = pSource === "dev" ? r.developerFields?.[devKey!] : pSource ? r.power : null;
    return validPower(v, maxW) ? v : null;
  };
  const cadenceOf = run ? stepsPerMinute : perMinute;

  let extras: SwimExtras | null = null;
  if (swim) {
    // Whatever is odd about the lengths, the laps, the curve and the file are still worth keeping.
    try { extras = swimExtras(lengthMesgs, lapMesgs, session, t0); } catch (e) { console.warn(`swim lengths: ${(e as Error).message}`); }
  }

  const laps: Lap[] = lapMesgs.map((l, index) => {
    const startS = t0 != null && l.startTime ? Math.max(0, Math.round((l.startTime.getTime() - t0) / 1000)) : null;
    const trigger = l.lapTrigger ? (TRIGGERS[l.lapTrigger] ?? "other") : null;
    if (!run) {
      const lap: Lap = {
        index, distanceM: numIn(l.totalDistance, 0, 2_000_000) ?? 0, durationS: numIn(l.totalTimerTime, 0, 1e6) ?? numIn(l.totalElapsedTime, 0, 1e6) ?? 0,
        avgHr: numIn(l.avgHeartRate, 20, 250), startS, trigger, maxHr: numIn(l.maxHeartRate, 20, 250),
        cadence: perMinute((swim ? l.avgSwimmingCadence : undefined) ?? l.avgCadence, l.avgFractionalCadence),
        elevGain: round(numIn(l.totalAscent, 0, 20_000) ?? undefined), elevLoss: round(numIn(l.totalDescent, 0, 20_000) ?? undefined),
      };
      return swim ? { ...lap, ...extras?.laps[index] } : { ...lap, ...lapPower(l, records, powerAt) };
    }
    return {
      index,
      distanceM: l.totalDistance ?? 0,
      durationS: l.totalTimerTime ?? l.totalElapsedTime ?? 0,
      avgHr: l.avgHeartRate ?? null,
      startS,
      trigger,
      maxHr: l.maxHeartRate ?? null,
      cadence: stepsPerMinute(l.avgRunningCadence ?? l.avgCadence, l.avgFractionalCadence),
      elevGain: round(l.totalAscent),
      elevLoss: round(l.totalDescent),
    };
  });

  let stream: Stream | null = null;
  if (records.length && t0 != null) {
    const buckets = new Map<number, { hr: number[]; sp: number[]; alt: number[]; cad: number[]; gap: number[]; pw: number[] }>();
    for (const r of records) {
      const k = Math.floor((r.timestamp!.getTime() - t0) / 1000 / bucket) * bucket;
      const b = buckets.get(k) ?? { hr: [], sp: [], alt: [], cad: [], gap: [], pw: [] };
      const hr = run ? r.heartRate : numIn(r.heartRate, 20, 250);
      if (hr != null) b.hr.push(hr);
      const sp = run ? r.enhancedSpeed ?? r.speed : numIn(r.enhancedSpeed ?? r.speed, 0, MAX_SPEED);
      if (sp != null) b.sp.push(sp);
      if (opts.gap && run) { const g = gapSpeed(r, sp ?? undefined); if (g != null) b.gap.push(g); }
      const alt = run ? r.enhancedAltitude ?? r.altitude : numIn(r.enhancedAltitude ?? r.altitude, -500, 9000);
      if (alt != null) b.alt.push(alt);
      const pw = powerAt(r);
      if (pw != null) b.pw.push(pw);
      const cad = cadenceOf(r.cadence, r.fractionalCadence);
      if (cad != null) b.cad.push(cad);
      buckets.set(k, b);
    }
    const avg = (xs: number[], d: number) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10 ** d) / 10 ** d : null);
    const keys = [...buckets.keys()].sort((a, b) => a - b);
    stream = {
      t: keys,
      hr: keys.map((k) => avg(buckets.get(k)!.hr, 0)),
      speed: keys.map((k) => avg(buckets.get(k)!.sp, 2)),
      alt: keys.map((k) => avg(buckets.get(k)!.alt, 1)),
      cad: keys.map((k) => avg(buckets.get(k)!.cad, 0)),
    };
    if (pSource) stream.power = keys.map((k) => avg(buckets.get(k)!.pw, 0));
    if (opts.gap && keys.some((k) => buckets.get(k)!.gap.length)) stream.gap = keys.map((k) => avg(buckets.get(k)!.gap, 2));
  }
  if (extras?.speedAt) {
    // In a pool the records' own speed is one value a length, and it lags; the lengths know when each one was swum.
    if (stream?.hr.some((v) => v != null)) stream.speed = stream.t.map(extras.speedAt);
    else stream = streamFromLengths(extras, bucket) ?? stream;
  }
  return { laps, stream, fit, ...(swimrun ? { segments: segmentsOf(messages) } : {}), ...(swim ? { swim: extras?.swim ?? null } : {}), ...(bike && !pSource ? sessionPower(session) : {}) };
}

/** A ride's watts in one lap: the watch's own figures, and what the records give where it has none. */
function lapPower(l: LapMesg, records: RecordMesg[], powerAt: (r: RecordMesg) => number | null): Pick<Lap, "avgPower" | "normPower" | "maxPower"> {
  let avgPower = numIn(l.avgPower, 0, MAX_BIKE_POWER), normPower = numIn(l.normalizedPower, 0, MAX_BIKE_POWER), maxPower = numIn(l.maxPower, 0, MAX_BIKE_POWER);
  const secs = l.totalElapsedTime ?? l.totalTimerTime;
  if ((avgPower == null || normPower == null || maxPower == null) && l.startTime && secs) {
    const from = l.startTime.getTime(), mine = records.filter((r) => r.timestamp!.getTime() >= from && r.timestamp!.getTime() < from + secs * 1000);
    const power = mine.map(powerAt), none = mine.map(() => null);
    const ps = powerStats({ t: mine.map((r) => (r.timestamp!.getTime() - from) / 1000), hr: none, speed: none, alt: none, power }, MAX_BIKE_POWER);
    avgPower ??= ps?.avg ?? null; normPower ??= ps?.np ?? null;
    if (ps) maxPower ??= power.reduce<number>((a, w) => Math.max(a, w ?? 0), 0);
  }
  return { ...(avgPower != null ? { avgPower } : {}), ...(normPower != null ? { normPower } : {}), ...(maxPower != null ? { maxPower } : {}) };
}

/** The watch's totals for a ride whose records carry no watts. */
function sessionPower(s: SessionMesg | null): Pick<ProviderDetail, "power"> {
  const avg = numIn(s?.avgPower, 1, MAX_BIKE_POWER);
  return avg == null ? {} : { power: { avg: Math.round(avg), np: round(numIn(s?.normalizedPower, 1, MAX_BIKE_POWER) ?? undefined) } };
}

interface TimeInZoneMesg { referenceMesg?: string; hrZoneHighBoundary?: number[] | number; maxHeartRate?: number; thresholdHeartRate?: number }

/** The watch's heart-rate zones as the activity was recorded with them, from the FIT file's time-in-zone message. */
export interface WatchZones { bounds: ZoneBounds; maxHr: number | null; thresholdHr: number | null }

/**
 * The watch's zones from a FIT file, or null when it has none. `hr_zone_high_boundary` holds the top of
 * each zone from zone 0 (below zone 1) up: [z0, z1, z2, z3, z4, z5], so zones 1–4's tops are entries 1–4
 * (Garmin's defaults for max 195 are 98 / 117 / 137 / 156 / 176 / 195, i.e. 50–100 %).
 */
export function watchZonesFromFit(bytes: Uint8Array): WatchZones | null {
  const decoder = new Decoder(FitStream.fromByteArray(Array.from(extractFit(bytes))));
  if (!decoder.isFIT()) return null;
  const { messages } = decoder.read();
  const all = ((messages.timeInZoneMesgs ?? []) as TimeInZoneMesg[]).filter((m) => Array.isArray(m.hrZoneHighBoundary) && m.hrZoneHighBoundary.length >= 5);
  const m = all.find((x) => x.referenceMesg === "session") ?? all.at(-1);
  if (!m) return null;
  const b = m.hrZoneHighBoundary as number[];
  const bounds = (b.length >= 6 ? b.slice(1, 5) : b.slice(0, 4)) as ZoneBounds;
  const ok = bounds.every((v, i) => v >= 40 && v <= 240 && (i === 0 || v > bounds[i - 1]!));
  if (!ok) return null;
  const hr = (v: number | undefined) => (v != null && v >= 40 && v <= 240 ? v : null);
  return { bounds, maxHr: hr(m.maxHeartRate), thresholdHr: hr(m.thresholdHeartRate) };
}

interface SessionMesg {
  startPositionLat?: number; startPositionLong?: number;
  startTime?: Date; timestamp?: Date; totalTimerTime?: number; totalElapsedTime?: number; totalDistance?: number;
  avgHeartRate?: number; maxHeartRate?: number; totalAscent?: number; sport?: string | number; subSport?: string | number;
  avgPower?: number; normalizedPower?: number; totalMovingTime?: number; poolLength?: number; poolLengthUnit?: string | number; numActiveLengths?: number;
}
interface ActivityMesg { timestamp?: Date; localTimestamp?: number }
interface TimeInZoneTimesMesg { referenceMesg?: string; referenceIndex?: number; timeInHrZone?: number[] | number }

/** Seconds between the Unix epoch and FIT's (1989-12-31T00:00:00Z); local_date_time fields count from FIT's. */
const FIT_EPOCH_S = 631065600;

/** Seconds the watch's local time was ahead of UTC, to the quarter; null when the file doesn't say. */
function utcOffset(messages: Messages): number | null {
  const act = ((messages.activityMesgs ?? []) as ActivityMesg[])[0];
  const offset = act?.timestamp && act.localTimestamp != null ? Math.round((act.localTimestamp + FIT_EPOCH_S - act.timestamp.getTime() / 1000) / 900) * 900 : null;
  return offset != null && Math.abs(offset) <= 14 * 3600 ? offset : null;
}

/** A ride's kind as Garmin names it; the rest are plain "cycling". */
const RIDES: Record<string, string> = { indoorCycling: "indoor_cycling", spin: "indoor_cycling", virtualActivity: "virtual_ride", mountain: "mountain_biking", gravelCycling: "gravel_cycling", road: "road_biking" };

/** FIT sport and sub-sport as a Garmin Connect type key, so an uploaded run is a run like a synced one. */
export function typeKeyOf(sport: unknown, subSport: unknown): string {
  const s = typeof sport === "string" ? sport : "other";
  const sub = typeof subSport === "string" ? subSport : "generic";
  if (s === "running") {
    const runs: Record<string, string> = { trail: "trail_running", treadmill: "treadmill_running", track: "track_running", street: "street_running", indoorRunning: "indoor_running", virtualActivity: "virtual_run" };
    return runs[sub] ?? "running";
  }
  if (s === "training" && sub === "strengthTraining") return "strength_training";
  if (s === "cycling" && RIDES[sub]) return RIDES[sub];
  if (s === "swimming" && sub === "lapSwimming") return "lap_swimming";
  if (s === "swimming" && sub === "openWater") return "open_water_swimming";
  if (s === "fitnessEquipment" && (sub === "indoorCycling" || sub === "spin")) return "indoor_cycling";
  if (s === "fitnessEquipment") return sub === "treadmill" ? "treadmill_running" : sub === "indoorRowing" ? "indoor_rowing" : sub === "elliptical" ? "elliptical" : "fitness_equipment";
  return s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** What an activity list row needs, read from a FIT file's session: start (UTC and, when the file says, local), totals and time in zones. */
export interface FitSummary {
  startMs: number;
  /** Seconds the watch's local time was ahead of UTC at the start; null when the file has no local timestamp. */
  utcOffsetS: number | null;
  typeKey: string;
  distanceM: number;
  durationS: number;
  avgHr: number | null;
  maxHr: number | null;
  elevationGain: number | null;
  zoneSecs: [number, number, number, number, number] | null;
}

function readSummary(bytes: Uint8Array): Messages {
  const decoder = new Decoder(FitStream.fromByteArray(Array.from(extractFit(bytes))));
  if (!decoder.isFIT()) throw new Error("not a FIT file");
  return decoder.read().messages;
}

export function fitSummary(bytes: Uint8Array): FitSummary {
  return summaryOf(readSummary(bytes));
}

/** One summary per leg of a multisport file, transitions left out; any other file gives its one. */
export function fitLegs(bytes: Uint8Array, { swimrun = false }: { swimrun?: boolean } = {}): FitSummary[] {
  const messages = readSummary(bytes), legs = legsOf(messages);
  if (swimrun && isSwimrunFile(messages)) return [swimrunSummary(messages)];
  return isMultisport(legs) ? legs.map((l) => summaryOf(messages, l)) : [summaryOf(messages)];
}

function summaryOf(messages: Messages, leg?: Leg): FitSummary {
  const s = leg?.session ?? ((messages.sessionMesgs ?? []) as SessionMesg[])[0];
  const records = ((messages.recordMesgs ?? []) as RecordMesg[]).filter((r) => r.timestamp && (!leg || (r.timestamp.getTime() >= leg.from && r.timestamp.getTime() < leg.to)));
  const lap = ((messages.lapMesgs ?? []) as LapMesg[])[0];
  const start = s?.startTime ?? records[0]?.timestamp;
  if (!start) throw new Error("no start time in the FIT file");
  const tiz = ((messages.timeInZoneMesgs ?? []) as TimeInZoneTimesMesg[]).find((m) => m.referenceMesg === "session" && Array.isArray(m.timeInHrZone) && (!leg || m.referenceIndex === leg.index));
  // timeInHrZone runs from zone 0 (below zone 1) up, like the boundaries above.
  const tz = tiz?.timeInHrZone as number[] | undefined;
  const zoneSecs = tz && tz.length >= 6 ? (tz.slice(1, 6).map((v) => Math.round(v ?? 0)) as FitSummary["zoneSecs"]) : null;
  const lastT = records.at(-1)?.timestamp?.getTime();
  // A file cut off before its session still says on its laps that it was a ride or a swim.
  const kind = !s && lap && ["bike", "swim"].includes(sportOfMesg(lap) ?? "") ? lap : s;
  return {
    startMs: start.getTime(),
    utcOffsetS: utcOffset(messages),
    typeKey: typeKeyOf(kind?.sport, kind?.subSport),
    distanceM: s?.totalDistance ?? 0,
    durationS: s?.totalTimerTime ?? s?.totalElapsedTime ?? (lastT ? (lastT - start.getTime()) / 1000 : 0),
    avgHr: s?.avgHeartRate ?? null,
    maxHr: s?.maxHeartRate ?? null,
    elevationGain: round(s?.totalAscent),
    zoneSecs,
  };
}

interface FileIdMesg { manufacturer?: string | number; product?: number }

/** The file id's product when the file was written by Fartlek itself ("development" manufacturer), else null. */
export function fitProduct(bytes: Uint8Array): number | null {
  const decoder = new Decoder(FitStream.fromByteArray(Array.from(extractFit(bytes))));
  if (!decoder.isFIT()) return null;
  const { messages } = decoder.read();
  const id = ((messages.fileIdMesgs ?? []) as FileIdMesg[])[0];
  return id && id.manufacturer === "development" && typeof id.product === "number" ? id.product : null;
}

/** FIT positions are semicircles: 2^31 of them make 180 degrees. */
const SEMICIRCLE = 180 / 2 ** 31;

/** Where and when a run happened, for the weather lookup (server/weather.ts); null without a position (treadmill, indoor). */
export interface FitPlace { lat: number; lon: number; startMs: number; endMs: number }

export function fitPlace(bytes: Uint8Array): FitPlace | null {
  const decoder = new Decoder(FitStream.fromByteArray(Array.from(extractFit(bytes))));
  if (!decoder.isFIT()) throw new Error("not a FIT file");
  const { messages } = decoder.read();
  const s = ((messages.sessionMesgs ?? []) as SessionMesg[])[0];
  const records = ((messages.recordMesgs ?? []) as RecordMesg[]).filter((r) => r.timestamp);
  const first = records.find((r) => r.positionLat != null && r.positionLong != null);
  const lat = s?.startPositionLat ?? first?.positionLat, lon = s?.startPositionLong ?? first?.positionLong;
  const start = s?.startTime ?? records[0]?.timestamp;
  if (lat == null || lon == null || !start) return null;
  const elapsed = s?.totalElapsedTime;
  const endMs = elapsed ? start.getTime() + elapsed * 1000 : (s?.timestamp ?? records.at(-1)?.timestamp ?? start).getTime();
  const deg = (v: number) => v * SEMICIRCLE;
  if (Math.abs(deg(lat)) > 90 || Math.abs(deg(lon)) > 180) return null;
  return { lat: deg(lat), lon: deg(lon), startMs: start.getTime(), endMs: Math.max(endMs, start.getTime()) };
}
