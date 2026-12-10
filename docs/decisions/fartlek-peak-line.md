---
title: Fartlek's race plan climbs one steady line to its peak, and a lighter week no longer lowers the next week's cap
summary: In a race plan each build week aims 6 % over the last build week across lighter weeks and blocks; a lone lighter week counts at the level before it in the growth caps; race-plan build weeks are judged on form at the end of the week with a floor of −40 %; a half's long run is at most 24 km and the lighter week before the taper takes its long run down with the week
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek's race plan climbs one steady line to its peak

Settled in a chat on 2026-12-10 after the edge-case matrix (`npm run edge -w apps/fartlek`, 264 simulated roads from no history to 130 km a week, a half and a marathon 8–40 weeks out). The roads were flat block after block: a 40 km runner reached 49.5 km in 16 weeks toward a marathon, where Runna's sample plan goes from 35 to 66 km. It changes [marathon weekly growth](fartlek-marathon-weekly-growth.md), the form floor of [form relative to fitness](fartlek-form-relative.md) for race plans, and the long run of [peak week](fartlek-peak-week.md).

## Decided

- **One line to the peak.** In a race plan (a marathon or half with a plan) each build week aims `TUNE.ramp.week` (6 %) over the last build week, planned or run, across lighter weeks and blocks: a block starts where the last one's line ended, not back at its anchor. Outside a race plan the block's ramp (`TUNE.ramp.from` → `to`) is as before. A marathon's week may still go above the line to carry a long-run target. `volumes` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts); the projection uses the same code.
- **A lighter week doesn't lower the cap of the week after it.** In the growth caps (`weekCap`, `weekCapWith`, `marathonWeekCap`) a lone week under 85 % of the week before it, the last one or one the next week climbs back from, counts at the level before it (`liftLighter` in [nextweek.ts](../../apps/fartlek/src/shared/nextweek.ts)). Several low weeks in a row are a new level, and a week of 0 is a break.
- **Race-plan build weeks are judged at the end of the week, at −40 %.** A block's verdict and the "too hard" test read form at the end of each week, not its lowest day (the dip after a long run is expected), and a race plan's floor is `RACE_PLAN.buildFloor` (−40 %); elsewhere `COACH.floor` (−30 %) holds. A steady climb of 6–8 % a build week with lighter weeks between sits at about −30 to −35 % at the end of a week under a 42-day fitness and 7-day fatigue, so −30 % stopped any climb.
- **A half's long run is at most 24 km** (`RACE_PLAN.halfLongMaxKm`); the marathon keeps `NEXT.longCeiling`. The seed carries the plan race's kind (`raceKind`).
- **The lighter week before the taper takes its long run down with the week**: at the share of the week before that the week keeps (`beforeTaper`, 90 %, at most), so a week stepped down to 75 % for the taper entry has its long run at 75 % of the longest.

## Effect, in the matrix

- 40 km/week, marathon in 16 weeks: peak 49.5 → 61 km, longest run 24.5 → 30 km. 60 km/week: 76.5 → 86 km. 40 km/week, half in 12: 47 → 54 km, long run 21 km.
- The golden projection (45 km/week, 16 weeks): peak 64.5 → 79.5 km, close to Runna's +88 % in 16 weeks.
- Long runs over half the week: 105 → 43 roads; half long runs over 24 km: gone. Flagged roads 228 → 193 of 264. Race-day form stayed in its window.

## Open

- **Tolerance from a single high week** (the "spike" and "erratic" runners): still planned from the spike, with form past −40 %. Next: tolerance from a robust measure, such as the median or second highest of 6–8 weeks.
- **High volume (60–130 km/week) plateaus**: likely the sessions (easy runs at most half the long run, the long run's ceiling) cap the week. Next: size easy runs from the week, and use doubles.
- **Beginners** get plans that don't reach the race (a marathon from nothing in 16 weeks): a feasibility check per distance should say so and offer a later race, a shorter one or run/walk.
- Whether 6 % a build week and −40 % are the right numbers; both are easy to move (6 % in developer settings).
