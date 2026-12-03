---
title: Fartlek compares plan scenarios side by side before the runner commits
summary: The simulator, run from the runner's own history, plays variants of the road (run days, start week, peak cap, rhythm, absence) to the race and shows them as columns; the goal time is a row (prediction against goal), not a knob, because it doesn't change the volume
type: decision
status: accepted
updated: 2026-12-03
---

# Fartlek's scenario comparison

Chosen on 2026-12-03, with the [life calendar](fartlek-life-calendar.md), as what makes planning a marathon block in Fartlek better than buying a plan: a runner sits down and asks "4 or 5 run days?", "start now or in four weeks?", "what does the holiday cost?". A bought plan can't answer; Fartlek's [simulator](fartlek-simulator.md) already plays the whole road through the real engine. Not built yet: step 2 after the life calendar's engine.

## Decisions

- **The real engine, not a projection.** A 16-week simulation takes about 2 s (measured 2026-12-03), so three or four variants take under 10 s run one after another. The skeleton alone would be instant but has no sessions or form.
- **From the runner's own data.** The simulator starts from a runner in JSON. A function builds `SimInput` from the user: run km of the last 26 weeks, run days, long-run day, gym and cross days, doubles, threshold, the race and its peak cap (`races.peak_km`), absence periods. A scenario is that input plus one change.
- **What a column can change:** run days, start week (weeks to the race), the peak-week cap, the rhythm where no race decides it, gym and doubles, absence periods.
- **The goal time is a row, not a knob.** The engine ties volume to proven load and form, not to the goal; the goal only sets the race-pace sessions' pace (`racePace`). "3:30 or 3:45" would show two near-identical columns. Instead each column shows the prediction against the goal.
- **Prediction per column** from the volume-based models: Tanda (mean weekly km and mean pace over the last 8 weeks) and Vickers (weekly km), shown as a range and named as volume-based. The critical-speed model is left out: the simulation never changes CS.
- **Read differences, not absolutes.** Simulated form runs deeper than real form (see the simulator's caveat); every column shares the bias, so the comparison holds where the numbers alone don't. The view says so.
- **Rows:** total km, peak week, longest long run, runs of 30 km or more, long-run track targets missed (`trackShort`), lighter weeks, race-day form, prediction against goal, what the planner would have asked; a small km-per-week chart per column.
- **"Välj det här"** saves the settings (run days, cap, start, absence), never the simulated sessions: they are made one block at a time anyway, so a scenario promises the road, not the workouts.
- **Where:** a "Jämför" button on the race road.

## Open questions

- The server runs one simulation at a time; is a queue with progress enough, or should a comparison hold the lock for all its columns?
- Should the developer tuning of an admin apply to their own comparisons (the simulator uses the defaults today)?
