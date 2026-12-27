import type { Route } from "@/shared/places";
import { locale, t } from "./i18n";

export const factsOf = (r: Route) => t("facts", { km: r.km.toLocaleString(locale), climb: r.climb.toLocaleString(locale) });
/** Centimetres as they are said: 50 × 70. */
export const sizeName = (s: { w: number; h: number }) => `${s.w}\u00a0×\u00a0${s.h}`;
