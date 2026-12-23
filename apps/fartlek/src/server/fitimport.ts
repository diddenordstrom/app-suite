import { and, eq } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import { getFit, getSettings, isManualId, manualTwin, renameActivity, saveDetail } from "./repo";
import { localDate, localTimeIn } from "../shared/dates";
import { isRunType, isSwimrunType, triSports } from "../shared/types";
import { disciplineOf } from "../shared/sports";
import { fitLegs, fitProduct, fitSummary, parseFit, type FitSummary } from "./providers/fit";
import type { ProviderDetail } from "./providers/types";
import { legTwin, startTwin } from "./fithint";
import { DETAIL_VERSION } from "./sync";
import { ensureBikeEfforts, ensureEfforts } from "./efforts";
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

export type FitImportResult = { status: "added" | "detail" | "exists" | "upgraded"; id: string; date: string; typeKey: string; /** A triathlon's file: how many legs beside this one. */ more?: number };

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

/**
 * A triathlon's file becomes one activity per leg while cycling or swimming is on; the result is then the first leg that changed
 * something and how many more there were. Everything is read before anything is stored, so a file that can't be read leaves nothing.
 */
export function importFit(db: Db, userId: number, bytes: Uint8Array, opts: { fileName: string; name?: string | null }): FitImportResult {
  const { sports } = getSettings(db, userId);
  // With swimrun picked a swimrun's file is one activity; otherwise a file of several sports is one per leg, as before.
  const swimrun = sports.includes("swimrun");
  const legs = sports.length ? fitLegs(bytes, { swimrun }) : [fitSummary(bytes)];
  // The id in the file's name is the whole race's, so no leg may have it.
  const garminId = legs.length > 1 ? null : garminIdFromName(opts.fileName);
  const read = legs.map((s) => {
    const sport = disciplineOf(s.typeKey), startTimeLocal = localStart(db, userId, s);
    const whole = swimrun && isSwimrunType(s.typeKey);
    const wanted = whole || sport === "run" || (sport != null && triSports(sports).includes(sport));
    const hint = whole ? { swimrun: "listed" as const, startLocal: startTimeLocal } : { sport: sport ?? undefined, startLocal: startTimeLocal };
    return { s, startTimeLocal, wanted, detail: wanted ? parseFit(bytes, undefined, { hint }) : null };
  });
  const taken = new Set<string>(); // legs of one file are never each other's copies, however short
  const results = db.transaction(() => read.map((r) => {
    const res = importOne(db, userId, bytes, r, garminId, opts.name, legs.length > 1 ? taken : null);
    taken.add(res.id);
    return res;
  }));
  const changed = results.filter((r) => r.status !== "exists");
  if (changed.some((r) => isRunType(r.typeKey))) refreshDerived(db, userId);
  if (changed.length) ensureBikeEfforts(db, userId, 3000);
  const shown = changed[0] ?? results[0];
  return results.length > 1 ? { ...shown, more: results.length - 1 } : shown;
}

const localStart = (db: Db, userId: number, s: FitSummary) => (s.utcOffsetS != null
  ? new Date(s.startMs + s.utcOffsetS * 1000).toISOString().slice(0, 19).replace("T", " ")
  : localTimeIn(getSettings(db, userId).timezone, s.startMs));

interface ReadLeg { s: FitSummary; startTimeLocal: string; /** Its detail is kept: a run, or a sport that is on. */ wanted: boolean; detail: ProviderDetail | null }

function importOne(db: Db, userId: number, bytes: Uint8Array, { s, startTimeLocal, wanted, detail }: ReadLeg, garminId: string | null, givenName?: string | null, legsTaken: Set<string> | null = null): FitImportResult {
  const date = localDate(startTimeLocal);
  const isRun = isRunType(s.typeKey);

  let existing = legsTaken ? legTwin(db, userId, startTimeLocal, s.typeKey, legsTaken) : startTwin(db, userId, startTimeLocal, s.typeKey);
  if (existing && isManualId(existing.id)) existing = null; // a run logged by hand is taken over below
  const whole = isSwimrunType(s.typeKey) && !!detail && detail.segments !== undefined;
  if (existing && garminId && existing.id.startsWith("fit:")) {
    renameActivity(db, userId, existing.id, garminId); // the same run again, now with its Garmin id
    existing = { ...existing, id: garminId };
  }
  const z = s.zoneSecs;
  const values = {
    userId, typeKey: s.typeKey, startTimeLocal, date,
    distanceM: s.distanceM, durationS: s.durationS, avgHr: s.avgHr, maxHr: s.maxHr, elevationGain: s.elevationGain,
    zone1: z?.[0] ?? null, zone2: z?.[1] ?? null, zone3: z?.[2] ?? null, zone4: z?.[3] ?? null, zone5: z?.[4] ?? null,
    isRun, detailStatus: wanted ? "none" : "na",
  };
  if (existing && fitProduct(bytes) === FIT_PRODUCT.appleExport && keptProduct(db, userId, existing.id) === FIT_PRODUCT.appleShortcut) {
    // The export's copy of a workout Shortcuts sent: same row (notes, shoes and pain stay), fuller numbers and detail.
    db.update(t.activities).set({ ...values, userId }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, existing.id))).run();
    saveDetail(db, userId, existing.id, detail ?? parseFit(bytes), DETAIL_VERSION);
    if (!wanted) db.update(t.activities).set({ detailStatus: "na" }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, existing.id))).run();
    return { status: "upgraded", id: existing.id, date, typeKey: s.typeKey };
  }
  if (existing) {
    const { id, typeKey } = existing, sport = disciplineOf(typeKey);
    if (whole && (existing.detailStatus !== "done" || !isSwimrunType(typeKey))) {
      saveDetail(db, userId, id, detail!, DETAIL_VERSION);
      db.update(t.activities).set({ typeKey: "swimrun" }).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).run();
      return { status: "detail", id, date: existing.date, typeKey: "swimrun" };
    }
    // A ride or a swim from before its detail was kept takes it from the file, as a run without laps does.
    const lacks = existing.detailStatus !== "done" && (existing.isRun || (sport != null && sport === disciplineOf(s.typeKey) && wanted));
    if (!lacks) return { status: "exists", id, date: existing.date, typeKey };
    saveDetail(db, userId, id, sport === disciplineOf(s.typeKey) && detail ? detail : parseFit(bytes, undefined, { hint: { sport: "run", startLocal: startTimeLocal } }), DETAIL_VERSION);
    return { status: "detail", id, date: existing.date, typeKey };
  }

  let id = garminId ?? `fit:${Math.round(s.startMs / 1000)}`;
  const taken = (id: string) => db.select({ typeKey: t.activities.typeKey }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get();
  // A file read leg by leg before swimrun was picked gave its first leg the id the whole would have.
  const first = whole && !garminId ? taken(id) : null;
  if (first && !isSwimrunType(first.typeKey)) id = `${id}-swimrun`;
  if (taken(id)) {
    return { status: "exists", id, date, typeKey: s.typeKey };
  }
  const name = (givenName?.trim() || s.typeKey.replace(/_/g, " ")).slice(0, 200);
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
  if (detail) saveDetail(db, userId, id, detail, DETAIL_VERSION);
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
