import zlib from "node:zlib";
import { eq, getTableName } from "drizzle-orm";
import { zipSync, strToU8 } from "fflate";
import type { Db } from "./db";
import * as t from "./db/schema";
import { TRAINING_TABLES } from "./repo";

/**
 * Everything Fartlek keeps about one user, as a ZIP (docs/decisions/fartlek-privacy.md): `fartlek.json` with the
 * account, settings, connections and every training table, `streams/<activity>.json` with the curves and
 * `fit/<activity>.fit` with the kept original files. Keys and tokens are left out: they are secrets, not data
 * about the runner, and the export must be safe to keep on a laptop.
 */
export function exportUserData(db: Db, userId: number, now = new Date()): Uint8Array {
  const one = <T>(rows: T[]) => rows[0] ?? null;
  const user = one(db.select({ name: t.users.name, email: t.users.email, createdAt: t.users.createdAt }).from(t.users).where(eq(t.users.id, userId)).all());
  const garmin = one(db.select({
    connectedAt: t.garminAccounts.connectedAt, keyExpiresOn: t.garminAccounts.keyExpiresOn,
    lastSyncAt: t.garminAccounts.lastSyncAt, lastError: t.garminAccounts.lastError,
  }).from(t.garminAccounts).where(eq(t.garminAccounts.userId, userId)).all());
  const intervals = one(db.select({
    athleteId: t.intervalsAccounts.athleteId, athleteName: t.intervalsAccounts.athleteName, connectedAt: t.intervalsAccounts.connectedAt,
    pull: t.intervalsAccounts.pull, lastSyncAt: t.intervalsAccounts.lastSyncAt, lastPushAt: t.intervalsAccounts.lastPushAt,
  }).from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, userId)).all());
  const strava = one(db.select({
    athleteId: t.stravaAccounts.athleteId, athleteName: t.stravaAccounts.athleteName, connectedAt: t.stravaAccounts.connectedAt,
    scope: t.stravaAccounts.scope, lastSyncAt: t.stravaAccounts.lastSyncAt,
  }).from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).all());

  const tables: Record<string, unknown[]> = {};
  const strip = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "userId"));
  for (const tbl of [...TRAINING_TABLES, t.userSettings, t.morningPush, t.engineTuning, t.intervalsEvents]) {
    if (tbl === t.streams || tbl === t.activityFiles) continue;
    const rows = db.select().from(tbl).where(eq(tbl.userId, userId)).all() as Record<string, unknown>[];
    if (rows.length) tables[getTableName(tbl)] = rows.map(strip);
  }

  const files: Record<string, Uint8Array> = {};
  for (const s of db.select().from(t.streams).where(eq(t.streams.userId, userId)).all()) {
    files[`streams/${safe(s.activityId)}.json`] = new Uint8Array(zlib.gunzipSync(s.data));
  }
  for (const f of db.select().from(t.activityFiles).where(eq(t.activityFiles.userId, userId)).all()) {
    files[`fit/${safe(f.activityId)}.fit`] = new Uint8Array(zlib.gunzipSync(f.data));
  }

  const doc = {
    exportedAt: now.toISOString(),
    about: "Everything Fartlek stores about you. Times ending in At are milliseconds since 1970 (UTC). Curves are in streams/, original activity files in fit/. API keys and tokens are not included.",
    account: user,
    connections: { garmin, intervalsIcu: intervals, strava },
    tables,
  };
  files["fartlek.json"] = strToU8(JSON.stringify(doc, null, 2));
  return zipSync(files, { level: 6 });
}

/** Activity ids look like `garmin:123`; a colon is not allowed in file names on Windows. */
const safe = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, "_");
