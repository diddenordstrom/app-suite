/**
 * Which page each step of the browser's history is, so the arrow beside a title goes back to the page the runner came from.
 * Known only for steps taken since the app was loaded; before that the arrow leads to the page's parent.
 */
const trail: (string | undefined)[] = [];
const at = (): number | null => { const n = typeof history === "undefined" ? null : (history.state as { idx?: unknown } | null)?.idx; return typeof n === "number" ? n : null; };

/** Note the page shown now. A new step forgets what lay ahead. */
export function noteStep(pathname: string, pushed: boolean) {
  const i = at();
  if (i == null) return;
  trail[i] = pathname;
  if (pushed) trail.length = i + 1;
}

/** How many steps back the last other page is (a view changed inside a page is no page of its own); null when it isn't known. */
export function stepsBack(pathname: string, steps: readonly (string | undefined)[] = trail, now: number | null = at()): number | null {
  if (now == null) return null;
  for (let i = now - 1; i >= 0; i--) {
    if (steps[i] == null) return null;
    if (steps[i] !== pathname) return i - now;
  }
  return null;
}
