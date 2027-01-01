import type { Item } from "@/shared/items";
import { textOf } from "@/shared/texts";
import { local } from "@/shared/night";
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
