import { and, eq, inArray } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db";
import * as t from "../db/schema";
import { IntervalsError, athleteWarnings, thresholdFrom, type IntervalsPusher } from "../intervals";
import { getSettings } from "../repo";
import { body, idParam, router, BadRequest } from "./util";

/** intervals.icu connection: send structured workouts on to Garmin (docs/decisions/fartlek-watch-push.md). */
export function intervalsRoutes(db: Db, config: Config, pusher: IntervalsPusher) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  const status = (userId: number) => {
    const a = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).get();
    if (!a) return { connected: false as const };
    const sentIds = db.select({ id: t.intervalsEvents.workoutId }).from(t.intervalsEvents).where(eq(t.intervalsEvents.userId, userId)).all().map((r) => r.id);
    // Garmin shows a structured swim wrong in two ways; the card says so once one has been sent.
    const swims = sentIds.length > 0 && getSettings(db, userId).sports.includes("swim")
      && !!db.select({ id: t.workouts.id }).from(t.workouts).where(and(eq(t.workouts.userId, userId), inArray(t.workouts.id, sentIds), eq(t.workouts.type, "cross"), eq(t.workouts.sport, "swim"))).limit(1).get();
    return { connected: true as const, athleteName: a.athleteName, connectedAt: a.connectedAt, lastPushAt: a.lastPushAt, lastError: a.lastError,
      warnings: a.warnings ? a.warnings.split(",") : [], sent: sentIds.length, sentIds,
      pull: a.pull, lastSyncAt: a.lastSyncAt, syncError: a.syncError, ...(swims ? { swims } : {}) };
  };

  r.get("/intervals", (c) => c.json(status(uid(c))));

  r.put("/intervals", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const b = await body(c);
    const apiKey = typeof b.apiKey === "string" ? b.apiKey.trim() : "";
    if (apiKey.length < 8 || apiKey.length > 200) throw new BadRequest("Paste the full API key");
    const lang = b.lang === "en" ? "en" : "sv";
    let athlete;
    try {
      athlete = await pusher.client(apiKey).athlete();
    } catch (e) {
      throw new BadRequest(e instanceof IntervalsError ? e.message : `Could not reach intervals.icu: ${(e as Error).message}`);
    }
    const vals = { keyEnc: pusher.cipher.encrypt(apiKey), athleteId: athlete.id, athleteName: athlete.name, lang, connectedAt: Date.now(),
      lastError: null, warnings: athleteWarnings(athlete).join(",") };
    db.insert(t.intervalsAccounts).values({ userId: uid(c), ...vals }).onConflictDoUpdate({ target: t.intervalsAccounts.userId, set: vals }).run();
    // A new key may be another athlete: send everything again.
    db.delete(t.intervalsEvents).where(eq(t.intervalsEvents.userId, uid(c))).run();
    await pusher.push(uid(c)).catch(() => {});
    return c.json(status(uid(c)));
  });

  /**
   * Fetch runs and recovery from intervals.icu instead of Garmin (docs/decisions/fartlek-connectors.md).
   * Garmin stays connected and takes over again when this is turned off.
   */
  r.put("/intervals/pull", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const pull = !!(await body(c)).pull;
    const res = db.update(t.intervalsAccounts).set({ pull, syncError: null }).where(eq(t.intervalsAccounts.userId, uid(c))).run();
    if (!res.changes) return c.json({ error: "not connected" }, 404);
    return c.json(status(uid(c)));
  });

  /** The threshold set on intervals.icu, for the runner to say yes to; null when Fartlek has one or there is none there. */
  r.get("/intervals/threshold", async (c) => {
    const acc = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, uid(c))).get();
    if (!acc) return c.json({ error: "not connected" }, 404);
    if (db.select({ id: t.thresholds.id }).from(t.thresholds).where(and(eq(t.thresholds.userId, uid(c)), eq(t.thresholds.sport, "run"))).limit(1).get()) return c.json({ threshold: null });
    try {
      const a = await pusher.client(pusher.cipher.decrypt(acc.keyEnc)).athlete();
      return c.json({ threshold: thresholdFrom(a) });
    } catch (e) {
      throw new BadRequest(e instanceof IntervalsError ? e.message : `Could not reach intervals.icu: ${(e as Error).message}`);
    }
  });

  /** "Send now": push and wait, so the card can show the result. */
  r.post("/intervals/push", async (c) => {
    try {
      const res = await pusher.push(uid(c));
      if (!res) return c.json({ error: "not connected" }, 404);
      return c.json({ ...status(uid(c)), result: res });
    } catch (e) {
      throw new BadRequest((e as Error).message);
    }
  });

  /** Send one workout now (Home's "Skicka till klockan"): only upcoming workouts with steps can go. */
  r.post("/intervals/push/:workoutId", async (c) => {
    if (!db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, uid(c))).get()) return c.json({ error: "not connected" }, 404);
    try {
      const sent = await pusher.pushWorkout(uid(c), idParam(c.req.param("workoutId")));
      if (!sent) throw new BadRequest("Only upcoming workouts with steps (within two weeks) can be sent");
      return c.json({ sent });
    } catch (e) {
      if (e instanceof BadRequest) throw e;
      throw new BadRequest((e as Error).message);
    }
  });

  r.delete("/intervals", async (c) => {
    await pusher.disconnect(uid(c));
    return c.json(status(uid(c)));
  });

  return r;
}
