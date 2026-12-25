import { locale, t } from "./i18n";

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const midnight = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);
/** "I dag", "I går", "18 dec", with the year once it is another one. */
export function dayLabel(ts: number, now = Date.now()): string {
  const days = Math.round((midnight(now) - midnight(ts)) / 86_400_000);
  if (days <= 0) return t("note.today");
  if (days === 1) return t("note.yesterday");
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear();
  return new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).replace(".", "");
}

/** "3 veckor sen": how long ago, in the largest unit that fits. */
export function agoLabel(days: number): string {
  if (days <= 0) return t("ago.today");
  if (days === 1) return t("ago.yesterday");
  if (days < 14) return t("ago.days", { n: days });
  if (days < 60) return t("ago.weeks", { n: Math.round(days / 7) });
  if (days < 365 * 1.5) return t("ago.months", { n: Math.round(days / 30.4) });
  return t("ago.years", { n: Math.round(days / 365) });
}
export const inDaysLabel = (days: number): string => (days === 1 ? t("in.tomorrow") : t("in.days", { n: days }));
/** A "YYYY-MM-DD" as "14 maj". */
export const dateLabel = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "long" });
export const birthdayLabel = (day: string): string => t("person.born", { date: dateLabel(day) });
/** With its year: "14 juni 2016". */
export const fullDate = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
