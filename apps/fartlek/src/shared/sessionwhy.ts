import { addDays } from "./dates";
import { plannedKmOf } from "./compliance";
import type { Workout } from "./types";

/**
 * Why a planned session looks as it does, for the plan to say (docs/decisions/fartlek-vo2-intervals.md, fartlek-shakeout.md):
 * read off the week's sessions, so nothing extra is stored and a session the runner planned the same way reads the same.
 * - `vo2`: an intervals session (the engine plans VO2max intervals as one).
 * - `shakeout`: an easy run the day before a long run, shorter than every other easy run of the week (one at least).
 */
export type SessionWhy = "vo2" | "shakeout";

export function sessionWhy(w: Workout, week: Workout[]): SessionWhy | null {
  if (w.status !== "planned") return null;
  if (w.type === "intervals") return "vo2";
  if (w.type !== "easy" || !week.some((x) => x.type === "long" && x.date === addDays(w.date, 1))) return null;
  const others = week.filter((x) => x.type === "easy" && x.id !== w.id).map(plannedKmOf);
  return others.length && others.every((km) => plannedKmOf(w) < km) ? "shakeout" : null;
}
