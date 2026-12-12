---
title: Fartlek's notification after a run: not built, since it would mean polling the source
summary: A Runna-style push when a run comes in ("Bra pass, enligt plan", opening the run) was built and then dropped before merging, because Fartlek only learns of a run by asking Garmin or intervals.icu, and the owner doesn't want the server polling for it
type: decision
status: accepted
updated: 2026-12-12
---

# Notification after a run: not built

Raised on 2026-12-11 after seeing Runna's "Keep it up! Workout completed" on the lock screen: a small push when a run is done, held against the plan ("Tröskel 10.2 km på 52:10, enligt plan", "Lugnt 5.1 av 8 km. Varje pass räknas.", "⚡ Bonuspass!"), opening the run when tapped. It was item 2 of "Next" in [onboarding](fartlek-onboarding.md), the watch half.

## Decision

Not built. A version was written and dropped before merging (branch `claude/lucid-thompson-2m1po1`, first commit), because:

- **Fartlek learns of a run only by asking.** It syncs on a visit and once a morning ([morning notification](fartlek-morning-push.md)); a run synced on a visit comes with the runner already in the app, so a push needs the server to ask the source on its own.
- **Polling was too much.** Every 20 minutes from 05 to 23 is up to 54 requests a day per runner; even only on days with a planned run not yet done, hourly and stopping once it is in, is 5–16. With Garmin already flagging the personal key's token requests from the server ([connections](fartlek-connectors.md)), the owner doesn't want the server asking Garmin on a timer.
- **No push from the sources with the keys Fartlek has.** Garmin sends activity notifications only to apps in its Connect Developer Program; intervals.icu's webhooks are, as far as known (unchecked), for registered OAuth apps, not a personal key.

## Revisit when

- Fartlek gets into Garmin's Connect Developer Program (the Health/Activity API pushes new activities), or registers an OAuth app with intervals.icu and its webhooks can say "a run arrived". Then the push is cheap: no polling, one sync per run.
- Passed over as a stand-in: an iPhone Shortcuts automation ("when Garmin Connect is closed", call Fartlek's sync) is one request per run but iPhone-only, set up by each runner, and misses background syncs.

## Also dropped in the same chat

- **Strava as a source** (the single-athlete limit makes it a source for one runner) and **easy runs only for a beginner's first weeks** (would bore a new runner); see [onboarding](fartlek-onboarding.md).
