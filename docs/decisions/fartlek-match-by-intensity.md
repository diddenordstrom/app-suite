---
title: Fartlek: which run fills which session
summary: Matching planned and done goes by size, then the nearest day when a run is within 1 km of the plan; an easy run never fills a threshold or interval session
type: decision
status: accepted
updated: 2026-12-22
---

# An easy run never fills a threshold session

## Why

`matchWeek` ([`shared/matching.ts`](../../apps/fartlek/src/shared/matching.ts)) paired the runs left over after the threshold step with the remaining run sessions by smallest size gap, and a threshold session planned in minutes counts at about 6 min/km. A fully easy 5.1 km run in 36:54 was 0.85 km from a 42 min threshold session and 1.1 km from a 4 km easy run, so it filled the threshold session. Size alone says nothing about what kind of session it was.

## Decided

- A run that counts as easy (`countsAsEasy`: 80 % or more of the time in zones 1–2, the same score as the Easy badge) never takes a `threshold` or `intervals` session in the by-size step. A threshold session needs tempo effort or more.
- Zones are the user's own from the stream when there is one, else the watch's (`zonesOf`, passed from `summarizeWeek`). Without zones nothing is ruled out, as before.
- A run named like threshold or flagged as one (`looksLikeThreshold`) still takes those sessions first, whatever its zones: the runner's own word wins over heart rate.
- An easy run left over with only a threshold session to fit stays unmatched and shows as an extra. It is not forced onto a session it did not do.

## The day decides between sessions of about the same size

Added 2026-12-22. The date only broke exact ties, so a 7.2 km run on the day of a 7.0 km session filled the next day's 7.1 km one: the wrong day was ticked off and today's session still looked undone.

- **Up to 1 km off counts as the planned size.** Among those sessions the nearest day wins, then the smallest gap. Beyond that, size still goes first, so a long run done on another day fills the long run.
- **Threshold sessions follow the same rule.** They were filled longest first, which gave a single 9.6 km run to a planned 10.8 instead of a 9.5.

## Passed over

- Same day always wins: moving the long run to a day with a short run planned would tick off the short one.

- Matching by pace against the threshold band: needs the threshold history and is noisy on hills and in heat; zones are already on the activity.
- Blocking easy runs from every key session: `long` stays open to an easy run, since a long run is easy by design.
