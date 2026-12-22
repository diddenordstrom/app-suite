---
title: Fartlek shows the reserve through a run and a heart-rate curve
summary: A run's curves show how much of D′ (or W′) is left at each moment, and Utveckling has the highest average heart rate held per duration beside the threshold setting; how both are worked out and when they stay hidden
type: decision
status: accepted
updated: 2026-12-22
---

# The reserve through a run, and the heart-rate curve

Two measures from intervals.icu that Fartlek lacked, built on what [best efforts](fartlek-best-efforts.md) and [running power](fartlek-pace-power-zones.md) already store.

## The reserve (D′ or W′ balance)

- **What it is.** Critical speed comes with D′, the metres a runner can cover above it before having to ease off (W′ in joules for power). The panel "Reserv" in a run's curves shows the share left at each moment, and one sentence says how low it got and when.
- **The model** (`shared/reserve.ts`) is Skiba's differential W′ balance, used the same way for speed: above critical the reserve is spent one for one, below it comes back exponentially, faster the further below one runs. A pause in the recording counts as standing still. It stops at 0 %.
- **Speed for everyone, power for those who chose it.** Speed is grade-adjusted (`shared/gap.ts`), so hills count for what they cost. Critical power is used when the runner counts load on power and the run has it.
- **As of the run's date**, with the same choice between tests and best efforts as everywhere else (`chooseCs`, `cpOn`).
- **Hidden rather than wrong.** No panel when the automatic estimate is weak (D′ under 100 m, W′ under 5 kJ or r² under 0.9), nor when the reserve never fell below 90 %, which covers easy runs.
- **Spent more than there was?** When the efforts beyond empty add up to more than 5 % of the reserve, the sentence says critical speed is probably faster than the estimate instead of a lowest share.

## The heart-rate curve

- The highest average heart rate held for each duration, from any part of any run (`shared/hrcurve.ts`, table `hr_efforts`), the last 84 days over all time. It is extracted with the best efforts and backfilled from stored files (`EFFORTS_VERSION` 6), never fetched again.
- **It checks the settings.** One quiet sentence when an average over a minute is above the max heart rate setting, or 45 minutes or more were held at least 3 beats over threshold heart rate. Shorter stretches over threshold say nothing: that is what a hard 5 km looks like.
- Values outside 40–230 are left out. The ⓘ says that a wrist sensor can lock on to cadence, so the runner should look at the run before changing a setting.

## Passed over

- **Changing threshold or max heart rate from the curve.** One bad sensor reading would move every zone; it only points at the setting.
- **The reserve as a target during a session.** The estimate isn't good enough to pace on.
- **A panel at 100 % on easy runs.** A flat line teaches nothing.

## Three questions

[The test for every new feature](fartlek-roadmap.md#the-test-for-every-new-feature):

1. **It teaches**: why short rests make the last reps hard, and whether the threshold setting fits what has been held.
2. **Ignoring it costs nothing**: a panel and a card, no red, no notice, and no setting is changed.
3. **It works for a runner who never touches it**: nothing is asked for; without enough data neither shows.
