/** When a book will be finished, by its reader's own pace and goal. Sums, and no more than that. */
import type { DayGoal } from "./api";

/** How many days from now the last page is read: 0 is today. Null when it is too far off to mean anything. */
export function daysAhead(ahead: { pages: number; perHour: number }, goal: Pick<DayGoal, "minutes" | "days">, readToday: number, weekday: number): number | null {
  if (ahead.perHour <= 0 || goal.minutes <= 0 || !goal.days.length) return null;
  let left = (ahead.pages / ahead.perHour) * 60;
  for (let day = 0; day <= 366; day++) {
    if (goal.days.includes((weekday + day) % 7)) left -= day ? goal.minutes : Math.max(0, goal.minutes - readToday);
    // Half a minute is a rounding, and not another evening.
    if (left <= 0.5) return day;
  }
  return null;
}
