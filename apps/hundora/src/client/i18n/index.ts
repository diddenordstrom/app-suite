/** Hundöra's strings on top of the suite's shared ones (@homelab/i18n). `en` is the source of truth for the keys. */
import { createI18n, lang, locale } from "@homelab/i18n";
import type { Person } from "@/shared/api";
import * as core from "./core";
import * as books from "./books";
import * as reading from "./reading";
import * as talk from "./talk";
import * as lists from "./lists";
import * as goal from "./goal";
import * as series from "./series";
import * as more from "./more";
import * as reviews from "./reviews";
import * as listening from "./listening";
import * as stamps from "./stamps";
import * as loans from "./loans";
import * as library from "./library";
import * as diary from "./diary";
import * as draw from "./draw";
import * as statistics from "./statistics";
import * as think from "./think";
import * as today from "./today";

export { lang, locale, setLang, LANGS } from "@homelab/i18n";
export const { t, tn } = createI18n({ en: { ...core.en, ...books.en, ...reading.en, ...talk.en, ...lists.en, ...goal.en, ...series.en, ...more.en, ...reviews.en, ...listening.en, ...stamps.en, ...loans.en, ...library.en, ...diary.en, ...draw.en, ...statistics.en, ...today.en, ...think.en }, sv: { ...core.sv, ...books.sv, ...reading.sv, ...talk.sv, ...lists.sv, ...goal.sv, ...series.sv, ...more.sv, ...reviews.sv, ...listening.sv, ...stamps.sv, ...loans.sv, ...library.sv, ...diary.sv, ...draw.sv, ...statistics.sv, ...today.sv, ...think.sv } });
export type MsgKey = Parameters<typeof t>[0];

const WORDS = {
  sv: ["noll", "en", "två", "tre", "fyra", "fem", "sex", "sju", "åtta", "nio", "tio", "elva", "tolv"],
  en: ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"],
}[lang];
/** Small numbers in words, the way one writes them. */
export const inWords = (n: number) => WORDS[n] ?? String(n);
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What somebody is called: first in a line, and in the middle of one. */
export const nameOf = (p: Person) => (p.gone ? t("person.gone") : p.name);
export const nameIn = (p: Person) => (p.gone ? t("person.goneIn") : p.name);
/** "Ebbas", "Nils", "Ebba's". */
export const owner = (name: string) => (lang === "sv" ? (/[sxz]$/i.test(name) ? name : `${name}s`) : `${name}'s`);

export const list = (names: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
const day = (iso: string) => new Date(`${iso}T12:00:00`);
/** "2027-01" → "januari", with the year when it isn't within the coming twelve months. */
export const month = (m: string) => new Intl.DateTimeFormat(locale, { month: "long" }).format(day(`${m}-15`));
/** A day's month, with its year unless that is this one. */
export const monthOf = (iso: string) => month(iso.slice(0, 7)) + (iso.slice(0, 4) === todayIso().slice(0, 4) ? "" : ` ${iso.slice(0, 4)}`);
export const dayMonth = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(day(iso));
/** "29 dec", where there is no room for more. */
export const shortDay = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(day(iso)).replace(".", "");
/** A day with its year, unless that is this one. */
export const fullDay = (iso: string) => dayMonth(iso) + (iso.slice(0, 4) === todayIso().slice(0, 4) ? "" : ` ${iso.slice(0, 4)}`);
/** As exact as it is known: "3 juni 2025", "juni 2025" or "2025". */
export const knownDay = (iso: string, about: "month" | "year" | null) => (about === "year" ? iso.slice(0, 4) : about === "month" ? `${month(iso.slice(0, 7))} ${iso.slice(0, 4)}` : fullDay(iso));
export const weekday = (iso: string) => upper(new Intl.DateTimeFormat(locale, { weekday: "long" }).format(day(iso)));
/** The reader's own calendar day, as the server writes days. */
export const todayIso = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());
export const decimal = (n: number, digits = 0) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: 1 });
