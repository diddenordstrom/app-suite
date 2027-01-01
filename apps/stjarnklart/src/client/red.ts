import { useSyncExternalStore } from "react";

/*
 * The red mode. Aiming turns it on, and then it stays, through a reload too, until it is turned off by hand: an app
 * that goes back to its ordinary colours by itself is a torch in the face of someone who has waited for the dark.
 * index.html reads the same key before anything is drawn.
 */
const KEY = "red";
const ears = new Set<() => void>();
export const isRed = () => document.documentElement.dataset.look === "red";
export function setRed(on: boolean) {
  if (on) document.documentElement.dataset.look = "red"; else delete document.documentElement.dataset.look;
  try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* blocked: it lasts until a reload */ }
  ears.forEach((f) => f());
}
export const useRed = () => useSyncExternalStore((f) => { ears.add(f); return () => ears.delete(f); }, isRed);
