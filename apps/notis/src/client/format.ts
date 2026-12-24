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
