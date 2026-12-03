---
title: Fartlek tab switches are instant (cached data, steady page frame)
summary: Why Fartlek keeps GET data in a small in-house stale-while-revalidate cache, how it is invalidated, and why page headers and the footer no longer wait for data
type: decision
status: accepted
updated: 2026-12-03
---

# Fartlek tab switches are instant

## Problem

On a phone, every switch between the bottom tabs (Hem, Plan, Aktiviteter, Statistik) went: empty frame, skeleton or spinner, then content, even when coming back to a tab seconds later. Page titles vanished with the content, and the suite link ("En del av didrik.dev") rode up into the empty screen before being pushed down again. The cause: `useApi` kept data in component state, so unmounting a route threw it away, and the Activities list had its own loader.

## Decision

- **Stale-while-revalidate cache** ([cache.ts](../../apps/fartlek/src/client/cache.ts), used by `useApi` and `useCached` in [http.ts](../../apps/fartlek/src/client/http.ts)). Module-level, keyed by API path, about a hundred lines, no dependency. A page seen before renders from the cache on mount and refetches in the background; skeletons and `loading` only on a true first load or an explicit `reload()`. A background refetch that fails (offline) keeps the copy on screen; an unchanged answer keeps the same object so nothing re-renders.
- **Invalidation.** Any successful non-GET through `api()` marks every entry stale, so the next mount refetches instead of trusting a copy from the last two seconds; the page that wrote still calls its own `reload()`. A Garmin sync marks everything stale the same way (pages on screen reload via `useReloadOnSync`). A change of signed-in user, sign-out or the demo clears the cache, and a fetch started for the previous user can no longer write.
- **Not for editors.** Data that seeds an editor or a draft once (the suggested week and block, the re-plan, the gym draft) goes through `useFreshApi`, past the cache: a cached copy there would be edited and written back over newer changes.
- **Activities list** is one cache entry holding everything paged so far; coming back refetches that many rows and keeps them. Scroll: a new page (tab or link) starts at the top, Back returns to where the page was left ([scrollmemory.tsx](../../apps/fartlek/src/client/scrollmemory.tsx)).
- **Steady frame.** Titles and static controls render before the data: Home's date line (from the local date), Plan's view switch and "+ Skapa block", Statistik's Period/Utveckling switch, title and compare switch, Aktiviteter's title and "Gymhistorik". Only the content below waits, under a skeleton.
- **Footer.** In the shared `AppShell`, `<main>` fills the screen height and the suite link sits at its foot, so it never shows mid-screen on an empty page. This applies to every app.

## Passed over

- **TanStack Query / SWR.** Do the job, but a dependency and a new API for every page; the needs here (one user, a handful of GET endpoints, coarse invalidation) fit in a small module.
- **Fine-grained invalidation per endpoint.** Would need a map of which write touches which read; marking all stale costs only a background refetch per mount.
- **Keeping routes mounted (hidden tabs).** Keeps state without a cache, but every tab's effects and tours would keep running, and it fights React Router's `viewTransition`, which the page transitions now use ([fartlek-transitions.md](fartlek-transitions.md)).
