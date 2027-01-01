import { isOurs, type Palette } from "@/shared/palettes";
import type { Route } from "@/shared/places";
import { locale, t } from "./i18n";

export const factsOf = (r: Route) => r.climb === undefined ? t("facts.long", { km: Math.round(r.km).toLocaleString(locale) }) : t("facts", { km: r.km.toLocaleString(locale), climb: r.climb.toLocaleString(locale) });
/** What stands under a title: the way, and how long it is. */
export const underOf = (r: Route) => t("words.under", { route: t(`route.${r.id}`), km: (r.climb === undefined ? Math.round(r.km) : r.km).toLocaleString(locale) });
/** Centimetres as they are said: 50 × 70. */
export const sizeName = (s: { w: number; h: number }) => `${s.w}\u00a0×\u00a0${s.h}`;
export const paletteName = (p: Palette) => t(isOurs(p.id) ? `palette.${p.id}` : "palette.own");
export const paletteNote = (p: Palette) => t(isOurs(p.id) ? `palette.${p.id}.note` : "palette.own.note");
