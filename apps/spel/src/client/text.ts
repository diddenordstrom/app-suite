import { lang, t, tn } from "./i18n";

export const film = (f: { sv: string; en: string }) => (lang === "sv" ? f.sv : f.en);
/** "Maja, Elias och Sam" */
export const names = (list: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(list);
export const won = (list: string[]) => tn("over.won", list.length, { names: names(list) });
export const host = location.host;
export const joinUrl = (code: string) => `${location.origin}/${code}`;
export const track = (id: string) => `https://open.spotify.com/track/${id}`;
/** On a computer Spotify opens beside the game. On a phone a new tab would only be left behind, empty. */
export const tab = () => (matchMedia("(pointer: coarse)").matches ? undefined : "_blank");
export const slotLabel = (years: number[], i: number) => (i === 0 ? t("place.before", { year: years[0] }) : i === years.length ? t("place.after", { year: years[i - 1] }) : t("place.between", { a: years[i - 1], b: years[i] }));
