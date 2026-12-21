/**
 * Motion between screens, with the View Transitions API (docs/decisions/fartlek-transitions.md).
 * Where the browser has no view transitions, or the user asks for reduced motion, every change
 * simply happens at once. The animations themselves are in index.css.
 */
import { gymSessionIdOf } from "@/shared/gymlink";
import { useContext, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link, matchPath, UNSAFE_ViewTransitionContext, type LinkProps } from "react-router-dom";
import { pendingFetches } from "./cache";

/** Whether the user asks for reduced motion. */
export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether an in-page change should animate: the API is there and motion is welcome. */
export function canAnimate(): boolean {
  return typeof document !== "undefined" && typeof document.startViewTransition === "function" && !reducedMotion();
}

/** The view transition running now, from any caller (React Router's navigations, `slide()`). */
let running: ViewTransition | null = null;

/**
 * Keep taps that land during a view transition. While one runs, the page under the animation is not
 * hit and a tap lands on <html> (`pointer-events: none` on `::view-transition` does not change that in
 * Chrome), so a tab tapped mid-crossfade or a quick second › would be lost. Every
 * `document.startViewTransition` is watched; such a tap ends the running transition at once and is
 * handed to what is under it (an icon's `<path>` climbs to its link or button). A tap that reaches the
 * real element is left alone, so nothing is clicked twice. Call once at start.
 */
export function keepTapsDuringTransitions() {
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function") return;
  const flagged = document as { keepTaps?: boolean };
  if (flagged.keepTaps) return; // a second call (hot reload) would wrap the wrapper and add a second listener
  flagged.keepTaps = true;
  const start = document.startViewTransition.bind(document) as (arg?: unknown) => ViewTransition;
  // Wrapped once: the original stays callable with whatever arguments the caller passes.
  const root = document.documentElement;
  // The shell's parts (tab bar, top bar, sidebar) carry their `view-transition-name` only while a transition runs (`.vt` in
  // index.css). With a name at rest the fixed tab bar is its own captured layer all the time, and on iOS it came loose from the
  // screen when the page scrolled (docs/decisions/fartlek-transitions.md).
  let live = 0;
  (document as { startViewTransition: unknown }).startViewTransition = (arg?: unknown) => {
    live++;
    root.classList.add("vt");
    let vt: ViewTransition;
    try { vt = start(arg); } catch (e) { if (--live === 0) root.classList.remove("vt"); throw e; }
    running = vt;
    void vt.finished.finally(() => { if (running === vt) running = null; if (--live === 0) root.classList.remove("vt"); }).catch(() => {});
    return vt;
  };
  root.addEventListener("click", (e) => {
    if (!running || e.target !== root) return;
    running.skipTransition();
    running = null;
    let el = document.elementFromPoint(e.clientX, e.clientY);
    while (el && !(el instanceof HTMLElement)) el = el.parentElement;
    if (!el || el === root || el === document.body) return;
    e.stopPropagation();
    // A synthetic click does not focus; a field tapped mid-transition should still take the caret.
    if (el.matches("input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select")) el.focus();
    el.click();
  }, true);
}

/** The longest an in-page transition holds the old frame while the new data loads; after that it slides to what it has. */
const WAIT_MS = 450;
let slides = 0;

/**
 * Step through time (a week, a month, a period): the parts marked `data-slide` slide out and the
 * new ones in from the side of travel ("next" comes in from the right). The old frame stays up
 * while the new data loads (briefly), so the slide never shows a skeleton. A quick second tap ends
 * the slide and goes through (`keepTapsDuringTransitions`).
 */
export function slide(dir: "prev" | "next", update: () => void) {
  if (!canAnimate()) { update(); return; }
  const root = document.documentElement;
  const n = ++slides;
  root.dataset.slide = dir;
  const vt = document.startViewTransition(async () => {
    flushSync(update);
    await Promise.race([pendingFetches(), new Promise((r) => setTimeout(r, WAIT_MS))]);
  });
  void vt.finished.finally(() => { if (n === slides) delete root.dataset.slide; });
}

/** The path of an activity's page; a gym session logged in Fartlek standing in for one (shared/gymlink.ts) opens in the gym history. */
export const activityPath = (id: string) => {
  const gym = gymSessionIdOf(id);
  return gym != null ? `/gym/history?open=${gym}` : `/activities/${encodeURIComponent(id)}`;
};

/** What a link to an activity already knows, so its page can show the header before the data is in. */
export interface ActivityHint { name: string; date: string; typeKey: string }

/**
 * Whether a view transition to or from this activity's page is running: then the element that
 * stands for it (a row's title, the page header) carries the shared name, and only that one, since
 * a name used twice on a page aborts the transition. Safe outside a data router (always false there).
 */
export function useActivityMorph(id: string): boolean {
  const vt = useContext(UNSAFE_ViewTransitionContext);
  if (!vt.isTransitioning) return false;
  const path = activityPath(id);
  return matchPath(path, vt.nextLocation.pathname) != null || matchPath(path, vt.currentLocation.pathname) != null;
}

/** The view-transition name the activity's title morphs under (list row or Plan chip ↔ page header). */
export const MORPH = "activity-title";
export const morphStyle = (on: boolean) => (on ? { viewTransitionName: MORPH } : undefined);

/**
 * A link to an activity's page that morphs into its header. `morph`: this link itself is the shape
 * that morphs (otherwise put <ActivityTitle> inside it).
 */
export function ActivityLink({ id, hint, morph = true, style, ...p }: Omit<LinkProps, "to" | "state"> & { id: string; hint?: ActivityHint; morph?: boolean }) {
  const on = useActivityMorph(id);
  return <Link to={activityPath(id)} state={hint ? { activity: hint } : undefined} viewTransition style={{ ...style, ...(morph ? morphStyle(on) : undefined) }} {...p} />;
}

/** The title inside an <ActivityLink morph={false}>, the part that morphs into the page header. */
export function ActivityTitle({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return <div className={className} style={morphStyle(useActivityMorph(id))}>{children}</div>;
}
