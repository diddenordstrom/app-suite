---
title: "Fartlek numbers: done against the plan so far"
summary: Every number against a plan reads done / planned so far, the whole period under it, and a bar with fill (done), tick (so far) and full width (total); status is an icon only (green check, yellow arrow, never red)
type: decision
status: accepted
updated: 2026-12-15
---

# Fartlek numbers: done against the plan so far

Settled on 2026-12-15 from the Block and Månad mocks. A mid-period "145 / 357 km" read as half the block missed, while the key sessions beside it already read against the plan so far. Two figures side by side measured different things.

## Decided

- **The big figure is done against the plan so far**: "145 / 147 km", "6 / 7".
- **The line under it is the whole period**: "av 357 i blocket", "av 6 i veckan", "av 245 i månaden".
- **The bar shows all three**: fill is done, the tick is the plan so far, the full width the whole period. Week rows use the same bar, with the tick at the week's target.
- **When the period is over**, so far and total are the same and the figure reads "355 / 357".
- **Status is an icon only**: a green check for on the plan once a period is over, a yellow arrow (down or up) once done is more than 10 % off what was due, never red. It is the same language as the done session in the pass sheet ([fartlek-plan-calendar.md](fartlek-plan-calendar.md)).
- **Plan so far** counts a session once its day has passed, or today once it is done, so a morning never reads as behind. A week's km so far is its target scaled by the planned km of its due sessions; a week with a target and no sessions scales by the days gone. Past weeks count whole, future weeks not at all (`shared/compliance.ts`, `shared/blocks.ts`).
- **Positions and limits are not progress**: "vecka 4 av 8", "övning 3 av 6", "2 av 3 drag" and a shoe's "640 av 800 km" keep reading as they do.

## Where it applies

- Block: volume and key sessions as tiles, the weeks as rows (`client/pages/Blocks.tsx`).
- Plan Vecka: sessions and running as tiles. Plan Månad: a verdict, volume and key sessions; on a phone one row a week in place of the calendar (`client/pages/Plan.tsx`).
- Framsteg: the Distance and Plan followed key figures, and the Plan against actual card (distance, sessions, key sessions, long runs), each as a tile; with a comparison the other period reads under it as "done / so far". The server adds the plan so far to the period's plan (`soFar`, `server/routes/stats.ts`, `isDue` in `shared/periodstats.ts`); `client/pages/Stats.tsx`. Runs and time have no plan and stay plain.
- Idag: the Veckan card reads "{done} / {so far} km" with the bar and "av {target} km i veckan" under it; without a plan it keeps "av {average} km" as a plain reference. The month view reads done / so far with the whole month under it (`WeekFigure` in `client/pages/Home.tsx`).
- Comparing two periods on Framsteg shows the other period as text under each figure ("Förra veckan 5 / 6"), not as a "+3 p.e." chip: a chip of percentage points had nothing to stand on once the figure stopped being a percent.
- The shared pieces live in `client/progress.tsx` (`ProgressStat`, `SoFarBar`, `MarkIcon`, `VerdictCard`).
