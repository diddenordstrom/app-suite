---
title: Fartlek triathlon: handoff before mocking
summary: What Fartlek stores and shows for bike and swim today, what triathlon needs, the proposed build order, and what to mock (week view, Home's bars, data structure, blocks, settings) with the questions still open
type: note
status: open
updated: 2026-12-22
---

# Triathlon in Fartlek: handoff before mocking

For the session that mocks and plans it. Nothing here is decided unless it says so. It takes item 5 of the [roadmap](fartlek-roadmap.md#build-order) from "data foundation" to something a self-coached triathlete can plan and follow in.

## Fixed from before

- **Fartlek doesn't suggest triathlon weeks.** The runner plans them by hand ([what we won't build](fartlek-roadmap.md#what-we-wont-build)). The engine keeps suggesting run weeks.
- **Keep the planner's design.** Triathlon goes into the rows, slots and dialogs that exist ([two sessions a day](fartlek-two-sessions-a-day.md)); a runner without bike or swim sees no difference.
- [The three questions](fartlek-roadmap.md#the-test-for-every-new-feature) are answered before the first mock and on every screen.

## Today

| Area | How it works | Where |
|---|---|---|
| Synced rides and swims | Only the summary: time, distance, average heart rate. Detail is marked `na` for everything that isn't a run, so there are no streams, laps, power or pool lengths | `server/sync.ts`, `server/fitimport.ts` |
| Activity page | Zones, curves, best efforts and the rest are behind `isRun` | `server/routes/activities.ts` |
| Load | Heart-rate load against the *running* threshold, times a factor per sport (bike and swim 0.7) towards one shared fitness and fatigue ([load from other sports](fartlek-load-other-sports.md)) | `shared/load.ts` |
| Thresholds | One row per date with pace and heart rate, no sport. Running power is a setting | `thresholds` table, `shared/power.ts` |
| Planned session | `type: "cross"` with a `sport` label, minutes or km, and a slot ([cross sports](fartlek-cross-sports.md)) | `workouts` table |
| Steps | Run only: targets are pace, heart rate and run zones, amounts are km or min | `shared/steps.ts` |
| To the watch | Structured run sessions only, sent as type `Run` ([watch push](fartlek-watch-push.md)) | `server/intervals.ts` |
| Matching | A ride fills a cross session by sport, nearest day; two on one day by start time | `shared/matching.ts` |
| Blocks and weeks | Block goal and week target in run km (a week can also have minutes) | `blocks`, `week_targets` tables |
| Races | One distance and one goal time | `races` table |
| Settings | "Din vecka" has run days, gym days and cross days with minutes, but no sport on a cross day | `shared/types.ts` |

## Proposed build order

Each step is useful without the next.

1. **Full data for bike and swim**: power, heart rate, speed and cadence, laps, pool lengths. First, because history only grows from the day it is stored.
2. **Thresholds and zones per sport**: FTP and bike threshold heart rate, CSS for swimming, and load from them instead of from the running threshold.
3. **Fitness per sport beside the total**, a bike power curve and critical power. `shared/power.ts` and `shared/reserve.ts` (see [the reserve](fartlek-reserve-and-hr-curve.md)) don't assume running.
4. **Sessions with steps for bike and swim** in the planner and to the watch, then bricks.

## To mock

Phone and desktop, light and dark, with a week of about ten sessions, a day with two and a brick.

1. **The planner's week.** Three sports in the rows: icon, colour, what the amount is (min on the bike, metres in the pool, km running), and the week's sum per sport and in total.
2. **"Veckan" on Home.** Today a day's bar is run km only: two runs are added into one bar, gym is a dot under the day and rides and swims don't show at all. Wanted: **the day's bar stacked by session**, so 90 min of cycling and 30 min of running show as two parts of one bar. Km can't be compared between sports, so the bars have to be time (or load) as soon as a week has more than running. To settle in the mock: whether a run-only week keeps km, whether two runs on a day are split too, what the big number says ("7,2 / 14 km" becomes hours, or hours with km per sport under), and how planned, done and missed look in a part of a bar.
3. **The day and the session**: Idag with two or three sessions, the session dialog for bike and swim, and a brick as two linked sessions or one with two parts.
4. **Blocks.** What a block aims at (hours, hours per sport, or km per sport), the week bars split by sport, and what the block's phases mean when the engine doesn't fill them.
5. **Settings.** Which sports, thresholds per sport, and "Din vecka" with a sport on the cross days, kept as one folded row per question. A runner must be able to leave all of it alone.
6. **Activity pages for a ride and a swim**: which curves and tiles, reusing the run page.
7. **A race with three sports**: distances, transitions and goal time per part.

## Data structure to settle

- **`isRun` splits the code in two.** Replace it with a sport and ask per question ("has power", "has pace"), or keep it and add a sport beside it? It decides how large step 1 is.
- **Thresholds**: a sport column on the same table, or a table per sport? Existing rows are running.
- **Planned sessions**: keep `type: "cross"` + `sport`, or let a bike session be threshold, easy or long like a run? The second makes key sessions and colours work, but every place that reads "threshold" as a run has to be checked.
- **Steps**: power, share of FTP, CSS and metres as targets and amounts, with `v: 2` or an extension of `v: 1`.
- **Bricks**: a link between two sessions on a date, or an order within the slot.
- **Sport factors**: whether bike and swim still count 0.7 towards the total when each sport has its own threshold and fitness.

## Unverified

- Whether bike and swim detail for old activities can be fetched again from Garmin or intervals.icu.
- What the swim data looks like in practice (drills, rests, stroke), and whether open water has a usable pace.
- How intervals.icu takes structured bike and swim sessions, and whether they reach the watch.
