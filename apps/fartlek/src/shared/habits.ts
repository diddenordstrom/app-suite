import { addDays, daysBetween, weekday, type ISODate } from "./dates";

/** `weeks` whole weeks back from yesterday; at least `minWeeks` of them with a run, or there is no habit to read. */
export const HABIT = { weeks: 8, minWeeks: 4, minDays: 2, maxDays: 7 } as const;

/**
 * The days a runner usually runs, from their runs (docs/decisions/fartlek-onboarding.md): as many days as they run in a normal
 * week, on the weekdays they run most, and the long run on the weekday that most often holds the week's longest. 0 = Sunday.
 */
export function habitDays(runs: { date: ISODate; km: number }[], today: ISODate): { runDays: number[]; longRunDay: number } | null {
  const first = addDays(today, -7 * HABIT.weeks);
  const weeks = new Map<number, Map<number, number>>();
  for (const r of runs) {
    if (r.date < first || r.date >= today) continue;
    const i = Math.floor(daysBetween(first, r.date) / 7), days = weeks.get(i) ?? new Map<number, number>();
    days.set(weekday(r.date), (days.get(weekday(r.date)) ?? 0) + r.km);
    weeks.set(i, days);
  }
  if (weeks.size < HABIT.minWeeks) return null;
  const count = Array<number>(7).fill(0), longest = Array<number>(7).fill(0);
  let total = 0;
  for (const days of weeks.values()) {
    total += days.size;
    for (const d of days.keys()) count[d]++;
    longest[[...days].sort((a, b) => b[1] - a[1])[0][0]]++;
  }
  // A week without a run is a break, not a habit of running less.
  const n = Math.min(HABIT.maxDays, Math.max(HABIT.minDays, Math.round(total / weeks.size)));
  const byCount = [0, 1, 2, 3, 4, 5, 6].filter((d) => count[d] > 0).sort((a, b) => count[b] - count[a] || longest[b] - longest[a] || a - b);
  const runDays = byCount.slice(0, n).sort((a, b) => a - b);
  if (runDays.length < HABIT.minDays) return null;
  return { runDays, longRunDay: [...runDays].sort((a, b) => longest[b] - longest[a] || count[b] - count[a])[0] };
}
