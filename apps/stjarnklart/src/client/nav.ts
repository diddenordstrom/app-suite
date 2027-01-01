import { useSyncExternalStore } from "react";
import { itemOf } from "@/shared/items";

/** Where one is, in the address, so that the back gesture works and a notification can open a thing (`/?sak=Jupiter`). */
export type Tab = "sky" | "tonight" | "all" | "settings" | "events";
export interface Where { tab: Tab; item: string | null }
const TABS: Record<string, Tab> = { himlen: "sky", samlingen: "all", installningar: "settings", framover: "events" };
const read = (): Where => { const q = new URLSearchParams(location.search), item = q.get("sak"); return { tab: TABS[q.get("flik") ?? ""] ?? "tonight", item: itemOf(item) ? item : null }; };
let here = read();
const ears = new Set<() => void>();
const tell = () => { here = read(); ears.forEach((f) => f()); };
addEventListener("popstate", tell);
export function go(to: Partial<Where>) {
  const tab = to.tab ?? here.tab, q = new URLSearchParams(), flik = Object.keys(TABS).find((k) => TABS[k] === tab);
  if (flik) q.set("flik", flik);
  if (to.item) q.set("sak", to.item);
  const url = q.size ? `/?${q}` : "/";
  if (url !== location.pathname + location.search) history.pushState(null, "", url);
  tell();
}
export const SPOTS_ID = "stallen";
/** Straight to the places to go to, which are a part of the settings. */
export function goSpots() {
  go({ tab: "settings", item: null });
  requestAnimationFrame(() => document.getElementById(SPOTS_ID)?.scrollIntoView());
}
export const FEED_ID = "prenumerera";
/** Straight to where one subscribes to the calendar. */
export function goFeed() {
  go({ tab: "events", item: null });
  // After the page has been put at its top.
  setTimeout(() => document.getElementById(FEED_ID)?.scrollIntoView({ block: "center" }), 60);
}
export const useWhere = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, () => here);
