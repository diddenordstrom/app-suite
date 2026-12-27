import { useEffect, useMemo, useState } from "react";
import type { Place, Route } from "@/shared/places";
import type { Words } from "@/shared/print";
import { locale, t } from "./i18n";

const key = (p: Place) => `rose:words:2:${p.id}`;
function read(p: Place): Partial<Words> {
  try {
    const had = JSON.parse(sessionStorage.getItem(key(p)) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(had).filter(([k, v]) => ["title", "under", "own"].includes(k) && typeof v === "string"));
  } catch { return {}; }
}

/** The words on a print: the place and the route until something else is written. They stay in this tab and never leave the browser. */
export function useWords(place: Place, route: Route) {
  const [own, setOwn] = useState(() => read(place));
  useEffect(() => { try { sessionStorage.setItem(key(place), JSON.stringify(own)); } catch { /* no storage: they last as long as the page */ } }, [place, own]);
  const words = useMemo<Words>(() => ({ title: place.name, under: t("words.under", { route: t(`route.${route.id}`), km: route.km.toLocaleString(locale) }), own: "", ...own }), [place, route, own]);
  return [words, (k: keyof Words, v: string) => setOwn((w) => ({ ...w, [k]: v }))] as const;
}
