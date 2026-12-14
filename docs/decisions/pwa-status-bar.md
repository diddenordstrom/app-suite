---
title: The status bar in the installed iOS app: trying black-translucent in Fartlek
summary: A solid strip under the status bar (PR #89) did not stop iOS blurring it; Fartlek tries the status bar style black-translucent, so the page draws the area itself; the other apps follow if it works on a phone
type: decision
status: open
updated: 2026-12-14
---

# The status bar in the installed iOS app

Installed on an iPhone, the apps showed a blurred status bar (clock, wifi, battery) over the page.

## Tried

- **A solid strip** (PR #89): `body::before` with the height of `env(safe-area-inset-top)` and `var(--background)` under `display-mode: standalone`, and no `backdrop-filter` on `.app-topbar` ([theme.css](../../packages/ui/src/theme.css)). The blur stayed. The likely reason: with `apple-mobile-web-app-status-bar-style="default"` and `viewport-fit=cover`, iOS lays its own blur above the page, out of reach of CSS.
- **black-translucent, in Fartlek only** (2026-12-11, [index.html](../../apps/fartlek/src/client/index.html)): the page draws under the status bar itself, so the strip and the `env(safe-area-inset-top)` padding are what shows. The strip's colour already matches `theme-color` (`#fbf7f2` light, `#1e1a29` dark, the same values as `--background`), and choosing a theme in the app rewrites `theme-color` ([theme.tsx](../../packages/ui/src/theme.tsx)).

- **More room at the top** (2026-12-14): black-translucent did not stop the blur either. The blurred band reaches a little below the status bar, so in the installed Fartlek app the top bar and a page without one start 0.75rem lower ([index.css](../../apps/fartlek/src/client/index.css)); the other apps follow once it is checked on a phone.

## To check on a phone

- Remove Fartlek from the home screen and add it again: iOS reads the meta tag only when the app is added.
- **Light mode**: black-translucent has meant white status bar text, which would be unreadable on the light background. If iOS 26 still does that, this is not the fix for light mode.
- Reports say iOS 26.1 changed how black-translucent behaves (content no longer drawn behind the status bar), so the result may differ by iOS version.
- If it works in both modes, the other apps get the same meta tag.
