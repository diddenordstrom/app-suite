import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createCipher } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import { getSettings } from "./repo";
import { router } from "./routes/util";
import { importAppleWorkouts, MAX_APPLE_BATCH, type AppleImportResult } from "./appleimport";
import { ensureWeather } from "./weather";
import { localTimeIn } from "../shared/dates";
import { APPLE_TYPE_PREFIX } from "../shared/applehealth";

const KNOWN_TYPES = new Set(["Running", "Walking", "Hiking", "Cycling", "Swimming", "TraditionalStrengthTraining", "FunctionalStrengthTraining", "CoreTraining", "Yoga", "Rowing", "Elliptical", "CrossCountrySkiing"]);

/**
 * Apple Health workouts from a Shortcuts automation on the phone (docs/decisions/fartlek-apple-health.md).
 * Shortcuts can't sign in, so a secret link is the key, as for the calendar feed. A shortcut builds JSON
 * from text fields far more easily than from nested lists, so one workout comes as plain fields that are
 * read leniently: dates in ISO 8601, RFC 2822 or Apple's export format; numbers with a decimal comma and a
 * unit; heart rate as one value per line. The export's own shape (`{ workouts: [...] }`) is taken too.
 */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A date and the minutes its clock was ahead of UTC; the offset is null when the text carries none. */
export function parseAnyDate(v: unknown): { ms: number; offsetMin: number | null } | null {
  if (typeof v === "number" && Number.isFinite(v)) return { ms: v > 1e11 ? v : v * 1000, offsetMin: null };
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  if (/^\d{9,13}(\.\d+)?$/.test(s)) return parseAnyDate(Number(s));
  // Apple's export format: 2026-12-15 07:30:00 +0100
  const apple = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)\s*([+-]\d\d):?(\d\d)$/.exec(s);
  const iso = apple ? `${apple[1]}T${apple[2]!.length === 5 ? `${apple[2]}:00` : apple[2]}${apple[3]}:${apple[4]}` : s;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const off = /([+-])(\d\d):?(\d\d)$/.exec(iso) ?? /\s([+-])(\d\d)(\d\d)\b/.exec(iso);
  const offsetMin = off ? (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) : /Z$/i.test(iso) ? 0 : null;
  return { ms, offsetMin };
}

/** "6,02 km" → { value: 6.02, unit: "km" }; "1 234,5" and "1,234.5" both read as 1234.5. */
export function parseQuantity(v: unknown): { value: number; unit: string } | null {
  if (typeof v === "number" && Number.isFinite(v)) return { value: v, unit: "" };
  if (typeof v !== "string") return null;
  const m = /(-?[\d\s\u00a0.,]*\d)\s*([^\d\s]*)/.exec(v.trim());
  if (!m) return null;
  let n = m[1]!.replace(/[\s\u00a0]/g, "");
  if (n.includes(",") && n.includes(".")) n = n.lastIndexOf(",") > n.lastIndexOf(".") ? n.replace(/\./g, "").replace(",", ".") : n.replace(/,/g, "");
  else if (n.includes(",")) n = /,\d{3}$/.test(n) && !/^0,/.test(n) && n.split(",").length > 2 ? n.replace(/,/g, "") : n.replace(",", ".");
  const value = Number(n);
  return Number.isFinite(value) ? { value, unit: m[2]!.toLowerCase().replace(/\.$/, "") } : null;
}

const LENGTH_UNITS: Record<string, number> = { km: 1000, m: 1, mi: 1609.344, mile: 1609.344, miles: 1609.344, yd: 0.9144, ft: 0.3048 };

/** Metres from "6,02 km", "6020 m" or a bare number (km when small enough to be km). */
export function parseDistance(v: unknown): number | null {
  const q = parseQuantity(v);
  if (!q || q.value < 0) return null;
  const f = LENGTH_UNITS[q.unit];
  if (f) return q.value * f;
  return q.value < 300 ? q.value * 1000 : q.value;
}

/** Seconds from "30 min", "1800 s", "0:30:00", "1 h 5 min" or a bare number; `spanS` settles a bare number's unit. */
export function parseDuration(v: unknown, spanS: number): number | null {
  if (typeof v === "string" && /^\d+:\d\d(:\d\d)?$/.test(v.trim())) {
    const p = v.trim().split(":").map(Number);
    return p.length === 3 ? p[0]! * 3600 + p[1]! * 60 + p[2]! : p[0]! * 60 + p[1]!;
  }
  if (typeof v === "string" && /\d\s*(h|tim)/i.test(v)) {
    const h = /(\d+(?:[.,]\d+)?)\s*(?:h|tim)/i.exec(v), m = /(\d+(?:[.,]\d+)?)\s*min/i.exec(v), s = /(\d+(?:[.,]\d+)?)\s*(?:s|sek)\b/i.exec(v);
    const n = (x: RegExpExecArray | null) => (x ? Number(x[1]!.replace(",", ".")) : 0);
    return n(h) * 3600 + n(m) * 60 + n(s);
  }
  const q = parseQuantity(v);
  if (!q || q.value <= 0) return null;
  if (q.unit.startsWith("min")) return q.value * 60;
  if (q.unit === "s" || q.unit.startsWith("sek") || q.unit.startsWith("sec")) return q.value;
  if (q.unit === "h" || q.unit.startsWith("tim") || q.unit.startsWith("hour")) return q.value * 3600;
  return q.value * 60 <= spanS * 1.05 ? q.value * 60 : q.value;
}

/** The workout type as Shortcuts writes it, in Swedish or English, as HealthKit's name. */
export function appleTypeOf(v: unknown): { type: string; indoor: boolean } {
  const s = typeof v === "string" ? v.toLowerCase() : "";
  const indoor = /inomhus|indoor|löpband|treadmill|bassäng|pool/.test(s);
  const rules: [RegExp, string][] = [
    [/löp|run|jogg/, "Running"], [/promenad|gång|walk/, "Walking"], [/vandr|hik/, "Hiking"], [/cykl|cykel|cycl|bik/, "Cycling"],
    [/sim|swim/, "Swimming"], [/styrk|strength|gym|weight|core/, "TraditionalStrengthTraining"], [/yoga/, "Yoga"],
    [/rodd|row/, "Rowing"], [/crosstrainer|elliptic/, "Elliptical"], [/längd|ski/, "CrossCountrySkiing"],
  ];
  const hk = String(v ?? "").replace(APPLE_TYPE_PREFIX, "");
  if (KNOWN_TYPES.has(hk)) return { type: hk, indoor };
  const hit = rules.find(([re]) => re.test(s));
  return { type: hit ? hit[1] : "Other", indoor };
}

/** Text a shortcut turned a list into: one item a line, or comma- or semicolon-separated on one line. */
function lines(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
  if (typeof v !== "string") return [];
  const s = v.trim();
  if (!s) return [];
  return s.includes("\n") ? s.split(/\r?\n/) : s.split(/[,;]\s*/);
}

/**
 * One workout from a shortcut's fields as the import's input. Heart rate comes as `hr` (one value a line,
 * spread evenly over the workout) and, when the shortcut sends them, `hr_times` (one time a line).
 */
export function fromShortcut(b: Record<string, unknown>, timeZone: string): Record<string, unknown> {
  const start = parseAnyDate(b.start ?? b.startDate ?? b.Start), end = parseAnyDate(b.end ?? b.endDate ?? b.End);
  if (!start || !end || end.ms <= start.ms) throw new Error("start and end must be dates (ISO 8601 works best)");
  const spanS = Math.round((end.ms - start.ms) / 1000);
  // Without an offset in the text, the runner's own time zone at the start.
  const offsetMin = start.offsetMin ?? Math.round((Date.parse(`${localTimeIn(timeZone, start.ms).replace(" ", "T")}Z`) - start.ms) / 60000);
  const { type, indoor } = appleTypeOf(b.type ?? b.Type);
  const values = lines(b.hr ?? b.heartRate).map((x) => parseQuantity(x)?.value ?? NaN);
  const times = lines(b.hr_times ?? b.hrTimes).map((x) => parseAnyDate(x.trim())?.ms ?? NaN);
  const hr: [number, number][] = [];
  if (times.length === values.length && times.every(Number.isFinite)) {
    values.forEach((v, i) => hr.push([Math.round((times[i]! - start.ms) / 1000), v]));
  } else {
    const n = values.length;
    values.forEach((v, i) => hr.push([n > 1 ? Math.round((i * spanS) / (n - 1)) : 0, v]));
  }
  const good = hr.filter(([s, v]) => s >= 0 && s <= spanS && v > 20 && v < 260);
  const bpm = good.map(([, v]) => v);
  const distanceM = parseDistance(b.distance ?? b.Distance);
  const kcal = parseQuantity(b.kcal ?? b.energy ?? b.calories);
  const durationS = parseDuration(b.duration ?? b.Duration, spanS);
  return {
    type, indoor: indoor || b.indoor === true || b.indoor === "true" || b.indoor === "Ja" || b.indoor === "Yes",
    startMs: start.ms, endMs: end.ms, utcOffsetMin: offsetMin,
    durationS: durationS && durationS <= spanS + 60 ? Math.round(durationS) : spanS,
    distanceM: distanceM != null && distanceM > 0 ? Math.round(distanceM) : null,
    elevGainM: null, kcal: kcal ? Math.round(kcal.unit === "kj" ? kcal.value / 4.184 : kcal.value) : null,
    avgHr: bpm.length ? Math.round(bpm.reduce((a, x) => a + x, 0) / bpm.length) : null,
    maxHr: bpm.length ? Math.round(Math.max(...bpm)) : null,
    source: "Shortcuts", name: typeof b.name === "string" && b.name.trim() ? b.name.trim() : null,
    hr: good, route: [], laps: [],
  };
}

const NAMES: Record<string, string> = {
  Running: "Löpning", Walking: "Promenad", Hiking: "Vandring", Cycling: "Cykling", Swimming: "Simning", TraditionalStrengthTraining: "Styrka",
  Yoga: "Yoga", Rowing: "Rodd", Elliptical: "Crosstrainer", CrossCountrySkiing: "Längdskidor", Other: "Pass",
};

/** The public endpoint: no session, the token in the path is the key. */
export function applePushRoutes(db: Db, config: Config) {
  const r = new Hono();
  r.post("/apple/:token/workouts", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const row = db.select().from(t.applePush).where(eq(t.applePush.tokenHash, hashToken(c.req.param("token")))).get();
    if (!row) return c.json({ error: "Unknown link: make a new one in Fartlek's settings" }, 404);
    if (Number(c.req.header("content-length") ?? 0) > 10 * 1024 * 1024) return c.json({ error: "Too much at once" }, 413);
    const raw = await c.req.text();
    let results: AppleImportResult[];
    let parsed: unknown = null;
    try { parsed = JSON.parse(raw); } catch { /* answered below */ }
    if (!parsed || typeof parsed !== "object") {
      results = [{ ok: false, error: "The body must be JSON (in Shortcuts: Request Body → JSON)" }];
    } else {
      const b = parsed as Record<string, unknown>;
      const tz = getSettings(db, row.userId).timezone;
      let items: unknown[];
      try {
        items = Array.isArray(b.workouts)
          ? b.workouts.slice(0, MAX_APPLE_BATCH)
          : [(() => { const w = fromShortcut(b, tz); return { ...w, name: w.name ?? NAMES[w.type as string] ?? "Pass" }; })()];
        results = importAppleWorkouts(db, row.userId, items, "shortcut");
      } catch (e) {
        results = [{ ok: false, error: (e as Error).message }];
      }
    }
    db.update(t.applePush).set({ lastPushAt: Date.now(), lastBody: raw.slice(0, 20000), lastResult: JSON.stringify(results) })
      .where(eq(t.applePush.userId, row.userId)).run();
    if (results.some((x) => x.ok && x.status !== "exists")) void ensureWeather(db, config, row.userId).catch(() => {});
    const ok = results.every((x) => x.ok);
    return c.json({ ok, results }, ok ? 200 : 400);
  });
  return r;
}

/** Settings: show, create or replace, and turn off the link. */
export function appleRoutes(db: Db, config: Config) {
  const r = router();
  const cipher = createCipher(config.masterKey);
  const url = (token: string) => `${config.publicUrl.replace(/\/$/, "")}/api/apple/${token}/workouts`;
  const status = (userId: number) => {
    const p = db.select().from(t.applePush).where(eq(t.applePush.userId, userId)).get();
    if (!p) return { enabled: false as const };
    let lastResult: unknown = null;
    try { lastResult = p.lastResult ? JSON.parse(p.lastResult) : null; } catch { /* kept as null */ }
    return { enabled: true as const, url: url(cipher.decrypt(p.tokenEnc)), createdAt: p.createdAt, lastPushAt: p.lastPushAt, lastBody: p.lastBody, lastResult };
  };

  r.get("/apple", (c) => c.json(status(c.get("user").id)));

  /** Turn on, or replace the link (the old one stops working at once). */
  r.post("/apple", (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const userId = c.get("user").id;
    const token = randomBytes(24).toString("base64url");
    const vals = { tokenHash: hashToken(token), tokenEnc: cipher.encrypt(token), createdAt: Date.now(), lastPushAt: null, lastBody: null, lastResult: null };
    db.insert(t.applePush).values({ userId, ...vals }).onConflictDoUpdate({ target: t.applePush.userId, set: vals }).run();
    return c.json(status(userId));
  });

  r.delete("/apple", (c) => {
    db.delete(t.applePush).where(eq(t.applePush.userId, c.get("user").id)).run();
    return c.json({ enabled: false });
  });

  return r;
}
