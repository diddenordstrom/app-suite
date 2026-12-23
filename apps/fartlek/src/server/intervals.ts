import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { createCipher } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import { ctxFor, stepRefs } from "./analysis";
import { PUSH_DAYS, brickNote, intervalsDoc, plainNotes, sportDoc, sportEventName, type SportDoc } from "../shared/intervalsdoc";
import { toWorkout } from "./repo";
import { effortOf, workoutDiscipline } from "../shared/sports";
import { readSteps, stepsName } from "../shared/steps";
import { addDays } from "../shared/dates";
import type { Discipline, TriSport } from "../shared/types";

/*
 * Push structured workouts to intervals.icu, which sends them on to the Garmin calendar and the watch
 * (docs/decisions/fartlek-watch-push.md). Personal API key only; OAuth waits.
 *
 * The push is a reconcile, not a per-route hook: after any change to the plan (whatever route made
 * it) the user's planned workouts with steps in the coming two weeks are compared with what was sent
 * last time. Changed ones are upserted by external_id, ones that are gone or dropped are deleted.
 * Past events are left alone there; they're history.
 *
 * Rides and swims go the same way while their sport is on (docs/decisions/fartlek-triathlon.md), as events of their own type; a
 * sport that is turned off has its upcoming ones deleted. A brick is two events, as intervals.icu has no workout of two sports.
 */

export const PUSH = {
  days: PUSH_DAYS,
  /** Changes in a burst (a block applied, a week copied) become one push. */
  debounceMs: 3000,
  /** A visit pushes again when the last push is this old, so the window moves along. */
  staleMs: 6 * 3600 * 1000,
};

type FetchFn = typeof fetch;

export class IntervalsError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export interface Athlete { id: string; name: string | null; lthr: number | null; thresholdPace: number | null;
  /** The ride's and the swim's settings there: FTP in W, LTHR, and CSS in seconds per 100 m. */
  bike: { ftp: number | null; lthr: number | null }; swim: { css: number | null } }

/** Basic auth with the literal user name `API_KEY`. */
const authHeader = (key: string) => `Basic ${Buffer.from(`API_KEY:${key}`).toString("base64")}`;

export function intervalsClient(baseUrl: string, key: string, fetchFn: FetchFn = fetch) {
  const call = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const r = await fetchFn(`${baseUrl}/api/v1${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: authHeader(key), Accept: "application/json", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (r.status === 401 || r.status === 403) throw new IntervalsError("intervals.icu rejected the API key", r.status);
    if (!r.ok) throw new IntervalsError(`intervals.icu request failed (HTTP ${r.status})`, r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  };
  return {
    /** Athlete 0 is "the owner of this key". */
    async athlete(): Promise<Athlete> {
      const a = await call("/athlete/0") as Record<string, unknown> | null;
      if (!a || a.id == null) throw new IntervalsError("intervals.icu returned no athlete");
      const sports = Array.isArray(a.sportSettings) ? a.sportSettings as Record<string, unknown>[] : [];
      const run = sports.find((s) => Array.isArray(s.types) && (s.types as string[]).includes("Run"));
      const n = (v: unknown) => (typeof v === "number" && v > 0 ? v : null);
      // The other two fall back to the settings marked as everything else's, as intervals.icu itself does.
      const of = (type: string) => sports.find((s) => Array.isArray(s.types) && (s.types as string[]).includes(type)) ?? sports.find((s) => s.other === true);
      const ride = of("Ride"), css = n(of("Swim")?.threshold_pace);
      return {
        id: String(a.id), name: typeof a.name === "string" ? a.name : null, lthr: n(run?.lthr), thresholdPace: n(run?.threshold_pace),
        // Always metres per second there, whatever unit it is shown in.
        bike: { ftp: n(ride?.ftp), lthr: n(ride?.lthr) }, swim: { css: css && Math.round(1000 / css) / 10 },
      };
    },
    async upsert(events: unknown[]): Promise<Record<string, unknown>[]> {
      return (await call("/athlete/0/events/bulk?upsert=true", { method: "POST", body: events })) ?? [];
    },
    async remove(externalIds: string[]): Promise<void> {
      await call("/athlete/0/events/bulk-delete", { method: "PUT", body: externalIds.map((external_id) => ({ external_id })) });
    },
  };
}

export const externalId = (workoutId: number) => `fartlek-${workoutId}`;

/** The run threshold on intervals.icu (m/s and bpm) as Fartlek stores one; null without a pace it could be. A heart rate alone is not offered: pace is what the plan needs. */
export function thresholdFrom(a: Athlete): { paceSecPerKm: number; hr: number | null } | null {
  const pace = a.thresholdPace ? Math.round(1000 / a.thresholdPace) : null;
  if (pace == null || pace < 120 || pace > 900) return null;
  const hr = a.lthr == null ? null : Math.round(a.lthr);
  return { paceSecPerKm: pace, hr: hr != null && hr >= 100 && hr <= 230 ? hr : null };
}

/** Message keys about the intervals.icu account that make targets go missing on the watch. */
export function athleteWarnings(a: Athlete): string[] {
  const w: string[] = [];
  // Without a threshold pace intervals.icu sends pace steps to Garmin as "no target".
  if (!a.thresholdPace) w.push("intervals.noThresholdPace");
  if (!a.lthr) w.push("intervals.noLthr");
  return w;
}

/** The same for rides and swims: only what something sent actually needed (the bike's and the pool's own settings, never the run's). */
const SPORT_WARNING: Record<TriSport, Partial<Record<SportDoc["missing"][number], string>>> = {
  bike: { ftp: "tri.sessions.icu.noFtp", lthr: "tri.sessions.icu.noLthrBike" },
  swim: { css: "tri.sessions.icu.noCss" },
};
const EVENT_TYPE: Record<TriSport, string> = { bike: "Ride", swim: "Swim" };

export interface PushResult { sent: number; deleted: number; unchanged: number; unparsed: number }

export function createIntervalsPusher(db: Db, config: Config, fetchFn: FetchFn = fetch) {
  const cipher = createCipher(config.masterKey);
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const running = new Map<number, Promise<PushResult | null>>();

  const account = (userId: number) => db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).get();

  /** The pool swum in last; the watch locks to the one the workout names, so it is only named when it is known. */
  const poolOf = (userId: number) => db.select({ m: t.activities.poolM }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), isNotNull(t.activities.poolM))).orderBy(desc(t.activities.date), desc(t.activities.startTimeLocal)).limit(1).get()?.m ?? null;

  async function pushNow(userId: number): Promise<PushResult | null> {
    const acc = account(userId);
    if (!acc) return null;
    const client = intervalsClient(config.intervalsBaseUrl, cipher.decrypt(acc.keyEnc), fetchFn);
    try {
      const athlete = await client.athlete();
      const ctx = ctxFor(db, userId);
      const today = ctx.today, end = addDays(today, PUSH.days - 1);
      const lang = acc.lang === "en" ? "en" : "sv";

      const rows = db.select().from(t.workouts)
        .where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, today), lte(t.workouts.date, end), eq(t.workouts.status, "planned"))).all();
      const wanted = new Map<number, { date: string; hash: string; event: Record<string, unknown>; steps: number; sport: Discipline }>();
      let missingHr = false;
      const sportMissing: Record<TriSport, Set<SportDoc["missing"][number]>> = { bike: new Set(), swim: new Set() };
      const byId = new Map(rows.map((w) => [w.id, w]));
      const on = (d: Discipline | null): d is Discipline => d === "run" || (d != null && ctx.settings.sports.includes(d));
      /** What comes right before this session in a brick; null when that one is gone, moved or of a sport that is off. */
      const brickFirst = (w: (typeof rows)[number]): Discipline | null => {
        const first = w.brickOf != null ? byId.get(w.brickOf) : undefined, d = first && first.date === w.date ? workoutDiscipline(toWorkout(first)) : null;
        return on(d) && d !== workoutDiscipline(toWorkout(w)) ? d : null;
      };
      for (const w of rows) {
        const steps = readSteps(w.steps), planned = toWorkout(w), sport = workoutDiscipline(planned);
        if (!steps || !on(sport) || w.type === "race") continue;
        const refs = stepRefs(ctx, w.date, sport), first = brickFirst(w);
        let text: string, name: string, count: number, notes = w.notes;
        if (sport === "run") {
          const doc = intervalsDoc(steps, refs, athlete.lthr);
          if (doc.missing.includes("hr")) missingHr = true;
          text = doc.text; count = doc.steps;
          name = stepsName(steps, w, lang, ctx.settings.units) ?? "Fartlek";
        } else {
          const doc = sportDoc(steps, refs, sport, { ftp: athlete.bike.ftp, lthr: athlete.bike.lthr, css: athlete.swim.css }, lang, sport === "swim" ? poolOf(userId) : null);
          for (const m of doc.missing) sportMissing[sport].add(m);
          text = doc.text; count = doc.steps;
          // The effort is in the name, so a changed one is sent again.
          name = sportEventName(steps, sport, effortOf(planned), lang);
          notes = notes && plainNotes(notes);
        }
        const event = {
          category: "WORKOUT", type: sport === "run" ? "Run" : EVENT_TYPE[sport], start_date_local: `${w.date}T00:00:00`, external_id: externalId(w.id),
          name, description: [text, first && brickNote(first, lang), notes].filter(Boolean).join("\n\n"),
        };
        wanted.set(w.id, { date: w.date, hash: createHash("sha1").update(JSON.stringify(event)).digest("hex"), event, steps: count, sport });
      }
      const sportWarnings = (["bike", "swim"] as const).flatMap((d) => [...sportMissing[d]].flatMap((m) => SPORT_WARNING[d][m] ?? []));
      // A threshold set there since last time: an update in place has been seen not to reach Garmin again, so those are made anew.
      const had = new Set(acc.warnings.split(","));
      const cleared = (d: Discipline) => d !== "run" && Object.values(SPORT_WARNING[d]).some((k) => had.has(k) && !sportWarnings.includes(k));

      const sent = db.select().from(t.intervalsEvents).where(eq(t.intervalsEvents.userId, userId)).all();
      const sentBy = new Map(sent.map((s) => [s.workoutId, s]));
      const changed = [...wanted.entries()].filter(([id, w]) => sentBy.get(id)?.hash !== w.hash || cleared(w.sport));
      const renew = changed.filter(([id, w]) => sentBy.has(id) && cleared(w.sport)).map(([id]) => externalId(id));
      // Gone from the window: deleted, dropped, moved out, steps removed. Past ones only leave our list.
      const gone = sent.filter((s) => !wanted.has(s.workoutId));
      const goneUpcoming = gone.filter((s) => s.date >= today);

      let unparsed = 0;
      if (renew.length) await client.remove(renew);
      if (changed.length) {
        const res = await client.upsert(changed.map(([, w]) => w.event));
        for (const ev of res) {
          const id = Number(String(ev.external_id ?? "").replace(/^fartlek-/, ""));
          const doc = ev.workout_doc as { steps?: { reps?: number; steps?: unknown[] }[] } | undefined;
          const want = wanted.get(id);
          if (!want || !doc || !Array.isArray(doc.steps)) continue;
          const parsed = doc.steps.reduce((n, s) => n + (Array.isArray(s.steps) ? s.steps.length * (s.reps ?? 1) : 1), 0);
          if (parsed < want.steps) unparsed++;
        }
      }
      if (goneUpcoming.length) await client.remove(goneUpcoming.map((s) => externalId(s.workoutId)));

      db.transaction((tx) => {
        if (gone.length) tx.delete(t.intervalsEvents).where(and(eq(t.intervalsEvents.userId, userId), inArray(t.intervalsEvents.workoutId, gone.map((s) => s.workoutId)))).run();
        for (const [workoutId, w] of changed) {
          tx.insert(t.intervalsEvents).values({ userId, workoutId, date: w.date, hash: w.hash })
            .onConflictDoUpdate({ target: [t.intervalsEvents.userId, t.intervalsEvents.workoutId], set: { date: w.date, hash: w.hash } }).run();
        }
        // Running's stand as they always have; with other sports on, only when a run was sent.
        const warnings = ctx.settings.sports.length && ![...wanted.values()].some((w) => w.sport === "run") ? [] : athleteWarnings(athlete).filter((k) => k !== "intervals.noLthr" || missingHr);
        warnings.push(...sportWarnings);
        if (unparsed) warnings.push("intervals.unparsed");
        tx.update(t.intervalsAccounts).set({ lastPushAt: Date.now(), lastError: null, warnings: warnings.join(","), athleteName: athlete.name })
          .where(eq(t.intervalsAccounts.userId, userId)).run();
      });
      return { sent: changed.length, deleted: goneUpcoming.length, unchanged: wanted.size - changed.length, unparsed };
    } catch (e) {
      db.update(t.intervalsAccounts).set({ lastError: (e as Error).message }).where(eq(t.intervalsAccounts.userId, userId)).run();
      throw e;
    }
  }

  /** One push at a time per user; a push asked for while one runs starts after it. */
  function push(userId: number): Promise<PushResult | null> {
    const prev = running.get(userId) ?? Promise.resolve(null);
    const next = prev.catch(() => null).then(() => pushNow(userId));
    running.set(userId, next);
    void next.finally(() => { if (running.get(userId) === next) running.delete(userId); }).catch(() => {});
    return next;
  }

  /**
   * "Send to the watch" on one workout: forget what was sent for it so this push sends it again,
   * whether or not it changed. Returns whether it is on intervals.icu afterwards.
   */
  async function pushWorkout(userId: number, workoutId: number): Promise<boolean> {
    db.delete(t.intervalsEvents).where(and(eq(t.intervalsEvents.userId, userId), eq(t.intervalsEvents.workoutId, workoutId))).run();
    await push(userId);
    return !!db.select().from(t.intervalsEvents).where(and(eq(t.intervalsEvents.userId, userId), eq(t.intervalsEvents.workoutId, workoutId))).get();
  }

  /** After a change: push once the burst is over. Errors are kept on the account, not thrown. */
  function schedule(userId: number) {
    if (!account(userId)) return;
    clearTimeout(timers.get(userId));
    timers.set(userId, setTimeout(() => { timers.delete(userId); push(userId).catch(() => {}); }, PUSH.debounceMs));
  }

  /** On a visit: push when the last one is old, so the two-week window keeps moving. */
  function refreshIfStale(userId: number) {
    const acc = account(userId);
    if (acc && !timers.has(userId) && !running.has(userId) && (!acc.lastPushAt || Date.now() - acc.lastPushAt > PUSH.staleMs)) schedule(userId);
  }

  /** Delete what was sent for upcoming days (best effort) and forget the account. */
  async function disconnect(userId: number) {
    const acc = account(userId);
    if (!acc) return;
    clearTimeout(timers.get(userId));
    const today = ctxFor(db, userId).today;
    const upcoming = db.select().from(t.intervalsEvents).where(and(eq(t.intervalsEvents.userId, userId), gte(t.intervalsEvents.date, today))).all();
    if (upcoming.length) {
      await intervalsClient(config.intervalsBaseUrl, cipher.decrypt(acc.keyEnc), fetchFn).remove(upcoming.map((s) => externalId(s.workoutId))).catch(() => {});
    }
    db.transaction((tx) => {
      tx.delete(t.intervalsEvents).where(eq(t.intervalsEvents.userId, userId)).run();
      tx.delete(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).run();
    });
  }

  /** For tests: run any scheduled push now. */
  async function flush(userId: number) {
    if (timers.has(userId)) { clearTimeout(timers.get(userId)); timers.delete(userId); await push(userId).catch(() => {}); }
    await running.get(userId)?.catch(() => {});
  }

  return { push, pushWorkout, schedule, refreshIfStale, disconnect, flush, client: (key: string) => intervalsClient(config.intervalsBaseUrl, key, fetchFn), cipher };
}

export type IntervalsPusher = ReturnType<typeof createIntervalsPusher>;
