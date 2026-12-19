---
title: Fartlek's shakeout before the long run, and a fifth run day that no longer cuts the week
summary: On four run days or more the day before the long run gets a short shakeout (about 25 % of the easy km, 20–30 min) and the other easy runs split the rest; the shakeout counts as midweek when form is judged; five run days keep the long run at 40 % of the week under 45 km, falling to 35 % at 55 km
type: decision
status: accepted
updated: 2026-12-19
---

# Fartlek's shakeout before the long run, and a fifth run day that no longer cuts the week

Settled in a chat on 2026-12-19 and built the same day. It changes [the long run's share by run days](fartlek-volume-doubles.md) and adds a rule to how [easy runs are sized](fartlek-run-days.md). Code: `SHAKEOUT` in [`shared/guards.ts`](../../apps/fartlek/src/shared/guards.ts), `buildRuns` in [`shared/distribute.ts`](../../apps/fartlek/src/shared/distribute.ts), `evaluate` in [`shared/nextweek.ts`](../../apps/fartlek/src/shared/nextweek.ts), `LONG_DAY_SHARE` in [`shared/governor.ts`](../../apps/fartlek/src/shared/governor.ts).

## Why

A runner with gym on Monday, other sports on Thursday, threshold on Friday and the long run on Sunday planned a 3:1 block on four run days and then on five, with Saturday added. Five days gave a smaller block: peak week 40.5 → 38.5 km, long run 16 → 13.5 km. Two things did it:

1. **The long run's share fell with the fifth day** (40 % on four days, 35 % on five or more), even at a volume where four days are enough (`TUNE.daysFromKm`: five from 50 km).
2. **The form guard read the same load as heavier.** A block is fitted so each build week ends no deeper than the floor (−30 %), judged at the end of the week. Fatigue is a 7-day average that weighs the last days most, so an easy run on Saturday, next to Friday's threshold and Sunday's long run, read deeper than the same km on a Tuesday. With the same weekly load (≈ 298 against 297), the end-of-week form was −35 % on four days and −37 % on five, and the block was cut about 2 km a week.

The runner also runs at lunch and keeps sessions under about 45 minutes. A plan with two 7–8 km midweek runs doesn't fit that. Three easy runs do, if they aren't the same length: two longer midweek and a short one the day before the long run.

## Decided

- **The shakeout.** On more than three run days (`RECOVERY_RUN.maxDays`; fewer days keep the active recovery run), when the day before the long run is a run day without a quality session, it gets a short easy run. Its size is `SHAKEOUT.share` (25 %) of the week's easy km, between `minMin` (20) and `maxMin` (30) minutes at easy pace and never under `NEXT.easyMinKm`. The other easy runs split the rest evenly. A day before the long run that the volume alone would have left free comes back as the shakeout.
- **When there is none.** Only beside two easy runs or more (a lone easy run stays the week's medium-long run), only if the week still has a day without running, and only if the other easy runs stay between the floor (`easyFloorKm`) and their most (`easyMaxKm`, the long run − 1) and are at least as long as the shakeout. Not in race-phase weeks, whose days the phase sets. Otherwise the week is planned as before.
- **It counts as midweek.** When a week is judged (`evaluate`), the shakeout's load is shared among the week's other easy runs, as if the week were planned without its day. The real day-by-day dip (`low`, `lowPct`) is kept. A week without a shakeout is judged exactly as before, so no other plan moves.
- **The long run's share on five days or more** is 40 % up to a 45 km week, falling in a straight line to 35 % at 55 km (`LONG_DAY_SHARE_FIVE`). Under about 50 km a week needs only four run days, so the fifth spreads the easy km and shouldn't also cut the long run. The long run still grows with the week through the band (45 km → 18 km, 50 → 18.75, 55 → 19.25).
- **The suggestion says so**: the shakeout shows "Uppmjukning: kort, dagen före långpasset" under the session. No strides on it. *(Added 2026-12-19:)* once saved, the plan shows "uppmjukning före långpasset" too, read off the week ([VO2 intervals](fartlek-vo2-intervals.md)).

## Three questions

1. **It teaches:** the short run is labelled with why it is short. Its size is a share of the week's easy km, so the number follows the week.
2. **Ignoring it costs nothing:** it is an easy run like any other, so it can be dragged, lengthened, retyped or removed, and a week without the day is planned as before.
3. **Works without input:** it needs only the run days the runner already has; no new setting.

## Research

- Pfitzinger's plans put a short **recovery run** the day after a hard session or before the long run, and a **medium-long run** midweek (about 60–75 % of the long run) from higher volumes, roughly 70–90 km a week. Daniels varies the easy days' length without naming a midweek run.
- A typical 50 km marathon week in a web summary the user brought: long run 20 km (40 %), a 5 km shakeout (10 %) the day before, easy runs of 7–8 km.

## Proof

The simulator with the run days above (gym Mon, other sports Thu, threshold Fri, long run Sun, runs Tue, Wed, Sat), a steady history at 25, 36 and 46 km, a 3:1 block. Midweek easy runs / Saturday / long run in the peak week:

| Peak week | Before | After |
|---|---|---|
| ~30 km | 5.5 / – / 10 | 5 / – / 11.5 (two easy runs: no shakeout) |
| ~40 km | 6 / 5.9 / 14 | 6 / 4 / 16 |
| ~50 km | 7 / 6.7 / 16.5, peak 47 | 8 / 4.5 / 19, peak 50.5 |

With the history from the original report, four and five run days now give the same block within half a km. Scenarios keep their km; golden roads with a run day before the long run moved (steady-60, high-80, norsk-60, scenarios).

## Passed over

- **Judging every week with its easy runs spread evenly.** Placement-neutral, but weeks with their easy runs early in the week read 2–5 points deeper, beginners' marathon roads shrank (peak 52 → 42 km), and the whole engine's form bands would need tuning again.
- **The lighter of real and spread.** It moved no plan for early weeks, but didn't close the gap for a short late run.
- **A block that never falls back** (a build week never under the one before, by holding the earlier week down). It flattened roads in the edge matrix (knee, misses) and isn't needed once the shakeout counts as midweek.

## Open

- **A time limit per session** (for example, lunch runs at most 45 minutes). At about 50 km the midweek easy runs reach 8 km, about 55 minutes for an easy pace near 7:00/km. That would be an optional setting; a runner who never sets it plans as today.
- **Tune** `SHAKEOUT` (share, minutes) and `LONG_DAY_SHARE_FIVE` with `npm run scenarios -w apps/fartlek` and the edge matrix.
- The stress test's `profile.moreLoad` is unchanged; no new gap.
