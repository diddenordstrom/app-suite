---
title: Fartlek takes triathlon: three sports in the planner, planned by hand
summary: How bike and swim become full sports in Fartlek - bars in time stacked by session, thresholds and zones per sport, one settings page per sport, bricks, block goals per sport - with the data structure, what a run-only runner sees (almost nothing new) and what is still unverified
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek takes triathlon

Item 5 of the [roadmap](fartlek-roadmap.md#build-order), taken from "data foundation" to something a self-coached triathlete can plan and follow in. Mocked and settled 2026-12-22; not built yet.

## Fixed

- **Fartlek doesn't suggest triathlon weeks.** The runner plans them by hand ([what we won't build](fartlek-roadmap.md#what-we-wont-build)). The engine keeps suggesting run weeks.
- **The planner keeps its design.** Triathlon goes into the rows, slots and dialogs that exist ([two sessions a day](fartlek-two-sessions-a-day.md)).
- **Bike and swim are off from the start.** With only running on, every number and suggestion is as before. Three small things show anyway: the row "Fler sporter" in the settings, two runs on a day split into two parts of Home's bar, and the back arrow.

## What the runner sees

- **Colours.** Running keeps its type icons and colours; bike is ochre, swim petrol, gym grey. Checked for colour-blind separation. Blue was dropped: too close to the app's lavender.
- **Amounts.** Bike in time, swim in metres, running in km. The week shows one row per sport: done / so far, and the whole week under it.
- **The planner's week on desktop** puts a day's sessions beside each other in fixed columns; on a phone they stack.
- **Home's bars are time as soon as the week has more than running**, one part per session, the day's first session at the bottom. Filled is done, outlined planned, dashed missed. A run-only week keeps km; two runs on a day are split into two parts.
- **A brick is two ordinary sessions**, the second marked "Direkt efter cykeln". Each part has its own plan and result and can be moved alone.
- **Key sessions** are threshold, intervals and long sessions in any of the three sports, swimming included.
- **Block goal**: hours, hours per sport, run km, or none. A block without the engine says "Planera v. N" where a run block says "Räkna om resten". The phase is a label with an explanation.
- **Settings: one page per sport** with threshold, zones and days, and the whole week in one grid under the training settings. "Puls och tempo" becomes the Running page once more sports are on.
- **Back is an arrow beside the page's title**, without text, on every page that has a way back.

## Data structure

| Part | Decision |
|---|---|
| Planned session | Keep `type: "cross"` + `sport` and add a nullable `effort` (easy, long, threshold, intervals). Everything that reads `threshold` as a run stays right; key sessions read `effort` too |
| Activity | Keep `isRun` and add a sport beside it; ask per question ("has power", "has pace") only where bike and swim need it |
| Thresholds | A `sport` column on the same table, existing rows are running, unique on user + sport + date. Bike: FTP and heart rate. Swim: CSS, heart rate optional |
| Brick | A link from the second session to the first on the same date |
| Steps | Extend `v: 1` with watts, share of FTP, CSS and metres. Stored steps stay valid |
| Blocks | Minutes in total and per sport beside `goalKm` |
| "Din vecka" | A cross day gets a sport, and a day can hold a run and a ride or a swim. Days stored without a sport read as "Annat" |
| Own zones | Per sport |

## Numbers

- **Bike power zones**: 55, 75, 90 and 105 % of FTP. Running's shares (78, 88, 95 and 102 %) would call an easy ride recovery.
- **FTP** from a 20-minute test is the average × 0.95, or typed in. A new threshold holds from its date; earlier sessions keep the old one.
- **CSS** is (400 m time − 200 m time) ÷ 2 per 100 m, or typed in.
- **Without a threshold** the sport's load is worked out from heart rate against the running threshold, as today. Nothing warns.
- **Fitness per sport** counts the sport's own load in full. **The total** counts every sport in full, as a measure of overall fatigue. **Running fitness**, which the engine and Dagsform read, keeps today's factors ([load from other sports](fartlek-load-other-sports.md)): bike and swim count 0.7.

## Before this was built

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

## Build order

1. Full data for bike and swim: power, heart rate, speed and cadence, laps, pool lengths.
2. Thresholds and zones per sport, and load from them.
3. Fitness per sport beside the total, a bike power curve and critical power.
4. The planner, Home, blocks and settings as above, then steps for bike and swim to the watch, and bricks.
5. Activity pages for a ride and a swim, and a race with three sports.

## Three questions

[The test for every new feature](fartlek-roadmap.md#the-test-for-every-new-feature), against the mocks:

1. **It teaches**: time and load stand beside each other per sport, a threshold shows how it was worked out, and a brick says what it is for.
2. **Ignoring it costs nothing**: goals, steps, times of day and thresholds are optional, nothing is moved or rewritten, and a sport that is turned off keeps its sessions.
3. **It works for a runner who never touches it**: bike and swim are off until chosen, and what shows anyway asks for nothing.

## Passed over

- **Load in Home's bars.** It says more about how hard a week was, but nobody plans in it.
- **Typed bike sessions** (`type: "threshold"` for a ride). Every place that reads a type as a run would have to be found and changed.
- **Replacing `isRun` with a sport.** Same reason: large, and nothing a runner notices.
- **A brick as one session with two parts.** Matching, load and results would all need a second way of working.

## Unverified

- Whether bike and swim detail for old activities can be fetched again from Garmin or intervals.icu.
- What the swim data looks like in practice (drills, rests, stroke), and whether open water has a usable pace.
- How intervals.icu takes structured bike and swim sessions, and whether they reach the watch.
- The swim speed bands around CSS, and the swim load formula: to be checked against sources before they are built.
