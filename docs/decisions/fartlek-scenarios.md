---
title: Fartlek compares plan scenarios side by side before the runner commits
summary: The simulator, run from the runner's own history, plays variants of the road (run days, start week, peak cap, rhythm, absence) to the race and shows them as columns; the goal time is a row (prediction against goal), not a knob, because it doesn't change the volume
type: decision
status: accepted
updated: 2026-12-06
---

# Fartlek's scenario comparison

Chosen on 2026-12-03, with the [life calendar](fartlek-life-calendar.md), as what makes planning a marathon block in Fartlek better than buying a plan: a runner sits down and asks "4 or 5 run days?", "start now or in four weeks?", "what does the holiday cost?". A bought plan can't answer; Fartlek's [simulator](fartlek-simulator.md) already plays the whole road through the real engine. The server side was built on 2026-12-03 (step 2 after the life calendar's engine), the view on 2026-12-04.

## Decisions

- **The real engine, not a projection.** A 16-week simulation takes about 2 s (measured 2026-12-03), so three or four variants take under 10 s run one after another. The skeleton alone would be instant but has no sessions or form.
- **From the runner's own data.** The simulator starts from a runner in JSON. A function builds `SimInput` from the user: run km of the last 26 weeks, run days, long-run day, gym and cross days, doubles, threshold, the race and its peak cap (`races.peak_km`), absence periods. A scenario is that input plus one change.
- **What a column can change:** run days, start week (weeks to the race), the peak-week cap, the rhythm where no race decides it, gym and doubles, absence periods.
- **The goal time is a row, not a knob.** The engine ties volume to proven load and form, not to the goal; the goal only sets the race-pace sessions' pace (`racePace`). "3:30 or 3:45" would show two near-identical columns. Instead each column shows the prediction against the goal.
- **Prediction per column** from the volume-based models: Tanda (mean weekly km and mean pace over the last 8 weeks) and Vickers (weekly km), shown as a range and named as volume-based. The critical-speed model is left out: the simulation never changes CS.
- **Read differences, not absolutes.** Simulated form runs deeper than real form (see the simulator's caveat); every column shares the bias, so the comparison holds where the numbers alone don't. The view says so.
- **Rows:** total km, peak week, longest long run, runs of 30 km or more, long-run track targets missed (`trackShort`), lighter weeks, race-day form, prediction against goal, what the planner would have asked; a small km-per-week chart per column.
- **"Välj det här"** saves the settings (run days, cap, start, absence), never the simulated sessions: they are made one block at a time anyway, so a scenario promises the road, not the workouts.
- **Where:** a "Jämför scenarier" link on the race road.

## What is built (server, 2026-12-03)

- **The runner's input:** `simInputFromUser` in [`server/compare.ts`](../../apps/fartlek/src/server/compare.ts), start = the next Monday: run km per week of the last 26 weeks (from the first week with a run), run days (`runDaysOf`), long-run day, gym and other-sport days, doubles, max heart rate, the latest threshold, the race (`raceId` or the next A race: weeks out, distance, goal, weekday, peak cap, and the race-pace answer when it was "goal"), and the absence periods that touch the road. The simulator's race now takes `peakKm`, sent to the race API as `races.peak_km`. Without a race the road is 16 weeks.
- **Changes:** `ScenarioChange` and `applyChange` in [`shared/compare.ts`](../../apps/fartlek/src/shared/compare.ts): run days and long-run day, `startLater` (weeks), peak cap (a number, or null for none), rhythm, gym days, doubles, absence added (`awayAdd`) and removed (`awayRemove`, by id). Every field is optional, so one column can combine several (5 days and no gym).
- **Summary per column** (`summarizeScenario`): weeks, total km, peak week, longest long run, long runs of 30 km or more, the track's missed targets, lighter weeks, race-day form, the planner's notes, km per week, and the prediction. The simulator's weeks now carry `runSecs`, the planned time of their runs, so the mean planned pace is known.
- **`POST /api/scenarios`** `{ raceId?, changes }`: at most 4 changes, the baseline always column 0; every column goes through the simulator's own input check before anything runs (a change that starts after the race is a 400 naming the change). Answers `{ start, input, race, columns: [{ change, summary }] }`; reads the runner's data and writes nothing.

Decisions taken while building:

- **The current week counts what is still planned in it.** History is actual km, but the week the comparison is made in is usually half run; counted as actual only it reads as a low week and every column starts with a re-entry. The rest of that week's plan is added; earlier weeks are actual only.
- **A later start fills the weeks in between with the mean of the last four weeks**, and the race comes that many weeks closer. The runner keeps training as now until the plan starts; nothing else is known about those weeks.
- **A comparison holds the simulator's lock for all its columns** (shared with `/api/sim`, 429 while busy), so its columns are never interleaved with another run. Five 16-week columns take seconds, so a queue isn't needed yet.
- **The prediction is for a marathon only** (within 2 %, scaled like `predictRace`): Tanda and Vickers are marathon models. Tanda uses the mean weekly km and mean planned pace of the 8 weeks before the race week (history km fill a road shorter than 8 weeks). Vickers needs a Riegel time: it uses the runner's real best efforts of the last 84 days (the simulation never changes them) with the column's weekly km, and is left out without one. `low`/`high` is the range of the two; the goal is returned beside it.
- **Not carried over:** other races on the way (B races and their recovery weeks), blocks and sessions already planned, the developer tuning (the simulator uses the defaults), easy band and zones. The simulated paces come from the threshold, and the made-up runs' mean pace is slower than a real runner's often is, so Tanda tends to read slow: compare columns, not the number.

## The view (built 2026-12-04)

[`client/pages/Compare.tsx`](../../apps/fartlek/src/client/pages/Compare.tsx) at `/plan/compare` (`?race=id`, else the next A race), reached from "Jämför scenarier →" on the race road and the plan's ⋯ menu.

- **"Som nu" plus up to three columns**, each one change: run days (weekday toggles and long-run day), start later (1–8 weeks), peak cap (km, or empty for none), without my absence (removes every period), or one added absence period (from, to, kind). One change per column keeps the difference readable; the API's combined changes are not offered in the view yet.
- **One table**, a column per scenario, with each variant's difference from "Som nu" beside the number, green where it is better and amber where worse (form, total, longest run, 30 km runs, missed targets, prediction); peak week and lighter weeks have no better direction and stay neutral. The km-per-week bars share one scale across columns and a later start leaves its first weeks empty, so the roads line up by date.
- **A row for quality sessions (2026-12-06):** "Veckor med två kvalitetspass" counts the weeks with two or more threshold or undertröskel sessions (`twoQualityWeeks`, read off the simulated weeks' session codes). Why: a runner who compared 4 run days with 5 or 6 saw less total km, a shorter longest run and fewer 30 km runs for the extra days, with nothing in the table saying why. The reason is [the second quality session](fartlek-second-threshold.md): from five run days (and about 56 km a week) the planner adds it, form sits at its floor, and the week's km and the long run give way. The row is neutral (no better direction); it makes the trade visible.
- **"Välj det här"** saves the change: run days to settings, the cap to the race, absence added or removed. A later start has nothing to save; the column says which week to make the first block from instead.

## Open questions

- **Form-guard cliffs in the block search.** Played on a real history (4 → 5 run days), a few points of form decided a block's try: "volume" was over the form limit, "lighter" was taken and its third week came out 6 km lower (37.5 → 31). Small input differences flip a block's choice and the cut is large. Not a bug, but the comparison's totals inherit it; a smoother search (a smaller step down before changing rhythm) is worth a look.
- **The same week reads deeper form with another run-day layout.** A week with identical sessions and km showed form −33 % with four run days and −37 % with five, so the day the sessions land on matters; not traced to its cause yet.

- The prediction for a half (and other distances): Riegel down from the marathon models, or a model of its own?
- Should B races on the way be carried into the simulation (their recovery weeks change the road)?
- Should the developer tuning of an admin apply to their own comparisons (the simulator uses the defaults today)?
