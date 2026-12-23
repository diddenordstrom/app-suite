import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { noteStep } from "./trail";

/** Scroll offset per path, so Back lands where the page was left (cached pages render at full height at once). */
const offsets = new Map<string, number>();

/**
 * Scroll on page changes: a new page (a tab, a link) starts at the top; Back or Forward returns to
 * where that page was. Only the path counts, so switching a view inside a page (?view=) keeps the spot.
 */
export function ScrollMemory() {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  useLayoutEffect(() => noteStep(pathname, type === "PUSH"), [pathname, key, type]);
  const current = useRef(pathname);
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const save = () => offsets.set(current.current, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);
  useLayoutEffect(() => {
    if (current.current === pathname) return;
    current.current = pathname;
    window.scrollTo(0, type === "POP" ? offsets.get(pathname) ?? 0 : 0);
  }, [pathname, type]);
  return null;
}
