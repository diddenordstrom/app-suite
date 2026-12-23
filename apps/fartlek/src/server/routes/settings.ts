import { and, desc, eq } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { createCipher } from "@homelab/server-kit";
import { exchangeKey, GarminError } from "../providers/garmin";
import { watchZonesFromFit } from "../providers/fit";
import { garminRelay, type SyncRunner } from "../sync";
import { loadDemoData } from "../seed";
import { exportUserData } from "../export";
import { revealOf, snapshot } from "../reveal";
import { parseSettings, TRI_SPORTS, type Discipline, type ThresholdTest, type TriSport } from "../../shared/types";
import { CSS_RANGE, fromTest, FTP_RANGE } from "../../shared/sporttest";
import { HABIT, habitDays } from "../../shared/habits";
import { addDays, daysBetween, todayIn } from "../../shared/dates";
import { fitCriticalSpeed, fromThreeMinute, MAX_EFFORT_S, MIN_EFFORT_S, type CriticalSpeed, type Effort } from "../../shared/criticalspeed";
import { body, date, idParam, num, oneOf, optNum, router, BadRequest } from "./util";

export function settingsRoutes(db: Db, config: Config, syncer: SyncRunner) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/settings", (c) => c.json(repo.getSettings(db, uid(c))));
  /** The days the runner usually runs, from the last weeks' runs; null with too few. The start wizard fills its week in with them. */
  r.get("/settings/habits", (c) => {
    const today = todayIn(repo.getSettings(db, uid(c)).timezone);
    const runs = repo.listActivities(db, uid(c), { from: addDays(today, -7 * HABIT.weeks) }).filter((a) => a.isRun);
    return c.json({ habits: habitDays(runs.map((a) => ({ date: a.date, km: a.distanceM / 1000 })), today) });
  });
  r.put("/settings", async (c) => {
    // A key the body leaves out keeps what is stored: a phone with an older client cached sends the settings it knows of.
    const s = parseSettings({ ...repo.getSettings(db, uid(c)), ...await body(c) });
    if (!s) throw new BadRequest("invalid settings");
    repo.saveSettings(db, uid(c), s);
    return c.json(s);
  });

  /**
   * The watch's HR zones, read from the newest kept FIT file of a run that has them (the activity list from
   * Garmin only gives time per zone, not the bounds). Null when no kept file holds them, e.g. in the demo.
   */
  r.get("/settings/watch-zones", (c) => {
    const userId = uid(c);
    const runs = db.select({ id: t.activities.id, date: t.activities.date }).from(t.activities)
      .innerJoin(t.activityFiles, and(eq(t.activityFiles.userId, t.activities.userId), eq(t.activityFiles.activityId, t.activities.id)))
      .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true)))
      .orderBy(desc(t.activities.startTimeLocal)).limit(10).all();
    for (const a of runs) {
      const fit = repo.getFit(db, userId, a.id);
      if (!fit) continue;
      try {
        const z = watchZonesFromFit(fit);
        if (z) return c.json({ ...z, date: a.date });
      } catch { /* a broken file: try the next run */ }
    }
    return c.json(null);
  });

  /** Guided tours (shared TourProvider): which ones this user has finished or closed. */
  const toursSeen = (userId: number) => {
    const row = db.select({ v: t.userSettings.toursSeen }).from(t.userSettings).where(eq(t.userSettings.userId, userId)).get();
    return row?.v ? row.v.split(",") : [];
  };
  r.get("/tours", (c) => c.json({ seen: toursSeen(uid(c)) }));
  r.put("/tours/:id", (c) => {
    const id = c.req.param("id");
    if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new BadRequest("invalid tour id");
    const seen = [...new Set([...toursSeen(uid(c)), id])].slice(-50).join(",");
    db.insert(t.userSettings).values({ userId: uid(c), toursSeen: seen })
      .onConflictDoUpdate({ target: t.userSettings.userId, set: { toursSeen: seen } }).run();
    return c.json({ seen: seen.split(",") });
  });
  r.delete("/tours", (c) => {
    // "Show the tour again" replays tours; release notes already read stay read.
    const kept = toursSeen(uid(c)).filter((id) => id.startsWith("news-"));
    db.update(t.userSettings).set({ toursSeen: kept.join(",") }).where(eq(t.userSettings.userId, uid(c))).run();
    return c.json({ seen: kept });
  });

  /** Running's unless `sport` says bike or swim: everything that asked before there were more sports means running. */
  const sportOf = (v: unknown): Discipline => (v == null ? "run" : oneOf(v, ["run", ...TRI_SPORTS] as const, "sport"));
  const thresholdsOf = (userId: number, sport: Discipline) => (sport === "run" ? repo.listRunThresholds(db, userId) : repo.listSportThresholds(db, userId, sport));
  const testOf = (v: unknown, sport: TriSport): ThresholdTest | null => {
    if (v == null) return null;
    const x = v as Record<string, unknown>;
    if (x.kind === "ftp20" && sport === "bike") return { kind: "ftp20", watts: num(x.watts, "watts", 50, 650) };
    if (x.kind === "css" && sport === "swim") {
      return { kind: "css", t400: num(x.t400, "t400", 180, 1500), t200: num(x.t200, "t200", 80, 800) };
    }
    throw new BadRequest("the test doesn't belong to the sport");
  };
  const saveThreshold = (userId: number, sport: Discipline, effectiveDate: string, vals: { paceSecPerKm?: number | null; hr: number | null; ftp?: number | null; css?: number | null; test?: string | null }) =>
    db.insert(t.thresholds).values({ userId, sport, effectiveDate, ...vals })
      .onConflictDoUpdate({ target: [t.thresholds.userId, t.thresholds.sport, t.thresholds.effectiveDate], set: vals }).run();

  r.get("/thresholds", (c) => c.json(thresholdsOf(uid(c), sportOf(c.req.query("sport")))));
  r.post("/thresholds", async (c) => {
    const b = await body(c);
    const sport = sportOf(b.sport);
    const effectiveDate = date(b.effectiveDate, "effectiveDate");
    if (sport !== "run") {
      const test = testOf(b.test, sport), tested = test && fromTest(test);
      if (tested?.error) throw new BadRequest(test!.kind === "css" ? "the 400 must take more than twice as long as the 200" : "the test gives no sensible FTP");
      // A test decides the number, so what is stored is always what the test says it came from.
      const ftp = tested && "ftp" in tested ? tested.ftp : sport === "bike" ? optNum(b.ftp, "FTP", ...FTP_RANGE) : null;
      const css = tested && "css" in tested ? tested.css : sport === "swim" ? optNum(b.css, "CSS", ...CSS_RANGE) : null;
      const hr = optNum(b.hr, "hr", 60, 230);
      if (ftp == null && css == null && hr == null) throw new BadRequest(`${sport === "bike" ? "FTP" : "CSS"} or heart rate is required`);
      saveThreshold(uid(c), sport, effectiveDate, { ftp: ftp == null ? null : Math.round(ftp), css: css == null ? null : Math.round(css * 10) / 10, hr: hr == null ? null : Math.round(hr), test: test && JSON.stringify(test) });
      return c.json(thresholdsOf(uid(c), sport));
    }
    const paceSecPerKm = optNum(b.paceSecPerKm, "pace", 120, 900);
    const hr = optNum(b.hr, "hr", 100, 230);
    if (paceSecPerKm == null && hr == null) throw new BadRequest("pace or heart rate is required");
    const vals = { paceSecPerKm, hr: hr == null ? null : Math.round(hr) };
    saveThreshold(uid(c), "run", effectiveDate, vals);
    return c.json(thresholdsOf(uid(c), "run"));
  });
  r.delete("/thresholds/:id", (c) => {
    const gone = db.delete(t.thresholds).where(and(eq(t.thresholds.userId, uid(c)), eq(t.thresholds.id, idParam(c.req.param("id"))))).returning({ sport: t.thresholds.sport }).get();
    // What is left of the sport it was in.
    return c.json(thresholdsOf(uid(c), sportOf(gone?.sport)));
  });

  /** Body weight history: one weigh-in per day, entering a day again replaces it (docs/decisions/fartlek-body-weight.md). */
  r.get("/weights", (c) => c.json(repo.listWeights(db, uid(c))));
  r.put("/weights/:date", async (c) => {
    const b = await body(c);
    const d = date(c.req.param("date"));
    if (d > todayIn(repo.getSettings(db, uid(c)).timezone)) throw new BadRequest("A weigh-in can't be in the future");
    const kg = Math.round(num(b.kg, "weight", 30, 250) * 10) / 10;
    db.insert(t.bodyWeights).values({ userId: uid(c), date: d, kg })
      .onConflictDoUpdate({ target: [t.bodyWeights.userId, t.bodyWeights.date], set: { kg } }).run();
    return c.json(repo.listWeights(db, uid(c)));
  });
  r.delete("/weights/:date", (c) => {
    db.delete(t.bodyWeights).where(and(eq(t.bodyWeights.userId, uid(c)), eq(t.bodyWeights.date, date(c.req.param("date"))))).run();
    return c.json(repo.listWeights(db, uid(c)));
  });

  r.get("/cs-tests", (c) => c.json(repo.listCsTests(db, uid(c))));
  /** Maximal efforts (kind "trials": efforts[] of distanceM + durationS) or the 3-minute test (kind "three_min": totalM + last30M). */
  r.post("/cs-tests", async (c) => {
    const b = await body(c);
    const testDate = date(b.date);
    const kind = oneOf(b.kind, ["trials", "three_min"] as const, "kind");
    let inputs: unknown;
    let cs: CriticalSpeed | null;
    if (kind === "trials") {
      if (!Array.isArray(b.efforts) || b.efforts.length < 2 || b.efforts.length > 5) throw new BadRequest("efforts must list 2 to 5 maximal efforts");
      const efforts: Effort[] = b.efforts.map((e: Record<string, unknown>, i: number) => ({
        distanceM: num(e?.distanceM, `effort ${i + 1} distance`, 200, 15000),
        durationS: num(e?.durationS, `effort ${i + 1} time`, MIN_EFFORT_S, MAX_EFFORT_S),
      }));
      inputs = efforts;
      cs = fitCriticalSpeed(efforts);
    } else {
      const totalM = num(b.totalM, "total distance", 200, 1500);
      const last30M = num(b.last30M, "last 30 s distance", 30, 300);
      inputs = { totalM, last30M };
      cs = fromThreeMinute(totalM, last30M);
    }
    if (!cs) throw new BadRequest("Those results don't give a sensible critical speed. Efforts should be maximal and at least a minute apart in length (3–12 minutes is best), and the longer one can't be slower per metre than the shorter.");
    db.insert(t.csTests).values({ userId: uid(c), date: testDate, kind, inputs: JSON.stringify(inputs), csMps: cs.csMps, dPrimeM: cs.dPrimeM }).run();
    return c.json(repo.listCsTests(db, uid(c)));
  });
  r.delete("/cs-tests/:id", (c) => {
    db.delete(t.csTests).where(and(eq(t.csTests.userId, uid(c)), eq(t.csTests.id, idParam(c.req.param("id"))))).run();
    return c.json(repo.listCsTests(db, uid(c)));
  });

  const garminStatus = (userId: number) => {
    const a = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).get();
    // `source` is where runs come from now: intervals.icu can stand in for Garmin (docs/decisions/fartlek-connectors.md).
    const source = syncer.source(userId)?.name ?? null;
    // Light mode (docs/decisions/fartlek-light-mode.md): no watch connected and nothing ever came from one.
    const light = !source && !repo.hasWatchData(db, userId);
    const sync = { source, light, syncing: syncer.isSyncing(userId), autoSyncDue: syncer.autoDue(userId) };
    if (!a) return { connected: false as const, ...sync };
    const today = todayIn(repo.getSettings(db, userId).timezone);
    const daysLeft = a.keyExpiresOn ? daysBetween(today, a.keyExpiresOn) : null;
    // While Garmin's token requests are backed off: when the next automatic try is.
    const retryAt = a.tokenBlockedUntil && a.tokenBlockedUntil > Date.now() ? a.tokenBlockedUntil : null;
    return { connected: true as const, keyExpiresOn: a.keyExpiresOn, daysLeft, lastSyncAt: a.lastSyncAt, lastError: a.lastError, connectedAt: a.connectedAt, retryAt, ...sync };
  };

  r.get("/garmin", (c) => c.json(garminStatus(uid(c))));
  r.put("/garmin", async (c) => {
    // Demo visitors never get to send keys anywhere or store them.
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const b = await body(c);
    const apiKey = typeof b.apiKey === "string" ? b.apiKey.trim() : "";
    if (apiKey.length < 8 || apiKey.length > 4096) throw new BadRequest("Paste the full API key");
    const keyExpiresOn = b.keyExpiresOn ? date(b.keyExpiresOn, "keyExpiresOn") : null;
    let token;
    try {
      token = await exchangeKey(config.garminBaseUrl, apiKey, fetch, garminRelay(config));
    } catch (e) {
      throw new BadRequest(e instanceof GarminError ? e.message : `Could not reach Garmin: ${(e as Error).message}`);
    }
    const cipher = createCipher(config.masterKey);
    // A new key that got a token starts with no back-off.
    const vals = { keyEnc: cipher.encrypt(apiKey), keyExpiresOn, tokenEnc: cipher.encrypt(token.token), tokenExp: token.exp, connectedAt: Date.now(), lastError: null, tokenBlockedUntil: null, tokenTriedAt: Date.now() };
    db.insert(t.garminAccounts).values({ userId: uid(c), ...vals }).onConflictDoUpdate({ target: t.garminAccounts.userId, set: vals }).run();
    return c.json(garminStatus(uid(c)));
  });
  r.delete("/garmin", (c) => {
    db.delete(t.garminAccounts).where(eq(t.garminAccounts.userId, uid(c))).run();
    return c.json(garminStatus(uid(c)));
  });

  /**
   * `?auto=1` is the visit-triggered sync: it only runs when the last sync is over an hour old,
   * otherwise it answers `{ skipped: true }`. Either way a sync already running is joined, not doubled.
   */
  r.post("/sync", async (c) => {
    const userId = uid(c);
    const auto = c.req.query("auto") === "1";
    if (auto && !syncer.isSyncing(userId) && !syncer.autoDue(userId)) return c.json({ skipped: true });
    const before = auto ? null : snapshot(db, userId); // the reveal is for a sync you pressed, not a visit's own
    const running = syncer.run(userId);
    if (!running) throw new BadRequest("Connect Garmin or intervals.icu in Settings first");
    const out = await running;
    // Not 502: Cloudflare swaps an origin 502 for its own HTML page and the message is lost.
    if (!out.ok) return c.json({ error: out.error }, 424);
    const reveal = before && out.result.newRuns.length ? revealOf(db, userId, before, out.result.newRuns.map((r) => r.id)) : null;
    return c.json(reveal ? { ...out.result, reveal } : out.result);
  });

  /** Fill the account with generated training, a plan and races so the app can be tried without Garmin. */
  r.post("/demo", async (c) => {
    return c.json(await loadDemoData(db, uid(c), config.demoAthlete));
  });

  r.delete("/data", (c) => {
    repo.deleteTrainingData(db, uid(c));
    return c.json({ ok: true });
  });

  /** Who answers for the data on this server (docs/decisions/fartlek-privacy.md). */
  r.get("/privacy", (c) => c.json({ controller: config.privacyController }));

  /** Everything stored about the user as a ZIP (docs/decisions/fartlek-privacy.md). */
  r.get("/data/export", (c) => {
    const zip = exportUserData(db, uid(c));
    c.header("content-type", "application/zip");
    c.header("content-disposition", `attachment; filename="fartlek-${todayIn("UTC")}.zip"`);
    c.header("cache-control", "no-store");
    return c.body(zip.buffer as ArrayBuffer);
  });

  /** The account and everything in it, connections and keys included; signing in again starts a new, empty account. */
  r.delete("/account", (c) => {
    db.delete(t.users).where(eq(t.users.id, uid(c))).run();
    return c.json({ ok: true });
  });

  return r;
}
