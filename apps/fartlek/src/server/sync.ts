import { and, desc, eq, gte, lt } from "drizzle-orm";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import { createCipher } from "@homelab/server-kit";
import { getFit, getSettings, manualTwin, renameActivity, sameStart, saveDetail } from "./repo";
import { addDays, localDate, todayIn, type ISODate } from "../shared/dates";
import { isRunType, type Wellness } from "../shared/types";
import { createGarminProvider, type TokenRelay } from "./providers/garmin";
import { createIntervalsProvider } from "./providers/intervalsicu";
import { createStravaProvider } from "./providers/strava";
import { parseFit } from "./providers/fit";
import type { Provider, ProviderActivity, ProviderDetail } from "./providers/types";
import { ensureEfforts } from "./efforts";
import { ensureBands } from "./bands";
import { ensureWeather } from "./weather";

/**
 * Bump when the parsed detail changes shape. Activities stored with an older version are fetched
 * again a batch per sync, newest first; until that succeeds their old laps and stream stay in use.
 * 1: lap offsets, triggers, max HR, cadence and elevation; cadence in the stream; FIT file kept.
 */
export const DETAIL_VERSION = 1;

/** Re-parse the kept FIT file when there is one, so a parser change needs no Garmin call. */
export async function loadDetail(db: Db, userId: number, provider: Provider, id: string): Promise<ProviderDetail> {
  const kept = getFit(db, userId, id);
  if (kept) {
    try { return parseFit(kept); } catch { /* a broken copy: fetch it again */ }
  }
  return provider.detail(id);
}

export interface SyncResult { added: number; updated: number; details: number; detailFailed: number; moreDetails: number; wellnessDays: number; vo2maxDays?: number; shoes?: number | null }

/** VO2max history fetched on the first sync; later syncs fetch the last two weeks. One request per 30 days. */
export const VO2MAX_HISTORY_DAYS = 365;

/** Garmin's running VO2max per day. Optional: a failure is logged and the sync goes on. */
export async function syncVo2max(db: Db, userId: number, provider: Provider, today: ISODate): Promise<number> {
  if (!provider.vo2max) return 0;
  const have = db.select({ date: t.vo2max.date }).from(t.vo2max).where(eq(t.vo2max.userId, userId)).limit(1).get();
  let n = 0;
  try {
    for (let to = today, left = have ? 14 : VO2MAX_HISTORY_DAYS; left > 0; left -= 30) {
      const from = addDays(to, -(Math.min(30, left) - 1));
      for (const r of await provider.vo2max(from, to)) {
        db.insert(t.vo2max).values({ userId, date: r.date, value: r.value }).onConflictDoUpdate({ target: [t.vo2max.userId, t.vo2max.date], set: { value: r.value } }).run();
        n++;
      }
      to = addDays(from, -1);
    }
  } catch (e) {
    console.warn(`VO2max failed: ${(e as Error).message}`);
  }
  return n;
}

const SHOE_SOURCE: Record<string, "garmin" | "intervals" | "strava" | "demo"> = { garmin: "garmin", "intervals.icu": "intervals", strava: "strava", demo: "demo" };

/**
 * The runner's shoes from the source's gear, replacing the ones stored before (a pair deleted at the source goes here
 * too). Optional: a failure, such as Garmin refusing the gear service, is logged and the shoes already stored stay.
 * Returns the number of pairs, or null when the source has no gear or it failed.
 */
export async function syncShoes(db: Db, userId: number, provider: Provider, now = Date.now()): Promise<number | null> {
  const source = SHOE_SOURCE[provider.name];
  if (!provider.shoes || !source) return null;
  let pairs;
  try {
    pairs = await provider.shoes();
  } catch (e) {
    console.warn(`shoes failed: ${(e as Error).message}`);
    return null;
  }
  db.transaction((tx) => {
    tx.delete(t.shoes).where(eq(t.shoes.userId, userId)).run();
    for (const p of pairs) tx.insert(t.shoes).values({ userId, source, ...p, fetchedAt: now }).onConflictDoNothing().run();
  });
  return pairs.length;
}

function rowFrom(userId: number, a: ProviderActivity) {
  const isRun = isRunType(a.typeKey);
  const z = a.zoneSecs;
  return {
    userId, id: a.id, name: a.name.slice(0, 200), typeKey: a.typeKey, startTimeLocal: a.startTimeLocal, date: localDate(a.startTimeLocal),
    distanceM: a.distanceM, durationS: a.durationS, avgHr: a.avgHr, maxHr: a.maxHr, elevationGain: a.elevationGain,
    zone1: z?.[0] ?? null, zone2: z?.[1] ?? null, zone3: z?.[2] ?? null, zone4: z?.[3] ?? null, zone5: z?.[4] ?? null,
    isRun,
    eventType: a.eventType ?? null,
  };
}

// eventType came later: the first sync after it finds every row changed and so pages back through all of them once.
const SAME_KEYS = ["eventType", "name", "typeKey", "startTimeLocal", "distanceM", "durationS", "avgHr", "maxHr", "elevationGain", "zone1", "zone2", "zone3", "zone4", "zone5"] as const;

/**
 * Activities: newest first, upsert, stop at the first page where nothing is new or changed (old D35).
 * Details (laps + stream) for runs, a capped number per sync, so the first sync stays reasonably quick.
 * Wellness: last 35 days; today and yesterday always refetched, older days only once.
 */
export async function syncProvider(
  db: Db, userId: number, provider: Provider,
  opts: { today: ISODate; maxPages?: number; maxDetails?: number; wellnessDays?: number },
): Promise<SyncResult> {
  const res: SyncResult = { added: 0, updated: 0, details: 0, detailFailed: 0, moreDetails: 0, wellnessDays: 0 };
  const maxPages = opts.maxPages ?? 40;

  for (let page = 0; page < maxPages; page++) {
    const list = await provider.activities(page);
    let changed = 0;
    for (const a of list) {
      if (!a.startTimeLocal) continue;
      const row = rowFrom(userId, a);
      const existing = db.select().from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).get();
      if (!existing) {
        const twin = sameStart(db, userId, row.startTimeLocal);
        const synced = (id: string) => id.startsWith("garmin:");
        const manual = manualTwin(db, userId, row.date, row.typeKey, row.isRun);
        if (manual) {
          // Logged by hand first: the watch's copy wins (docs/decisions/fartlek-light-mode.md).
          renameActivity(db, userId, manual.id, a.id);
          db.update(t.activities).set({ ...row, detailStatus: row.isRun ? "none" : "na", detailError: null })
            .where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
          res.updated++;
          changed++;
        } else if (twin && synced(a.id) && !synced(twin.id)) {
          // The same run came in another way first (a FIT upload, intervals.icu): it becomes this
          // activity, keeping its detail and notes.
          renameActivity(db, userId, twin.id, a.id);
          db.update(t.activities).set(row).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
          res.updated++;
          changed++;
        } else if (twin && !synced(a.id)) {
          continue; // already here under another id
        } else {
          db.insert(t.activities).values({ ...row, detailStatus: row.isRun ? "none" : "na" }).run();
          res.added++;
          changed++;
        }
      } else if (provider.addOnly) {
        continue;
      } else if (SAME_KEYS.some((k) => existing[k] !== row[k])) {
        db.update(t.activities).set(row).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
        res.updated++;
        changed++;
      }
    }
    if (!changed || list.length < provider.pageSize) break;
  }

  // Missing details first, then ones stored by an older parser.
  const missing = db.select({ id: t.activities.id }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.detailStatus, "none")))
    .orderBy(desc(t.activities.startTimeLocal)).all();
  const outdated = db.select({ id: t.activities.id }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.detailStatus, "done"), lt(t.activities.detailVersion, DETAIL_VERSION)))
    .orderBy(desc(t.activities.startTimeLocal)).all();
  const pending = [...missing.map((r) => ({ id: r.id, refresh: false })), ...outdated.map((r) => ({ id: r.id, refresh: true }))];
  const batch = pending.slice(0, opts.maxDetails ?? 25);
  res.moreDetails = pending.length - batch.length;
  for (const { id, refresh } of batch) {
    try {
      saveDetail(db, userId, id, await loadDetail(db, userId, provider, id), DETAIL_VERSION);
      res.details++;
    } catch (e) {
      const detailError = String((e as Error).message).slice(0, 300);
      // A failed refresh keeps the detail the activity already has; it is tried again on the next sync.
      db.update(t.activities).set(refresh ? { detailError } : { detailStatus: "failed", detailError })
        .where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
      res.detailFailed++;
    }
  }

  // A source without recovery data (Strava) leaves the stored wellness as it is.
  if (provider.wellness) res.wellnessDays = await syncWellness(db, userId, provider.wellness.bind(provider), opts.today, opts.wellnessDays ?? 35);
  res.vo2maxDays = await syncVo2max(db, userId, provider, opts.today);
  res.shoes = await syncShoes(db, userId, provider);
  return res;
}

/** Wellness: last `days` days; today and yesterday always refetched, older days only once. Returns the days written. */
async function syncWellness(db: Db, userId: number, fetchDays: (dates: ISODate[]) => Promise<Wellness[]>, today: ISODate, days: number): Promise<number> {
  let n = 0;
  const from = addDays(today, -(days - 1));
  // A day is "had" once stored; the last week is refetched while it has no sleep score (rows from before sleep was synced).
  const sleepFrom = addDays(today, -6);
  const have = new Set(db.select({ date: t.wellness.date, sleepScore: t.wellness.sleepScore }).from(t.wellness).where(and(eq(t.wellness.userId, userId), gte(t.wellness.date, from))).all()
    .filter((r) => r.sleepScore != null || r.date < sleepFrom).map((r) => r.date));
  const want: ISODate[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (i < 2 || !have.has(d)) want.push(d);
  }
  const rows = await fetchDays(want);
  const now = Date.now();
  for (const date of want) {
    const w = rows.find((x) => x.date === date);
    const vals = { hrvWeeklyAvg: w?.hrvWeeklyAvg ?? null, hrvLastNight: w?.hrvLastNight ?? null, hrvBaselineLow: w?.hrvBaselineLow ?? null,
      restingHr: w?.restingHr ?? null, bodyBatteryMax: w?.bodyBatteryMax ?? null, sleepScore: w?.sleepScore ?? null, fetchedAt: now };
    db.insert(t.wellness).values({ userId, date, ...vals }).onConflictDoUpdate({ target: [t.wellness.userId, t.wellness.date], set: vals }).run();
    n++;
  }
  return n;
}

/** The token relay from the config, when GARMIN_TOKEN_URL is set. */
export const garminRelay = (config: Config): TokenRelay | null =>
  config.garminTokenUrl ? { url: config.garminTokenUrl, secret: config.garminRelaySecret } : null;

/** The user's Garmin provider, with the short-lived token cached encrypted in the DB. */
export function garminProviderFor(db: Db, config: Config, userId: number): Provider | null {
  const acc = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
  if (!acc) return null;
  const cipher = createCipher(config.masterKey);
  return createGarminProvider({
    baseUrl: config.garminBaseUrl,
    apiKey: cipher.decrypt(acc.keyEnc),
    relay: garminRelay(config),
    tokens: {
      get() {
        const a = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
        return a?.tokenEnc && a.tokenExp ? { token: cipher.decrypt(a.tokenEnc), exp: a.tokenExp } : null;
      },
      set(token, exp) {
        db.update(t.garminAccounts).set({ tokenEnc: token ? cipher.encrypt(token) : null, tokenExp: token ? exp : null })
          .where(eq(t.garminAccounts.userId, userId)).run();
      },
      backoff() {
        const a = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
        return { blockedUntil: a?.tokenBlockedUntil ?? null, triedAt: a?.tokenTriedAt ?? null };
      },
      setBackoff(v) {
        db.update(t.garminAccounts).set({
          ...(v.blockedUntil !== undefined ? { tokenBlockedUntil: v.blockedUntil } : {}),
          ...(v.triedAt !== undefined ? { tokenTriedAt: v.triedAt } : {}),
        }).where(eq(t.garminAccounts.userId, userId)).run();
      },
    },
  });
}

/** Visiting the app syncs on its own when the last sync is older than this. No polling: only on visit, and once a morning for the morning notification (morning.ts). */
export const AUTO_SYNC_AFTER_MS = 60 * 60 * 1000;

export type SyncOutcome = { ok: true; result: SyncResult } | { ok: false; error: string };

/** Where a user's runs come from: intervals.icu when its pull is on, else Strava when connected, else Garmin, else nowhere. */
export type SourceName = "garmin" | "intervals" | "strava";

/** Strava's OAuth app from the config, when STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are set and this isn't the demo. */
export const stravaApp = (config: Config) =>
  config.strava && config.authMode !== "demo" ? config.strava : null;

/** The user's Strava provider, with the tokens kept encrypted in the DB and renewed as they run out. */
export function stravaProviderFor(db: Db, config: Config, userId: number, fetchFn?: typeof fetch): Provider | null {
  const app = stravaApp(config);
  const acc = db.select().from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).get();
  if (!app || !acc) return null;
  const cipher = createCipher(config.masterKey);
  return createStravaProvider({
    app,
    fetchFn,
    tokens: {
      get() {
        const a = db.select().from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).get() ?? acc;
        return { access: cipher.decrypt(a.accessEnc), refresh: cipher.decrypt(a.refreshEnc), expiresAt: a.expiresAt };
      },
      set(tok) {
        db.update(t.stravaAccounts).set({ accessEnc: cipher.encrypt(tok.access), refreshEnc: cipher.encrypt(tok.refresh), expiresAt: tok.expiresAt })
          .where(eq(t.stravaAccounts.userId, userId)).run();
      },
    },
  });
}

/** The user's intervals.icu provider when the pull is on. */
export function intervalsProviderFor(db: Db, config: Config, userId: number): Provider | null {
  const acc = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).get();
  if (!acc?.pull) return null;
  return createIntervalsProvider({
    baseUrl: config.intervalsBaseUrl,
    apiKey: createCipher(config.masterKey).decrypt(acc.keyEnc),
    athleteId: acc.athleteId,
    today: todayIn(getSettings(db, userId).timezone),
    dateOf: (id) => db.select({ date: t.activities.date }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get()?.date ?? null,
  });
}

/**
 * Runs syncs so a user never has two going at once: a second request (another tab, the auto sync
 * and the button) joins the one in flight. Also decides whether a visit is due an automatic sync;
 * attempts are remembered in memory, so a failing source isn't retried on every page view.
 * The source is intervals.icu when its pull is on, else Strava when connected, else Garmin
 * (docs/decisions/fartlek-connectors.md, docs/decisions/fartlek-strava.md).
 */
export function createSyncRunner(db: Db, config: Config, now: () => number = Date.now, fetchFn?: typeof fetch) {
  const inFlight = new Map<number, Promise<SyncOutcome>>();
  const lastAttempt = new Map<number, number>();

  /** The active source and its bookkeeping, or null when nothing is connected. */
  function source(userId: number): { name: SourceName; lastSyncAt: number | null; lastError: string | null } | null {
    const icu = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).get();
    if (icu?.pull) return { name: "intervals", lastSyncAt: icu.lastSyncAt, lastError: icu.syncError };
    const st = stravaApp(config) ? db.select().from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).get() : null;
    if (st) return { name: "strava", lastSyncAt: st.lastSyncAt, lastError: st.syncError };
    const g = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
    return g ? { name: "garmin", lastSyncAt: g.lastSyncAt, lastError: g.lastError } : null;
  }

  function mark(userId: number, name: SourceName, ok: boolean, error: string | null) {
    if (name === "strava") {
      db.update(t.stravaAccounts).set(ok ? { lastSyncAt: now(), syncError: null } : { syncError: error }).where(eq(t.stravaAccounts.userId, userId)).run();
    } else if (name === "intervals") {
      db.update(t.intervalsAccounts).set(ok ? { lastSyncAt: now(), syncError: null } : { syncError: error }).where(eq(t.intervalsAccounts.userId, userId)).run();
    } else {
      db.update(t.garminAccounts).set(ok ? { lastSyncAt: now(), lastError: null } : { lastError: error }).where(eq(t.garminAccounts.userId, userId)).run();
    }
  }

  function isSyncing(userId: number) { return inFlight.has(userId); }

  function autoDue(userId: number) {
    const src = source(userId);
    if (!src || inFlight.has(userId)) return false;
    const last = Math.max(src.lastSyncAt ?? 0, lastAttempt.get(userId) ?? 0);
    return now() - last > AUTO_SYNC_AFTER_MS;
  }

  /** Start a sync, or join the one already running. Null when no source is connected. */
  function run(userId: number, given?: Provider | null): Promise<SyncOutcome> | null {
    const running = inFlight.get(userId);
    if (running) return running;
    const src = source(userId);
    const provider = given !== undefined ? given
      : src?.name === "intervals" ? intervalsProviderFor(db, config, userId)
      : src?.name === "strava" ? stravaProviderFor(db, config, userId, fetchFn)
      : src?.name === "garmin" ? garminProviderFor(db, config, userId) : null;
    if (!provider) return null;
    const name: SourceName = src?.name ?? "garmin";
    lastAttempt.set(userId, now());
    const p = (async (): Promise<SyncOutcome> => {
      await Promise.resolve(); // so `inFlight.set` below always happens before the `finally`
      try {
        const result = await syncProvider(db, userId, provider, { today: todayIn(getSettings(db, userId).timezone) });
        mark(userId, name, true, null);
        ensureEfforts(db, userId, 3000);
        ensureBands(db, userId, 3000);
        // The weather add-on looks up new runs in the background; the sync answers without waiting for it.
        void ensureWeather(db, config, userId).catch((e) => console.warn(`weather failed: ${(e as Error).message}`));
        return { ok: true, result };
      } catch (e) {
        const error = (e as Error).message;
        mark(userId, name, false, error);
        return { ok: false, error };
      } finally {
        inFlight.delete(userId);
      }
    })();
    inFlight.set(userId, p);
    return p;
  }

  return { run, isSyncing, autoDue, source };
}
export type SyncRunner = ReturnType<typeof createSyncRunner>;
