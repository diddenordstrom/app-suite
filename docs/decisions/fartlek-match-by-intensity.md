---
title: Fartlek: an easy run never fills a threshold session
summary: Why matching planned and done also reads intensity, and what counts as too easy to fill a threshold or interval session
type: decision
status: accepted
updated: 2026-12-15
---

# An easy run never fills a threshold session

## Why

`matchWeek` ([`shared/matching.ts`](../../apps/fartlek/src/shared/matching.ts)) paired the runs left over after the threshold step with the remaining run sessions by smallest size gap, and a threshold session planned in minutes counts at about 6 min/km. A fully easy 5.1 km run in 36:54 was 0.85 km from a 42 min threshold session and 1.1 km from a 4 km easy run, so it filled the threshold session. Size alone says nothing about what kind of session it was.

## Decided

- A run that counts as easy (`countsAsEasy`: 80 % or more of the time in zones 1–2, the same score as the Easy badge) never takes a `threshold` or `intervals` session in the by-size step. A threshold session needs tempo effort or more.
- Zones are the user's own from the stream when there is one, else the watch's (`zonesOf`, passed from `summarizeWeek`). Without zones nothing is ruled out, as before.
- A run named like threshold or flagged as one (`looksLikeThreshold`) still takes those sessions first, whatever its zones: the runner's own word wins over heart rate.
- An easy run left over with only a threshold session to fit stays unmatched and shows as an extra. It is not forced onto a session it did not do.

## Passed over

- Matching by pace against the threshold band: needs the threshold history and is noisy on hills and in heat; zones are already on the activity.
- Blocking easy runs from every key session: `long` stays open to an easy run, since a long run is easy by design.
