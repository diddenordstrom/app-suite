/**
 * Motion between screens, with the View Transitions API (docs/decisions/fartlek-transitions.md).
 * Where the browser has no view transitions, or the user asks for reduced motion, every change
 * simply happens at once. The animations themselves are in index.css.
 */
import { useContext, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link, matchPath, UNSAFE_ViewTransitionContext, type LinkProps } from "react-router-dom";
import { pendingFetches } from "./cache";

/** Whether an in-page change should animate: the API is there and motion is welcome. */
export function canAnimate(): boolean {
  return typeof document !== "undefined" && typeof document.startViewTransition === "function"
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The longest an in-page transition holds the old frame while the new data loads; after that it slides to what it has. */
const WAIT_MS = 450;
let slides = 0;

/**
 * Step through time (a week, a month, a period): the parts marked `data-slide` slide out and the
 * new ones in from the side of travel ("next" comes in from the right). The old frame stays up
 * while the new data loads (briefly), so the slide never shows a skeleton.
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
  // While it runs, the page under the animation is not hit (a tap lands on <html>), so a quick second ›
  // would be lost: end the slide at once and hand the tap to what is under it.
  const forward = (e: MouseEvent) => {
    if (e.target !== root) return;
    vt.skipTransition();
    let el = document.elementFromPoint(e.clientX, e.clientY);
    while (el && !(el instanceof HTMLElement)) el = el.parentElement; // an icon's <path> → its button
    if (el && el !== root) { e.stopPropagation(); el.click(); }
  };
  root.addEventListener("click", forward, true);
  void vt.finished.finally(() => {
    root.removeEventListener("click", forward, true);
    if (n === slides) delete root.dataset.slide;
  });
}

/** The path of an activity's page. */
export const activityPath = (id: string) => `/activities/${encodeURIComponent(id)}`;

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
