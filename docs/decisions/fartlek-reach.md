---
title: Fartlek says plainly when a race plan doesn't get the runner ready, and what fits better
summary: A marathon road needs a 30 km week and a 24 km long run, a half a 15 km week and a 12 km long run; a road that falls short, with a growth count that agrees the race is too close, warns with the weeks it would take and offers a later race, a shorter one or run/walk; the plan itself stays as safe as it was
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek says plainly when a race plan doesn't get the runner ready

Settled in a chat on 2026-12-10 (the [engine review](../research/fartlek-engine-review-2026-12.md), item 7). A runner with no history got a 16-week marathon plan peaking at 33 km a week with an 11.5 km longest run, and nothing said the goal was out of reach. The long run climbs on the spike rule's ladder, the engine's strongest injury guard, so the answer is to say it, not to plan faster.

## Decided

- **What a road must reach**: `RACE_PLAN.reach` in [raceplan.ts](../../apps/fartlek/src/shared/raceplan.ts), the same as the [edge matrix](fartlek-edge-matrix.md)'s rules: a marathon a 30 km week and a 24 km long run, a half a 15 km week and a 12 km long run. Bare minimums for finishing, not for a time.
- **When it warns**: the road's projection falls short of either, and a rough growth count (`weeksToReach`: the engine's own steps, +2.5 km a build week under 40 km then the 6 % line, every fourth week lighter, the long run +10 % a week at most, reached by 6 weeks out for a marathon and 4 for a half) agrees that the weeks to the race are too few. Both, because the projection plans long runs carefully and the count is rough; together they warn on all but two roads in the matrix that fall short, and on a few that only just get there (a 28-week marathon from nothing reaches 24.5 km).
- **What it says** (the road on the plan page, `road.reach`): how far the plan gets against what is needed, about how many weeks would do it, and that a later race, a shorter one (a half for a marathon, 10 km for a half) or run/walk fits better. The plan is made as before; nothing is refused.
- **The matrix guards it**: `reachSilent` flags a road that falls short (`longLow`, `peakLow`) without the warning. Two do, the erratic runner's 12-week marathon (22.5 of 24 km), where the count says 12 weeks is just enough.

## Open

- Whether the minimums should depend on a goal time, and whether run/walk should become a plan of its own instead of a suggestion.
- The count is calibrated on the matrix's runners (three run days at low volume); a runner with more days may get there a few weeks sooner than it says.
