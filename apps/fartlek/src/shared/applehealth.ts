import { readEntryAll, readEntryText, zipEntries, type ReadAt, type ZipEntry } from "./zipread";

/**
 * Apple Health's export (Health app → profile → Export All Health Data) read on the device, so only the
 * workouts leave it (docs/decisions/fartlek-apple-health.md). `export.xml` holds every sample the phone
 * has; the workouts and their heart rate are picked out of it as it streams past, and each workout's GPS
 * route comes from its own GPX file in `workout-routes/`. The same shape is what the server takes in
 * `POST /api/activities/apple`, so a Shortcuts automation can post it later.
 */
export interface AppleWorkout {
  /** HealthKit's activity type without its prefix: `Running`, `Walking`, `Cycling`… */
  type: string;
  startMs: number;
  endMs: number;
  /** Minutes the local clock was ahead of UTC at the start, as the export writes it. */
  utcOffsetMin: number;
  /** Time moving, pauses left out. */
  durationS: number;
  distanceM: number | null;
  elevGainM: number | null;
  kcal: number | null;
  avgHr: number | null;
  maxHr: number | null;
  indoor: boolean;
  /** The app or watch that recorded it ("Apple Watch", "Connect"…). */
  source: string | null;
  name?: string | null;
  /** [seconds from start, bpm] */
  hr: [number, number][];
  /** [seconds from start, lat, lon, elevation m, speed m/s] */
  route: [number, number, number, number | null, number | null][];
  /** Laps and splits the watch marked, as time windows. */
  laps: AppleLap[];
}

export interface AppleLap { startS: number; durationS: number; kind: "lap" | "segment" }

export const APPLE_TYPE_PREFIX = "HKWorkoutActivityType";

/** "2026-12-01 07:30:00 +0100" → UTC ms and the offset in minutes. */
export function parseAppleDate(s: string): { ms: number; offsetMin: number } | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d) ?([+-])(\d\d):?(\d\d)$/.exec(s.trim());
  if (!m) return null;
  const offsetMin = (m[7] === "-" ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  const local = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  return { ms: local - offsetMin * 60000, offsetMin };
}

const LENGTH: Record<string, number> = { km: 1000, m: 1, mi: 1609.344, yd: 0.9144, ft: 0.3048, cm: 0.01 };
const TIME: Record<string, number> = { min: 60, s: 1, sec: 1, hr: 3600, h: 3600 };
const ENERGY: Record<string, number> = { kcal: 1, Cal: 1, cal: 0.001, kJ: 1 / 4.184 };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const unescape = (s: string) => (s.includes("&") ? s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTITIES[e]!) : s);

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]!] = unescape(m[2]!);
  return out;
}

/** "4500 cm" → 45 (metres). */
function lengthOf(v: string | undefined): number | null {
  const m = v ? /^([\d.]+)\s*(\w+)$/.exec(v.trim()) : null;
  const f = m ? LENGTH[m[2]!] : undefined;
  return m && f ? Number(m[1]) * f : null;
}

interface Stat { sum?: number; avg?: number; max?: number; unit: string; inActivity: boolean }
interface Draft {
  a: Record<string, string>;
  stats: Map<string, Stat>;
  meta: Map<string, string>;
  events: { type: string; date: string; duration: number }[];
  routePath: string | null;
}

/** What the export scan finds before routes are read: a workout and the GPX file its route is in. */
export interface ScannedWorkout { workout: AppleWorkout; routePath: string | null }

const HR_RECORD = "<Record type=\"HKQuantityTypeIdentifierHeartRate\"";
const RHR_RECORD = "<Record type=\"HKQuantityTypeIdentifierRestingHeartRate\"";
const SLEEP_RECORD = "<Record type=\"HKCategoryTypeIdentifierSleepAnalysis\"";

/** One day's recovery from the export: resting heart rate and the night's sleep that ended that morning. */
export interface AppleDay { date: string; restingHr: number | null; sleepS: number | null }

/** `attr="…"` out of a tag's text without parsing every attribute. */
function attr(s: string, name: string): string | null {
  const i = s.indexOf(` ${name}="`);
  if (i < 0) return null;
  const from = i + name.length + 3;
  return s.slice(from, s.indexOf("\"", from));
}

/** Local date of an export timestamp ("2026-12-15 07:30:00 +0100" → 2026-12-15). */
const localDay = (ms: number, offsetMin: number) => new Date(ms + offsetMin * 60000).toISOString().slice(0, 10);

/**
 * Reads `export.xml` as text pieces arrive. Heart-rate samples come before the workouts in the file, so they
 * are kept in typed arrays (a few bytes each) and matched to the workouts at the end.
 */
export class ExportScanner {
  private buf = "";
  private hrT = new Float64Array(1 << 16);
  private hrV = new Uint16Array(1 << 16);
  private hrN = 0;
  private rhr = new Map<string, number[]>();
  /** Asleep spans: [start ms, end ms, offset of the end in minutes]. */
  private sleep: [number, number, number][] = [];
  private drafts: Draft[] = [];
  private cur: Draft | null = null;
  private inActivity = false;
  private inRoute = false;

  constructor(private sinceMs = 0) {}

  push(text: string) {
    const buf = this.buf + text;
    let i = 0;
    for (;;) {
      const lt = buf.indexOf("<", i);
      if (lt < 0) { i = buf.length; break; }
      const gt = buf.indexOf(">", lt);
      if (gt < 0) { i = lt; break; }
      i = gt + 1;
      // Most of the file is samples nobody here needs: skip them without copying the tag.
      if (buf.startsWith(HR_RECORD, lt)) this.hrRecord(buf.slice(lt + HR_RECORD.length, gt));
      else if (buf.startsWith(RHR_RECORD, lt)) this.rhrRecord(buf.slice(lt + RHR_RECORD.length, gt));
      else if (buf.startsWith(SLEEP_RECORD, lt)) this.sleepRecord(buf.slice(lt + SLEEP_RECORD.length, gt));
      else if (this.cur || buf.startsWith("<Workout ", lt)) this.tag(buf.slice(lt, gt + 1));
    }
    this.buf = buf.slice(i);
  }

  private rhrRecord(s: string) {
    const d = parseAppleDate(attr(s, "startDate") ?? "");
    const v = Number(attr(s, "value"));
    if (!d || !(v > 20 && v < 200) || d.ms < this.sinceMs) return;
    const day = localDay(d.ms, d.offsetMin);
    const xs = this.rhr.get(day) ?? [];
    xs.push(v);
    this.rhr.set(day, xs);
  }

  /** Only time asleep counts (core, deep, REM, or plain "asleep" from older watches and other apps); in bed and awake don't. */
  private sleepRecord(s: string) {
    const v = attr(s, "value") ?? "";
    if (!v.includes("Asleep")) return;
    const a = parseAppleDate(attr(s, "startDate") ?? ""), b = parseAppleDate(attr(s, "endDate") ?? "");
    if (!a || !b || b.ms <= a.ms || b.ms - a.ms > 16 * 3600000 || b.ms < this.sinceMs) return;
    this.sleep.push([a.ms, b.ms, b.offsetMin]);
  }

  /**
   * Days with resting heart rate or sleep. Spans from several sources (the watch, the phone, another app)
   * overlap, so they are merged before summing; a merged span counts for the day it ended on, local time.
   */
  days(): AppleDay[] {
    const out = new Map<string, AppleDay>();
    const get = (date: string) => { let d = out.get(date); if (!d) { d = { date, restingHr: null, sleepS: null }; out.set(date, d); } return d; };
    for (const [date, xs] of this.rhr) get(date).restingHr = Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
    const spans = [...this.sleep].sort((a, b) => a[0] - b[0]);
    let cur: [number, number, number] | null = null;
    const flush = () => { if (cur) { const d = get(localDay(cur[1], cur[2])); d.sleepS = (d.sleepS ?? 0) + Math.round((cur[1] - cur[0]) / 1000); } };
    for (const sp of spans) {
      if (cur && sp[0] <= cur[1]) { if (sp[1] > cur[1]) { cur[1] = sp[1]; cur[2] = sp[2]; } }
      else { flush(); cur = [...sp]; }
    }
    flush();
    return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  private hrRecord(s: string) {
    const d = s.indexOf(" startDate=\""), v = s.indexOf(" value=\"");
    if (d < 0 || v < 0) return;
    const t = parseAppleDate(s.slice(d + 12, s.indexOf("\"", d + 12)));
    const bpm = Number(s.slice(v + 8, s.indexOf("\"", v + 8)));
    if (!t || !(bpm > 20 && bpm < 260) || t.ms < this.sinceMs) return;
    this.addHr(t.ms, bpm);
  }

  private tag(s: string) {
    if (s.startsWith("<Record")) return;
    if (s.startsWith("</")) {
      if (s === "</Workout>") this.finish();
      else if (s === "</WorkoutActivity>") this.inActivity = false;
      else if (s === "</WorkoutRoute>") this.inRoute = false;
      return;
    }
    const closed = s.endsWith("/>");
    if (s.startsWith("<Workout ")) {
      this.cur = { a: attrs(s), stats: new Map(), meta: new Map(), events: [], routePath: null };
      this.inActivity = false; this.inRoute = false;
      if (closed) this.finish();
      return;
    }
    const w = this.cur;
    if (!w) return;
    if (s.startsWith("<WorkoutActivity")) this.inActivity = !closed;
    else if (s.startsWith("<WorkoutRoute")) this.inRoute = !closed;
    else if (s.startsWith("<FileReference")) { if (this.inRoute) w.routePath = attrs(s).path ?? null; }
    else if (s.startsWith("<MetadataEntry")) {
      if (this.inRoute) return;
      const a = attrs(s);
      if (a.key && a.value != null && !w.meta.has(a.key)) w.meta.set(a.key, a.value);
    } else if (s.startsWith("<WorkoutStatistics")) {
      const a = attrs(s);
      const old = a.type ? w.stats.get(a.type) : undefined;
      if (!a.type || (old && !old.inActivity)) return; // the workout's own total wins over one activity's
      const n = (k: string) => (a[k] != null && a[k] !== "" ? Number(a[k]) : undefined);
      w.stats.set(a.type, { sum: n("sum"), avg: n("average"), max: n("maximum"), unit: a.unit ?? "", inActivity: this.inActivity });
    } else if (s.startsWith("<WorkoutEvent")) {
      const a = attrs(s);
      if (a.type && a.date) w.events.push({ type: a.type, date: a.date, duration: Number(a.duration ?? 0) * (TIME[a.durationUnit ?? "min"] ?? 60) });
    }
  }

  private addHr(ms: number, bpm: number) {
    if (this.hrN === this.hrT.length) {
      const t = new Float64Array(this.hrN * 2); t.set(this.hrT); this.hrT = t;
      const v = new Uint16Array(this.hrN * 2); v.set(this.hrV); this.hrV = v;
    }
    this.hrT[this.hrN] = ms; this.hrV[this.hrN] = bpm; this.hrN++;
  }

  private finish() {
    if (this.cur) this.drafts.push(this.cur);
    this.cur = null;
  }

  /** The workouts found, oldest first, with their heart rate; routes still to be read. */
  result(): ScannedWorkout[] {
    const n = this.hrN;
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    const ts = this.hrT;
    order.sort((a, b) => ts[a]! - ts[b]!);
    const sortedT = new Float64Array(n), sortedV = new Uint16Array(n);
    for (let i = 0; i < n; i++) { sortedT[i] = ts[order[i]!]!; sortedV[i] = this.hrV[order[i]!]!; }
    const out: ScannedWorkout[] = [];
    for (const d of this.drafts) {
      const w = toWorkout(d);
      if (!w || w.startMs < this.sinceMs) continue;
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedT[mid]! < w.startMs) lo = mid + 1; else hi = mid; }
      let last = -1;
      for (let i = lo; i < n && sortedT[i]! <= w.endMs; i++) {
        const s = Math.round((sortedT[i]! - w.startMs) / 1000);
        if (s === last) continue; // two sources at the same second: keep the first
        w.hr.push([s, sortedV[i]!]);
        last = s;
      }
      out.push({ workout: w, routePath: d.routePath });
    }
    return out.sort((a, b) => a.workout.startMs - b.workout.startMs);
  }
}

function toWorkout(d: Draft): AppleWorkout | null {
  const a = d.a;
  const start = a.startDate ? parseAppleDate(a.startDate) : null;
  const end = a.endDate ? parseAppleDate(a.endDate) : null;
  if (!start || !end || end.ms <= start.ms) return null;
  const durationS = a.duration ? Number(a.duration) * (TIME[a.durationUnit ?? "min"] ?? 60) : (end.ms - start.ms) / 1000;

  let distanceM: number | null = null;
  for (const [type, st] of d.stats) {
    if (type.startsWith("HKQuantityTypeIdentifierDistance") && st.sum != null && LENGTH[st.unit]) { distanceM = st.sum * LENGTH[st.unit]!; break; }
  }
  if (distanceM == null && a.totalDistance && LENGTH[a.totalDistanceUnit ?? "km"]) distanceM = Number(a.totalDistance) * LENGTH[a.totalDistanceUnit ?? "km"]!;

  const energy = d.stats.get("HKQuantityTypeIdentifierActiveEnergyBurned");
  let kcal: number | null = energy?.sum != null && ENERGY[energy.unit] ? energy.sum * ENERGY[energy.unit]! : null;
  if (kcal == null && a.totalEnergyBurned && ENERGY[a.totalEnergyBurnedUnit ?? "kcal"]) kcal = Number(a.totalEnergyBurned) * ENERGY[a.totalEnergyBurnedUnit ?? "kcal"]!;

  const hr = d.stats.get("HKQuantityTypeIdentifierHeartRate");
  const laps: AppleLap[] = [];
  for (const e of d.events) {
    const kind = e.type === "HKWorkoutEventTypeLap" ? "lap" : e.type === "HKWorkoutEventTypeSegment" ? "segment" : null;
    const t = kind ? parseAppleDate(e.date) : null;
    if (kind && t && e.duration > 0) laps.push({ startS: Math.round((t.ms - start.ms) / 1000), durationS: Math.round(e.duration), kind });
  }
  const finite = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? v : null);
  return {
    type: (a.workoutActivityType ?? "Other").replace(APPLE_TYPE_PREFIX, ""),
    startMs: start.ms, endMs: end.ms, utcOffsetMin: start.offsetMin,
    durationS: Math.round(durationS),
    distanceM: finite(distanceM) != null ? Math.round(distanceM! * 10) / 10 : null,
    elevGainM: finite(lengthOf(d.meta.get("HKElevationAscended"))),
    kcal: finite(kcal) != null ? Math.round(kcal!) : null,
    avgHr: finite(hr?.avg) != null ? Math.round(hr!.avg!) : null,
    maxHr: finite(hr?.max) != null ? Math.round(hr!.max!) : null,
    indoor: d.meta.get("HKIndoorWorkout") === "1",
    source: a.sourceName ?? null,
    hr: [], route: [], laps,
  };
}

/** A GPX track from `workout-routes/` as route points relative to `startMs`. */
export function parseGpx(text: string, startMs: number): AppleWorkout["route"] {
  const out: AppleWorkout["route"] = [];
  const num = (re: RegExp, s: string) => { const m = re.exec(s); return m ? Number(m[1]) : null; };
  for (const m of text.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const lat = num(/lat="([-\d.]+)"/, m[1]!), lon = num(/lon="([-\d.]+)"/, m[1]!);
    const time = /<time>([^<]+)<\/time>/.exec(m[2]!);
    const ms = time ? Date.parse(time[1]!) : NaN;
    if (lat == null || lon == null || !Number.isFinite(ms)) continue;
    const ele = num(/<ele>([-\d.]+)<\/ele>/, m[2]!);
    const speed = num(/<speed>([-\d.]+)<\/speed>/, m[2]!);
    out.push([
      Math.round((ms - startMs) / 1000), Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6,
      ele == null ? null : Math.round(ele * 10) / 10, speed == null || speed < 0 ? null : Math.round(speed * 100) / 100,
    ]);
  }
  return out;
}

export interface ReadProgress { stage: "scan" | "routes"; share: number }

/** The whole export: scan `export.xml`, then read each workout's route. */
export interface HealthExport { workouts: AppleWorkout[]; days: AppleDay[] }

export async function readHealthExport(read: ReadAt, size: number, opts: { sinceMs?: number; onProgress?: (p: ReadProgress) => void; native?: boolean } = {}): Promise<HealthExport> {
  const entries = await zipEntries(read, size);
  const xml = findExportXml(entries);
  if (!xml) throw new Error("no export.xml in the file: is it Apple Health's export?");
  const scanner = new ExportScanner(opts.sinceMs ?? 0);
  await readEntryText(read, xml, (text) => scanner.push(text), { native: opts.native, chunkSize: 1 << 20, onProgress: (share) => opts.onProgress?.({ stage: "scan", share }) });
  const found = scanner.result();
  const withRoute = found.filter((f) => f.routePath);
  let done = 0;
  for (const f of withRoute) {
    const entry = findEntry(entries, f.routePath!);
    if (entry) {
      try { f.workout.route = parseGpx(await readEntryAll(read, entry, { native: opts.native }), f.workout.startMs); } catch { /* a broken route: the workout comes in without one */ }
    }
    opts.onProgress?.({ stage: "routes", share: ++done / withRoute.length });
  }
  return { workouts: found.map((f) => f.workout), days: scanner.days() };
}

/** `export.xml`; the name may be translated on some phones, so else the largest XML file that isn't the clinical-records one. */
export function findExportXml(entries: ZipEntry[]): ZipEntry | null {
  const exact = entries.find((e) => /(^|\/)export\.xml$/i.test(e.name));
  if (exact) return exact;
  const xmls = entries.filter((e) => /\.xml$/i.test(e.name) && !/cda/i.test(e.name) && !e.name.includes("__MACOSX"));
  return xmls.sort((a, b) => b.size - a.size)[0] ?? null;
}

function findEntry(entries: ZipEntry[], path: string): ZipEntry | null {
  const p = path.replace(/^\/+/, "");
  return entries.find((e) => e.name === p || e.name.endsWith(`/${p}`)) ?? null;
}
