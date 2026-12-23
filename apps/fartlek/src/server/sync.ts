import { and, desc, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import { createCipher } from "@homelab/server-kit";
import { applyDefaultShoe } from "./shoes";
import { getFit, getSettings, isManualId, manualTwin, renameActivity, saveDetail } from "./repo";
import { addDays, localDate, todayIn, type ISODate } from "../shared/dates";
import { isRunType, isSwimrunType, type SportChoice, type TriSport } from "../shared/types";
import { disciplineOf } from "../shared/sports";
import { createGarminProvider, type TokenRelay } from "./providers/garmin";
import { createIntervalsProvider } from "./providers/intervalsicu";
import { parseFit } from "./providers/fit";
import type { Provider, ProviderActivity, ProviderDetail } from "./providers/types";
import { ensureBikeEfforts, ensureEfforts } from "./efforts";
import { fitHintOf, startTwin } from "./fithint";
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
  const kept = getFit(db, userId, id), hint = fitHintOf(db, userId, id);
  if (kept) {
    try { return parseFit(kept, undefined, { hint }); } catch { /* a broken copy: fetch it again */ }
  }
  return provider.detail(id, hint);
}

/** The sport of a ride or a swim, null for a run and everything else. */
const triOf = (typeKey: string): TriSport | null => { const d = disciplineOf(typeKey); return d === "run" ? null : d; };

/** A ride or a swim this recent counts as new: its detail goes before the history's. As does any that came in with this sync. */
export const NEW_DETAIL_DAYS = 14;
/** Tries at a ride's or a swim's detail before the sync leaves it alone (one typed in at Garmin has no file at all). The button on its page still asks. */
export const DETAIL_TRIES = 3;

/** Whether the source can have the file: another source's id, or an upload without a kept file, would only fail. */
function canFetch(db: Db, userId: number, provider: Provider, id: string): boolean {
  if (isManualId(id)) return false;
  const own = provider.name === "garmin" ? /^garmin:/ : provider.name === "intervals.icu" ? /^(garmin|icu):/ : /^(?!fit:)/;
  return own.test(id) || !!db.select({ id: t.activityFiles.activityId }).from(t.activityFiles).where(and(eq(t.activityFiles.userId, userId), eq(t.activityFiles.activityId, id))).get();
}

/** Whether an error says something about the source just now and not about the file: refused, busy, down or no answer. */
export function isPassing(e: unknown): boolean {
  const { status, message = "", name = "" } = e as { status?: number; message?: string; name?: string };
  return status != null ? [401, 403, 408, 429].includes(status) || status >= 500 : /fetch failed|timed? ?out|abort|network|terminated|ECONN|ENOTFOUND|EAI_AGAIN/i.test(`${name} ${message}`);
}

/** A failed try is written down with the source it was made at, since another one may well have the file. */
const triedBy = (provider: Provider, error: string | null) => !!error?.startsWith(`${provider.name}: `);

/**
 * Rides, swims and swimruns whose detail is wanted, of the sports that are picked (and, with swimrun, a multisport whole whose
 * file is the only thing that says whether it is one). Those from before a sport was turned on are marked "na" and
 * count as missing from then on, without anything being written when the switch is flipped. New ones first, then the history;
 * within each those never tried, then the failed ones. Failed tries are counted below zero in `detailVersion`, which means nothing
 * else until a detail is stored.
 */
function pendingTri(db: Db, userId: number, provider: Provider, sports: SportChoice[], today: ISODate, added: Set<string>): { id: string; refresh: boolean }[] {
  if (!sports.length) return [];
  const newFrom = addDays(today, -NEW_DETAIL_DAYS);
  const rows = db.select({ id: t.activities.id, typeKey: t.activities.typeKey, date: t.activities.date, status: t.activities.detailStatus, version: t.activities.detailVersion, error: t.activities.detailError }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, false), or(ne(t.activities.detailStatus, "done"), lt(t.activities.detailVersion, DETAIL_VERSION))))
    .orderBy(desc(t.activities.startTimeLocal)).all();
  const rank = (r: (typeof rows)[number]) => (added.has(r.id) || r.date >= newFrom ? 0 : 2) + (r.version < 0 || r.status === "failed" ? 1 : 0);
  const wanted = (r: { typeKey: string; version: number }) => {
    const s = triOf(r.typeKey);
    if (s) return sports.includes(s);
    return sports.includes("swimrun") && (isSwimrunType(r.typeKey) || (r.typeKey === "multi_sport" && r.version <= 0));
  };
  return rows.filter((r) => { return wanted(r) && (r.version > -DETAIL_TRIES || !triedBy(provider, r.error)) && canFetch(db, userId, provider, r.id); })
    .map((r) => ({ id: r.id, refresh: r.status === "done", rank: rank(r) })).sort((a, b) => a.rank - b.rank)
    .map(({ id, refresh }) => ({ id, refresh }));
}

export interface SyncResult { added: number; /** The runs that came in new this sync, so the app can open or point at them. */ newRuns: { id: string; name: string }[]; updated: number; details: number; detailFailed: number; moreDetails: number; wellnessDays: number; vo2maxDays?: number; shoes?: number | null }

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

const SHOE_SOURCE: Record<string, "garmin" | "intervals" | "demo"> = { garmin: "garmin", "intervals.icu": "intervals", demo: "demo" };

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
    tx.delete(t.shoes).where(and(eq(t.shoes.userId, userId), ne(t.shoes.source, "manual"))).run(); // the runner's own pairs stay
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
 * Details (laps + stream) for runs, and for rides and swims when those sports are on, a capped number per sync, so the first
 * sync stays reasonably quick. Every run goes before any ride or swim.
 * Wellness: last 35 days; today and yesterday always refetched, older days only once.
 */
export async function syncProvider(
  db: Db, userId: number, provider: Provider,
  opts: { today: ISODate; maxPages?: number; maxDetails?: number; wellnessDays?: number },
): Promise<SyncResult> {
  const res: SyncResult = { added: 0, newRuns: [], updated: 0, details: 0, detailFailed: 0, moreDetails: 0, wellnessDays: 0 };
  const maxPages = opts.maxPages ?? 40;
  const { sports } = getSettings(db, userId), swimrun = sports.includes("swimrun");
  const on = (typeKey: string) => { const s = triOf(typeKey); return !!s && sports.includes(s); };
  const statusOf = (r: { isRun: boolean; typeKey: string }) => (r.isRun || on(r.typeKey) || (swimrun && isSwimrunType(r.typeKey)) ? "none" : "na");
  /** Read on their own list (`pendingTri`), never as a run's detail. */
  const apart = (typeKey: string) => !!triOf(typeKey) || isSwimrunType(typeKey) || typeKey === "multi_sport";
  const added = new Set<string>();

  for (let page = 0; page < maxPages; page++) {
    const list = await provider.activities(page);
    let changed = 0;
    for (const a of list) {
      if (!a.startTimeLocal) continue;
      const row = rowFrom(userId, a);
      // A source that tells swum time from the whole: the session is as long as the runner was there.
      const swum = a.swimTime && on(row.typeKey) ? a.swimTime : null;
      if (swum) row.durationS = swum.wholeS;
      const existing = db.select().from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).get();
      // A multisport whole that its file showed to be a swimrun stays one.
      if (existing && isSwimrunType(existing.typeKey) && row.typeKey === "multi_sport") row.typeKey = existing.typeKey;
      if (!existing) {
        const found = startTwin(db, userId, row.startTimeLocal, row.typeKey);
        // A swimrun's first leg starts when the whole does: it is a part of it and not a copy.
        const twin = found && swimrun && isSwimrunType(row.typeKey) && !isSwimrunType(found.typeKey) && found.typeKey !== "multi_sport" ? null : found;
        const synced = (id: string) => id.startsWith("garmin:");
        const manual = manualTwin(db, userId, row.date, row.typeKey, row.isRun);
        if (manual) {
          // Logged by hand first: the watch's copy wins (docs/decisions/fartlek-light-mode.md).
          renameActivity(db, userId, manual.id, a.id);
          db.update(t.activities).set({ ...row, detailStatus: statusOf(row), detailError: null, ...(swum ? { swimS: swum.swumS } : {}) })
            .where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
          added.add(a.id);
          res.updated++;
          changed++;
        } else if (twin && synced(a.id) && !synced(twin.id)) {
          // The same run came in another way first (a FIT upload, intervals.icu): it becomes this
          // activity, keeping its detail and notes.
          renameActivity(db, userId, twin.id, a.id);
          // What the other source couldn't give says nothing about this one.
          const again = twin.detailStatus === "failed" && on(row.typeKey) ? { detailStatus: "none", detailVersion: 0, detailError: null } : {};
          db.update(t.activities).set({ ...row, ...again }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
          res.updated++;
          changed++;
        } else if (twin && !synced(a.id)) {
          continue; // already here under another id
        } else {
          db.insert(t.activities).values({ ...row, detailStatus: statusOf(row), ...(swum ? { swimS: swum.swumS } : {}) }).run();
          added.add(row.id);
          res.added++;
          if (row.isRun) { res.newRuns.push({ id: row.id, name: row.name }); applyDefaultShoe(db, userId, row.id); }
          changed++;
        }
      } else if (provider.addOnly) {
        continue;
      } else if (SAME_KEYS.some((k) => existing[k] !== row[k])) {
        // Typed as another sport at the source: a stored detail was read as the old one (cadence, power), so it is read again.
        // With the sport off it is only marked, and read again if the sport is ever turned on.
        const reread = existing.detailStatus === "done" && disciplineOf(existing.typeKey) !== disciplineOf(row.typeKey) && (triOf(existing.typeKey) != null || triOf(row.typeKey) != null);
        const nowSwimrun = swimrun && isSwimrunType(row.typeKey) && !isSwimrunType(existing.typeKey);
        db.update(t.activities).set(reread ? { ...row, detailVersion: 0, swimS: null, poolM: null } : nowSwimrun ? { ...row, detailStatus: "none", detailVersion: 0 } : row).where(and(eq(t.activities.userId, userId), eq(t.activities.id, a.id))).run();
        // Its bests were set as another sport. A ride's or a swim's go with the sport off too: nothing would clear them later.
        if (reread && (triOf(existing.typeKey) != null || on(row.typeKey))) for (const tbl of [t.bestEfforts, t.powerEfforts, t.hrEfforts, t.distanceEfforts]) db.delete(tbl).where(and(eq(tbl.userId, userId), eq(tbl.activityId, a.id))).run();
        res.updated++;
        changed++;
      }
    }
    if (!changed || list.length < provider.pageSize) break;
  }

  // Missing details first, then ones stored by an older parser.
  const missing = db.select({ id: t.activities.id, typeKey: t.activities.typeKey }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.detailStatus, "none")))
    .orderBy(desc(t.activities.startTimeLocal)).all().filter((r) => !apart(r.typeKey));
  const outdated = db.select({ id: t.activities.id, typeKey: t.activities.typeKey }).from(t.activities)
    .where(and(eq(t.activities.userId, userId), eq(t.activities.detailStatus, "done"), lt(t.activities.detailVersion, DETAIL_VERSION)))
    .orderBy(desc(t.activities.startTimeLocal)).all().filter((r) => !apart(r.typeKey));
  const tri = pendingTri(db, userId, provider, sports, opts.today, added), isTri = new Set(tri.map((r) => r.id));
  const pending = [...missing.map((r) => ({ id: r.id, refresh: false })), ...outdated.map((r) => ({ id: r.id, refresh: true })), ...tri];
  const batch = pending.slice(0, opts.maxDetails ?? 25);
  res.moreDetails = pending.length - batch.length;
  for (const { id, refresh } of batch) {
    try {
      const whole = isTri.has(id) && db.select({ k: t.activities.typeKey }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get()?.k === "multi_sport";
      const detail = await loadDetail(db, userId, provider, id);
      if (whole && detail.segments === undefined) {
        // Not a swimrun: its legs are listed beside it, and it isn't looked at again.
        db.update(t.activities).set({ detailStatus: "na", detailVersion: DETAIL_VERSION }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
        continue;
      }
      saveDetail(db, userId, id, detail, DETAIL_VERSION);
      if (whole) db.update(t.activities).set({ typeKey: "swimrun" }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
      res.details++;
    } catch (e) {
      const detailError = `${isTri.has(id) ? `${provider.name}: ` : ""}${(e as Error).message}`.slice(0, 300);
      // A failed refresh keeps the detail the activity already has; it is tried again on the next sync.
      const tried = isTri.has(id) && !isPassing(e) ? { detailVersion: sql`case when ${t.activities.detailError} like ${`${provider.name}: %`} then min(${t.activities.detailVersion}, 0) else 0 end - 1` } : {};
      db.update(t.activities).set(refresh ? { detailError, ...tried } : { detailStatus: "failed", detailError, ...tried })
        .where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
      res.detailFailed++;
    }
  }

  const days = opts.wellnessDays ?? 35;
  const from = addDays(opts.today, -(days - 1));
  // A day is "had" once stored; the last week is refetched while it has no sleep score (rows from before sleep was synced).
  const sleepFrom = addDays(opts.today, -6);
  // Rows from Apple Health's export (fetchedAt 0) don't count: the provider still fills in its own values.
  const have = new Set(db.select({ date: t.wellness.date, sleepScore: t.wellness.sleepScore, fetchedAt: t.wellness.fetchedAt }).from(t.wellness).where(and(eq(t.wellness.userId, userId), gte(t.wellness.date, from))).all()
    .filter((r) => r.fetchedAt > 0 && (r.sleepScore != null || r.date < sleepFrom)).map((r) => r.date));
  const want: ISODate[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(opts.today, -i);
    if (i < 2 || !have.has(d)) want.push(d);
  }
  const rows = await provider.wellness(want);
  const now = Date.now();
  for (const date of want) {
    const w = rows.find((x) => x.date === date);
    const vals = { hrvWeeklyAvg: w?.hrvWeeklyAvg ?? null, hrvLastNight: w?.hrvLastNight ?? null, hrvBaselineLow: w?.hrvBaselineLow ?? null,
      restingHr: w?.restingHr ?? null, bodyBatteryMax: w?.bodyBatteryMax ?? null, sleepScore: w?.sleepScore ?? null, fetchedAt: now };
    db.insert(t.wellness).values({ userId, date, ...vals }).onConflictDoUpdate({ target: [t.wellness.userId, t.wellness.date], set: vals }).run();
    res.wellnessDays++;
  }
  res.vo2maxDays = await syncVo2max(db, userId, provider, opts.today);
  res.shoes = await syncShoes(db, userId, provider);
  return res;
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

/** Where a user's runs come from: intervals.icu when its pull is on, else Garmin, else nowhere. */
export type SourceName = "garmin" | "intervals";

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
 * The source is intervals.icu when its pull is on, else Garmin (docs/decisions/fartlek-connectors.md).
 */
export function createSyncRunner(db: Db, config: Config, now: () => number = Date.now) {
  const inFlight = new Map<number, Promise<SyncOutcome>>();
  const lastAttempt = new Map<number, number>();

  /** The active source and its bookkeeping, or null when nothing is connected. */
  function source(userId: number): { name: SourceName; lastSyncAt: number | null; lastError: string | null } | null {
    const icu = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).get();
    if (icu?.pull) return { name: "intervals", lastSyncAt: icu.lastSyncAt, lastError: icu.syncError };
    const g = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
    return g ? { name: "garmin", lastSyncAt: g.lastSyncAt, lastError: g.lastError } : null;
  }

  function mark(userId: number, name: SourceName, ok: boolean, error: string | null) {
    if (name === "intervals") {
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
        ensureBikeEfforts(db, userId, 2000);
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
