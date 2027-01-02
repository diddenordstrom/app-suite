import type { Recipe } from "@/shared/api";
import { isDiet } from "@/shared/diet";
import { today } from "@/shared/week";
import { locale, t } from "./i18n";

const at = (day: string) => new Date(`${day}T00:00:00Z`);
const part = (day: string, o: Intl.DateTimeFormatOptions) => at(day).toLocaleDateString(locale, { timeZone: "UTC", ...o });
/** "12 oktober", with the year when it is another one. */
export const dayMonth = (day: string): string => part(day, { day: "numeric", month: "long", ...(day.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }) });
export const shortWeekday = (day: string): string => { const s = part(day, { weekday: "short" }).replace(".", ""); return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1); };
export const dayName = (day: string): string => part(day, { weekday: "long", day: "numeric", month: "long" });
export const weekdayName = (day: string): string => part(day, { weekday: "long" });
/** "måndag, tisdag och torsdag". */
export const inWords = (words: string[]): string => new Intl.ListFormat(locale, { type: "conjunction" }).format(words);
export const upper = (s: string): string => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);

export const lastText = (last: string): string => (last === today() ? t("recipe.today") : dayMonth(last));
export const level = (r: Pick<Recipe, "difficulty">): string | null => r.difficulty && t(`difficulty.${r.difficulty}`).toLocaleLowerCase(locale);
/** "35 min, senast 12 oktober". */
export const recipeMeta = (r: Recipe, last: string | undefined): string =>
  [r.minutes && minutes(r.minutes), level(r), last ? t("recipe.last", { day: lastText(last) }) : t("recipe.never")].filter(Boolean).join(", ");

/** 27/12. */
export const shortDay = (day: string): string => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;

/** "innehåller fisk": why a dish isn't suggested to a household that doesn't eat that. */
export const unfitText = (what: string): string => t("diet.has", { what: isDiet(what) ? t(`diet.${what}`).toLocaleLowerCase(locale) : what });

/** "45 min", and "5 h 30 min" when it is long. */
export const minutes = (n: number): string => (n < 120 ? t("recipe.minutes", { n }) : [t("recipe.hours", { n: Math.floor(n / 60) }), n % 60 > 0 && t("recipe.minutes", { n: n % 60 })].filter(Boolean).join(" "));
/** A dish without what comes with it, which is enough to know it by. "Pasta" alone is not. */
export const shortTitle = (title: string): string => { const head = title.split(" med ")[0]!; return head.includes(" ") || head.length > 7 ? head : title; };
