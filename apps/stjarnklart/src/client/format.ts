import type { Item } from "@/shared/items";
import { textOf } from "@/shared/texts";
import { local } from "@/shared/night";
import { ease } from "@/shared/light";
import { lang, locale, type MsgKey, t, tn } from "./i18n";

export const text = (x: Item) => textOf(x.id, lang);
export const clock = (ms: number) => local(ms).time;
/** "20", or "20:45" when it is not on the hour. */
export const roughly = (ms: number) => clock(ms).replace(":00", "");
export const wind = (az: number) => t(`wind.${Math.round(az / 45) % 8}` as MsgKey);
/** The middle of a sentence. */
export const windIn = (az: number) => wind(az).toLocaleLowerCase(locale);
/** Heights in fists at arm's length, about ten degrees each: nobody has a protractor with them. */
export const height = (alt: number) => { const n = Math.max(1, Math.round(alt / 10)); return n > 7 ? t("fists.top") : tn("fists", n); };
const utc = (date: string) => new Date(`${date}T00:00:00Z`);
export const longDate = (date: string) => utc(date).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** "på söndag", "on Sunday". */
export const weekday = (date: string) => `${lang === "sv" ? "på" : "on"} ${utc(date).toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" })}`;
export const monthName = (year: number, month: number, now: string) => utc(`${year}-${String(month).padStart(2, "0")}-01`).toLocaleDateString(locale, { month: "long", ...(year * 12 + month - (Number(now.slice(0, 4)) * 12 + Number(now.slice(5, 7))) > 10 && { year: "numeric" }), timeZone: "UTC" });
/** Names that are ordinary words are written small inside a Swedish sentence. */
export const inside = (name: string) => (name === t("moon") ? name.toLocaleLowerCase(locale) : name);
/** "måndag 18 januari", "Monday 18 January". */
export const dayName = (date: string) => utc(date).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const dayOnly = (date: string) => utc(date).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: "UTC" });
/** How hard it is from here, or in general while the light here is unknown. */
export const easeText = (x: Item, limit: number | null) => { const e = ease(x, limit); return limit === null && e !== "luck" ? t(x.level === 1 ? "ease.town" : "ease.night") : t(`ease.${e}`); };
/** "1,4", "12". */
export const times = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: n < 10 ? 1 : 0 });
/** "Andromedagalaxen, Krubban och 4 till". */
export function names(xs: Item[], most = 3): string {
  const all = xs.slice(0, xs.length > most + 1 ? most : most + 1).map((x) => text(x).name), more = xs.length - all.length;
  if (more) all.push(t("names.more", { n: more }));
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} ${t("names.and")} ${all.at(-1)}` : (all[0] ?? "");
}
