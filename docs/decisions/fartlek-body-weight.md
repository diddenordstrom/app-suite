---
title: Fartlek body weight and kcal per run
summary: Weight is a history of weigh-ins (one per day, entered in the Home check-in or Settings); it drives a kcal estimate per run and a weight curve on Utveckling next to blocks and races
type: decision
status: accepted
updated: 2026-12-07
---

# Fartlek body weight and kcal per run

Settled 2026-12-07.

## Decisions

- **Weight is a history, not a setting.** A weigh-in is a row per user and day ([`body_weights`](../../apps/fartlek/src/server/db/schema.ts)); entering a new weight adds a row, entering the same day again replaces it. Entered in the Home check-in (optional field) or Settings → Weight, where the rows can be removed. A day in the future is refused.
- **No other profile data.** Height, age and sex are not stored; they would only feed BMR formulas, which the app does not need.
- **kcal per run, runs only.** About 1 kcal per kg per km ([`shared/kcal.ts`](../../apps/fartlek/src/shared/kcal.ts)), using the newest weigh-in on or before the run (the oldest one for earlier runs). Shown as "≈" on the activity, within roughly ±10 %. Nothing in planning or load uses it. Without a weigh-in nothing is shown.
- **Weight curve** on Utveckling → body, over the same window as the other curves, with blocks and races behind it, to read weight against training phases.
- Weights are training data: Settings → delete data removes them with the rest.

## Passed over

- Other sports: without heart rate or power a kcal figure is a guess; a MET table per sport can come later if it is wanted.
- Calories from the watch: not stored today; if Garmin or intervals.icu delivers them they should win over the estimate.
- A smoothed weight trend: single weigh-ins swing a lot, so a moving average may be worth adding once there is enough data.
- A "what's new" entry: not wanted.
