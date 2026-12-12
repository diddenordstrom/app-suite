---
title: Fartlek can plan threshold reps in distance (3 x 2 km) as a setting
summary: A setting turns the planner's threshold and undertröskel reps from minutes into rounded distances; the engine still plans and progresses in minutes, and the distance is worked out last, from the runner's threshold pace
type: decision
status: accepted
updated: 2026-12-12
---

# Fartlek can plan threshold reps in distance (3 x 2 km) as a setting

Some runners do threshold as 3 x 1000 m or 3 x 2000 m, not 3 x 8 min. Typing such a session by hand always worked (a step has `km` or `min`). The planner only wrote minutes. Now **Settings → Preferences → "Threshold reps in"** switches the planner to distance; minutes stay the default.

## How

- **The engine is unchanged.** The ladders ([threshold](fartlek-block-progression.md), undertröskel, short reps) and the load stay in minutes. `repsByKm` in `shared/nextweek.ts` converts the finished session's reps last: a rep's minutes at the target's pace (threshold pace, or threshold ÷ `SUB_SHARE`), rounded to 200 m (100 m under 1.2 km), the jog to 200 m. It needs a threshold pace and does nothing without one.
- **Read back by nearest rung.** Rounding makes 3 x 8 min at 4:15 into 3 x 1.8 km, which reads as 7.7 min. `rungIndex` matches a session to a rung with the same reps and minutes within 0.6, so the next rung is still the one after (a test runs every rung at five paces). The callers that read reps (Idag, week review, block plan, the quality card) now pass the threshold pace; before, km reps read as no reps at all.
- **Settings reach the plan through `stepRefs`** (`repsByKm` next to the paces), so the block planner, the week suggestion, "too hard" and key-session fixes all write the same way.

## What it costs

- A rep is up to about 0.5 min longer or shorter than planned (a 200 m rounding at a slow threshold pace), so the km and load of a session move by a few percent. Checked per rung: a session's km stay within 6 % of the timed one.
- Sessions already saved stay as they are; a changed threshold pace changes the distance only for the next suggestion.
- The edge matrix runs with minutes (the default); a block planned by distance is tested to climb the same ladder.

Related: timed sessions keep their km too ([engine review](../research/fartlek-engine-review-2026-12.md), `plannedKmOf`).
