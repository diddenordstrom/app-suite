/** Days are YYYY-MM-DD strings, counted in UTC so that summer time moves nothing. */
const at = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(at(v).getTime()) && iso(at(v)) === v;
export function addDays(day: string, n: number): string { const d = at(day); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
export const mondayOf = (day: string): string => addDays(day, -((at(day).getUTCDay() + 6) % 7));
export const sundayOf = (day: string): string => addDays(day, -at(day).getUTCDay());
/** 0 = Sunday. */
export const weekday = (day: string): number => at(day).getUTCDay();
export const daysBetween = (from: string, to: string): number => Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000);
export const weekDays = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
/** Friday to Sunday: when there is time for what is tagged helg. */
export const isWeekend = (day: string): boolean => [5, 6, 0].includes(at(day).getUTCDay());
/** ISO week: the one its Thursday is in. */
export function weekNumber(day: string): number {
  const thursday = addDays(mondayOf(day), 3);
  return Math.floor((at(thursday).getTime() - at(`${thursday.slice(0, 4)}-01-01`).getTime()) / 86_400_000 / 7) + 1;
}
/** Today where the clock is `timeZone`; the phone's own when left out. */
export const today = (now = new Date(), timeZone?: string): string => new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
