---
title: Fartlek muscle map: tags from an open dataset, weighted sets, 2D for everyday and 3D after the session
summary: Which muscles each gym exercise trains (free-exercise-db, public domain, plus a few of our own), how a session's sets are counted per muscle, where the 2D and 3D maps go, and the build order
type: decision
status: open
updated: 2026-12-21
---

# Fartlek muscle map

Asked for by the user on 2026-12-21, after a 3D mannequin was mocked: show which muscles a gym session trained, later as graphs and suggestions. The mock is frozen for now; the data comes first. Part of the [gym module](fartlek-gym-module.md).

## Where the tags come from

- **[free-exercise-db](https://github.com/yuhonas/free-exercise-db)** (public domain, the Unlicense): about 900 exercises with primary and secondary muscles. 53 of our 59 exercises use its tags, kept in its own words with the entry's id in [`shared/gymmuscles.ts`](../../apps/fartlek/src/shared/gymmuscles.ts), so they can be checked against the source. Where there is no exact entry the nearest variant is used (single-leg press uses the leg press). Its images are not cleared for reuse and are not used.
- **Tagged by us**, since the source has no entry: Spanish squat, wall sit, step-down, tibialis raise, Copenhagen plank, side plank with leg lift.
- **Split by us:** the source has one shoulder and one abdominal group. Presses count as front (overhead: front and side), raises as side, rows, pulldowns, face pulls and reverse flys as rear; the Pallof press counts as obliques and abs.
- **Passed over:** wger (CC BY-SA, licence per entry: attribution and share-alike) as the source, though it is fine to check against.

## How sets are counted

- **Work sets only.** A set counts 1 for a main muscle and **0.5 for one that helps**. That is how Strava's muscle map counts, and the "fractional" count had the strongest support in [a meta-regression on weekly sets and muscle growth](https://sportrxiv.org/index.php/server/preprint/view/460) (a preprint).
- **Holds and slow knee control count half again.** Our own simplification, in line with "heavy legs" leaving out holds. It undersells a hard hold such as the Copenhagen plank.
- **A fixed scale per session:** helped (above 0), some (from 2), a lot (from 6). Our own limits, chosen so two sessions can be compared. Strava shades relative to the session's most-worked muscle, which makes a gentle session look as hard as a heavy one. A week needs limits of its own.
- **Own exercises** follow the movement pattern the runner described, else the slot they were logged in. One that nobody described is reported as unknown, never guessed.

## Where the maps go

- **3D after the session**, on the done page: it shows what was actually done, and is the wow moment.
- **2D everywhere else**: small before a session, in the history and in the statistics. Drawn from the same model as the 3D, so groups and colours always match.
- **A Garmin gym activity with no logged sets gets no map**, since what it trained is unknown.

## Build order

1. Tags and counting (built 2026-12-21, no UI yet).
2. The 2D map in the history and on the done page.
3. The 3D map on the done page.
4. Weekly sets per muscle, with graphs.
5. Suggestions, as an extension of the gaps the gym tab already offers. Sessions generated from per-muscle recovery stay [passed over](fartlek-gym-module.md#open-questions).

## Three questions

1. **It teaches:** the map says how many sets each muscle got and which exercises they came from.
2. **Ignoring it costs nothing:** a rested muscle is neutral, never shown as something missed.
3. **It works for a runner who never touches it:** it reads the sets already logged and asks for nothing.

## Open questions

- The source counts calves as helping in squats, lunges and leg presses. True to the source for now; before suggestions use the numbers, decide whether calves (and other helpers) should count towards a gap.
- The strongest colour: the mock uses coral, but [coral as signature means "now" and "you"](fartlek-colour-roles.md). Use an effort colour token rather than the signature.
- How running loads the muscles: the mock's numbers for a run are made up, and there is no model yet.
- The 3D body: fibre directions are simplified (front thigh, calves, triceps, shoulders, abs), and there is only a male model.
