import { and, eq } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import { getFit, getSettings, isManualId, manualTwin, renameActivity, sameStart, saveDetail } from "./repo";
import { localDate, localTimeIn } from "../shared/dates";
import { isRunType } from "../shared/types";
import { fitProduct, fitSummary, parseFit } from "./providers/fit";
import { DETAIL_VERSION } from "./sync";
import { ensureEfforts } from "./efforts";
import { ensureBands } from "./bands";
import { applyDefaultShoe } from "./shoes";

/**
 * FIT file upload: the way in when no provider can sync (docs/decisions/fartlek-connectors.md).
 * A file Garmin Connect exported keeps its activity id in the name (`<id>_ACTIVITY.fit`, `<id>.zip`), so
 * it becomes `garmin:<id>` and a later Garmin sync updates it instead of adding a copy. Any other file is
 * `fit:<start in seconds>`, and the sync merges it into the Garmin activity that starts at the same time
 * (`renameActivity` in repo.ts).
 */
export const MAX_FIT_BYTES = 25 * 1024 * 1024;

export type FitImportResult = { status: "added" | "detail" | "exists" | "upgraded"; id: string; date: string; typeKey: string };

/**
 * FIT files Fartlek writes itself from Apple Health (appleimport.ts), told apart by the file id's product
 * under the "development" manufacturer: the export has routes and splits, a Shortcuts automation only totals
 * and heart rate. A workout from the export replaces one that came from Shortcuts.
 */
export const FIT_PRODUCT = { appleExport: 1, appleShortcut: 2 } as const;

export function garminIdFromName(fileName: string): string | null {
  const m = /^(\d{6,})(?:_ACTIVITY)?\.(?:fit|zip)$/i.exec(fileName.trim().split(/[\\/]/).pop() ?? "");
  return m ? `garmin:${m[1]}` : null;
}

export function importFit(db: Db, userId: number, bytes: Uint8Array, opts: { fileName: string; name?: string | null }): FitImportResult {
  const s = fitSummary(bytes);
  const startTimeLocal = s.utcOffsetS != null
    ? new Date(s.startMs + s.utcOffsetS * 1000).toISOString().slice(0, 19).replace("T", " ")
    : localTimeIn(getSettings(db, userId).timezone, s.startMs);
  const date = localDate(startTimeLocal);
  const isRun = isRunType(s.typeKey);

  const garminId = garminIdFromName(opts.fileName);
  let existing = sameStart(db, userId, startTimeLocal);
  if (existing && isManualId(existing.id)) existing = null; // a run logged by hand is taken over below
  if (existing && garminId && existing.id.startsWith("fit:")) {
    renameActivity(db, userId, existing.id, garminId); // the same run again, now with its Garmin id
    existing = { ...existing, id: garminId };
  }
  const z = s.zoneSecs;
  const values = {
    userId, typeKey: s.typeKey, startTimeLocal, date,
    distanceM: s.distanceM, durationS: s.durationS, avgHr: s.avgHr, maxHr: s.maxHr, elevationGain: s.elevationGain,
    zone1: z?.[0] ?? null, zone2: z?.[1] ?? null, zone3: z?.[2] ?? null, zone4: z?.[3] ?? null, zone5: z?.[4] ?? null,
    isRun, detailStatus: isRun ? "none" : "na",
  };
  if (existing && fitProduct(bytes) === FIT_PRODUCT.appleExport && keptProduct(db, userId, existing.id) === FIT_PRODUCT.appleShortcut) {
    // The export's copy of a workout Shortcuts sent: same row (notes, shoes and pain stay), fuller numbers and detail.
    db.update(t.activities).set({ ...values, userId }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, existing.id))).run();
    saveDetail(db, userId, existing.id, parseFit(bytes), DETAIL_VERSION);
    if (!isRun) db.update(t.activities).set({ detailStatus: "na" }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, existing.id))).run();
    if (isRun) refreshDerived(db, userId);
    return { status: "upgraded", id: existing.id, date, typeKey: s.typeKey };
  }
  if (existing) {
    if (!existing.isRun || existing.detailStatus === "done") return { status: "exists", id: existing.id, date: existing.date, typeKey: existing.typeKey };
    saveDetail(db, userId, existing.id, parseFit(bytes), DETAIL_VERSION);
    refreshDerived(db, userId);
    return { status: "detail", id: existing.id, date: existing.date, typeKey: existing.typeKey };
  }

  const id = garminId ?? `fit:${Math.round(s.startMs / 1000)}`;
  if (db.select({ id: t.activities.id }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get()) {
    return { status: "exists", id, date, typeKey: s.typeKey };
  }
  const name = (opts.name?.trim() || s.typeKey.replace(/_/g, " ")).slice(0, 200);
  const row = { ...values, id, name };
  const manual = manualTwin(db, userId, date, s.typeKey, isRun);
  if (manual) {
    // The file wins over a run logged by hand on the same day (docs/decisions/fartlek-light-mode.md).
    renameActivity(db, userId, manual.id, id);
    db.update(t.activities).set(row).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
  } else {
    db.insert(t.activities).values(row).run();
    if (isRun) applyDefaultShoe(db, userId, id);
  }
  if (isRun) {
    saveDetail(db, userId, id, parseFit(bytes), DETAIL_VERSION);
    refreshDerived(db, userId);
  }
  return { status: "added", id, date, typeKey: s.typeKey };
}

function keptProduct(db: Db, userId: number, id: string): number | null {
  const kept = getFit(db, userId, id);
  try { return kept ? fitProduct(kept) : null; } catch { return null; }
}

function refreshDerived(db: Db, userId: number) {
  ensureEfforts(db, userId, 3000);
  ensureBands(db, userId, 3000);
}
