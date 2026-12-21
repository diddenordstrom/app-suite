---
title: Fartlek moves between screens with view transitions
summary: Which transitions Fartlek has (tab crossfade, activity title morph, sliding weeks, gliding pill, readiness count-up, press feedback), how they are built, how taps during a transition are kept, and why they stay short and switch off with reduced motion
type: decision
status: accepted
updated: 2026-12-03
---

# Fartlek moves between screens with view transitions

Builds on [instant tab switches](fartlek-instant-tabs.md): pages render at once from the cache, and now the change between them moves a little, the way an installed app does. Short (100–250 ms), ease-out, no bounce, and nothing at all under `prefers-reduced-motion: reduce`.

## What moves, and where

- **A. Tab switch crossfade.** The bottom tabs and the sidebar navigate with `viewTransition` (an `AppShell` prop, so other apps are unchanged). Only the page crossfades (150 ms): the tab bar, top bar and sidebar each have their own `view-transition-name` with no animation and only their live image shown, so they stand still while the tab line glides on. Back and Forward between pages that were reached this way run the same transition.
- **B. Activity title morph.** An activity's title in the Aktiviteter list (and the extra-activity chips and the "open activity" link in Plan) morphs into the activity page's header, and back on Back (200 ms). The shared name `activity-title` is set only on the one element that stands for the activity during a transition (`useActivityMorph` in [transitions.tsx](../../apps/fartlek/src/client/transitions.tsx)), since a name used twice on a page aborts the transition. The link carries the name, date and type in its router state (or the page finds the row in the list cache), so an activity that is not cached yet shows its real header at once, with a skeleton below, and the title still lands in place. The header is the same element before and after the data arrives: replacing it mid-transition makes Chrome skip the animation.
- **C. Sliding weeks.** ← / → and "Idag" in Plan (Vecka and Månad) and ‹ › in Statistik's Period card slide the marked parts (`data-slide`: the date label, the weeks, the cards below) out and in from the side of travel (220 ms, 48 px, the old view gone before the new one shows much). `slide()` sets `data-slide="prev|next"` on `<html>` for the direction (rather than `types` in `startViewTransition`, which Safari only has from 18.2) and holds the old frame while the new period's data loads, at most 450 ms, so the slide never shows a skeleton; cached periods slide at once. "Idag" on the period already shown does not slide.
- **D. Gliding pill.** `Glider` in `@homelab/ui` is one highlight element that moves (transform and width, 200 ms) to the active item of its row. `SegmentedControl` uses it, so every segmented control in every app glides; so do the tab bar's active line (all apps) and Statistik's period presets. Statistik's Period/Utveckling switch remounts with the page, so it takes an `id` and the new one glides on from where the last one stood if that was a moment ago.
- **E. "Idag" count-up.** The readiness score on Home's "Idag" card counts up from 0 and its bar fills left to right with it, in the verdict's colour (600 ms, ease-out), the first time a score shows after the app opens (a card with no score yet does not use it up). Tab returns render from the cache and show the final score at once (a module-level flag in [countup.ts](../../apps/fartlek/src/client/countup.ts); a reload or a reopened app plays it again). The final number holds the width under the counting one, so nothing shifts; screen readers get only the final score (the counting digits are `aria-hidden`, the bar keeps its label).
- **F. Press feedback.** `Button`, `IconButton`, segmented options and tab items in `@homelab/ui` scale slightly while pressed (0.98, smaller items a little more; 100 ms; transform only, so no layout shift; not on disabled buttons). It suits every app, so it lives there. Fartlek's tappable rows, chips and round arrows use a `.press` class from its own `index.css`.

## How

- **Data router.** React Router only runs `viewTransition` navigations (and the Back transition) in a data router, and only for links rendered inside its route tree: a `<Routes>` inside a catch-all route falls back to the plain navigator, which drops the option. So `main.tsx` uses `createBrowserRouter` with the routes from `App.tsx` as children of the app layout (`<Outlet />`). Nothing else changed: no loaders, and scroll stays with [scrollmemory.tsx](../../apps/fartlek/src/client/scrollmemory.tsx).
- **In-page changes** (C) call `document.startViewTransition` with `flushSync` around the state change.
- **Taps during a transition.** While a view transition runs (up to about a quarter second) taps land on `<html>`, not the page (`pointer-events: none` on `::view-transition` does not change that in Chrome), so a tab tapped mid-crossfade or a quick second › was lost. `keepTapsDuringTransitions()` in [transitions.tsx](../../apps/fartlek/src/client/transitions.tsx), called once in `main.tsx` (a second call does nothing), wraps `document.startViewTransition`, so it sees every transition, React Router's navigations and Back/Forward as well as `slide()`. One capture-phase listener on `<html>` ends the running transition on such a tap and clicks the element under the pointer (climbing from an icon's SVG to its link or button). A tap that reaches the real element is not touched, so nothing is clicked twice. Wrapping was picked over `document.activeViewTransition` (too new to rely on) and React Router's `useViewTransitionState` (only per link, and blind to `slide()`).
- **CSS** for all of it is at the end of [index.css](../../apps/fartlek/src/client/index.css).

## Reduced motion

`prefers-reduced-motion: reduce` turns every view-transition animation off (the page swaps at once), `slide()` does not start a transition at all, the readiness score shows its final value and full bar at once, the gliders jump (`motion-reduce:transition-none`), and press feedback is behind `motion-safe` / a `no-preference` query.

## Browser support

Same-document view transitions are in Chrome 111+ and Safari 18+ (iOS 18 home-screen apps included). Where `startViewTransition` is missing, navigations and steps happen at once, as before; the gliding pill and press feedback are plain CSS and work everywhere. Only Chromium was tested; iOS Safari is untested, see Open.

## Passed over

- **Directional slide on tab switches.** A slide between tabs says "next page", which they are not; a crossfade is calmer.
- **`view-transition-name: match-element` / `view-transition-class`.** Would save the explicit names, but Safari has them only from 18.2.
- **A JS animation library.** The browser does the snapshots; the rest is a few lines of CSS.

## Open

- **The tab bar came loose on iOS (gym, 2026-12-21).** In the installed app the tab bar vanished when the gym page was scrolled down and hung mid-screen when scrolled back up. Chromium never shows it. The likely cause is the permanent `view-transition-name` on the fixed tab bar: the shell parts (tab bar, top bar, sidebar) are now named only while a transition runs (`.vt` on `<html>`, set where `document.startViewTransition` is wrapped in `transitions.tsx`). Not confirmed on a device; if it still happens, the next suspects are the tab bar's backdrop blur and the on-screen keyboard.
- **iOS Safari** was not tested on a device: fixed and sticky shell parts during a transition, the backdrop blur of the tab bar while it is its own group, how the morph looks there, and whether a tap during a transition lands on `<html>` there too (the hand-over only acts when it does).
