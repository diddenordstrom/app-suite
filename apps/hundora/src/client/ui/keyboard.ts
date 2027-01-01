/**
 * The phone's keyboard, put away in order. When a field with focus is taken off the page, or the page is changed while the
 * keyboard is still up, iOS can go on counting its height: the menu then hangs mid-screen, as far up as the keyboard was
 * tall, and scrolling doesn't bring it down. So: blur, wait until the keyboard is gone, and only then take the field away.
 */
const FIELD = "input, textarea, [contenteditable]";
/** The least a keyboard takes; less is a toolbar. */
const LEAST = 120;
const MOST_WAIT = 600;

const up = (view: VisualViewport) => window.innerHeight - view.height * view.scale > LEAST;

/** Resolves when the keyboard has gone, at once if there is none, and in any case after a moment. */
export function keyboardGone(): Promise<void> {
  const view = window.visualViewport;
  if (!view || !up(view)) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); view.removeEventListener("resize", look); resolve(); };
    const look = () => { if (!up(view)) done(); };
    const timer = setTimeout(done, MOST_WAIT);
    view.addEventListener("resize", look);
  });
}

export function closeKeyboard(): Promise<void> {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.matches(FIELD)) field.blur();
  return keyboardGone();
}
