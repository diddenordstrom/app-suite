import { useEffect } from "react";

/**
 * Keeps `--screen-h` at the height that is really visible. The iPhone's keyboard lies on top of the page without
 * making it smaller, so a button at the bottom of a full-height page would end up behind it.
 */
export function useKeyboard() {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const root = document.documentElement.style;
    const set = () => { root.setProperty("--screen-h", `${v.height}px`); if (v.offsetTop > 0) window.scrollTo(0, 0); };
    set();
    v.addEventListener("resize", set);
    return () => { v.removeEventListener("resize", set); root.removeProperty("--screen-h"); };
  }, []);
}
