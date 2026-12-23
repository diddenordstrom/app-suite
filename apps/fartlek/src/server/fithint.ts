import { and, eq } from "drizzle-orm";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { localDate, type ISODate } from "../shared/dates";
import { disciplineOf } from "../shared/sports";
import { isSwimrunType } from "../shared/types";
import type { FitHint } from "./providers/types";

/** What an activity's FIT file is read as (`parseFit`): its sport and start, so a triathlon's file gives each leg its own part. Null for other sports, whose files are read as before. */
export function fitHintOf(db: Db, userId: number, id: string): FitHint | null {
  const a = db.select({ typeKey: t.activities.typeKey, startLocal: t.activities.startTimeLocal }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get();
  const swimrun = a && repo.getSettings(db, userId).sports.includes("swimrun") ? (isSwimrunType(a.typeKey) ? "listed" : a.typeKey === "multi_sport" ? "maybe" : null) : null;
  if (swimrun) return { swimrun, startLocal: a!.startLocal };
  const sport = a ? disciplineOf(a.typeKey) : null;
  return a && sport ? { sport, startLocal: a.startLocal } : null;
}

/** A whole whose legs may be listed beside it: Garmin's multisport race, and a swimrun while it is picked. */
const isWhole = (typeKey: string, sports: string[]) => typeKey === "multi_sport" || (sports.includes("swimrun") && isSwimrunType(typeKey));

/**
 * The stored copy of an activity by its start (`sameStart` in repo.ts), except that a whole triathlon or swimrun and its first leg, which start
 * together, are two activities: neither may take over the other. Only while a sport is on, as only then a file is split into legs.
 */
export function startTwin(db: Db, userId: number, startTimeLocal: string, typeKey: string) {
  const twin = repo.sameStart(db, userId, startTimeLocal);
  if (!twin) return twin;
  const { sports } = repo.getSettings(db, userId), whole = isWhole(typeKey, sports);
  if (isWhole(twin.typeKey, sports) === whole || !sports.length) return twin;
  const day: ISODate = localDate(startTimeLocal);
  const rows = db.select({ id: t.activities.id, typeKey: t.activities.typeKey }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.date, day))).all();
  for (const r of rows) {
    if (isWhole(r.typeKey, sports) !== whole) continue;
    const hit = repo.sameStart(db, userId, startTimeLocal, r.id); // by its id: is this one of those that start here?
    if (hit?.id === r.id) return hit;
  }
  return null;
}

/** The stored copy of one leg of a race recorded as one file: of its sport, the nearest start, and not one another leg of the file already is. */
export function legTwin(db: Db, userId: number, startTimeLocal: string, typeKey: string, taken: Set<string>) {
  const off = (r: { startTimeLocal: string }) => repo.secsBetween(r.startTimeLocal, startTimeLocal);
  return db.select().from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.date, localDate(startTimeLocal)))).all()
    .filter((r) => !taken.has(r.id) && disciplineOf(r.typeKey) === disciplineOf(typeKey) && off(r) <= repo.SAME_START_S)
    .sort((a, b) => off(a) - off(b))[0] ?? null;
}
