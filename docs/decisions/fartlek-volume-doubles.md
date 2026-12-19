---
title: Fartlek carries high volume with run-day doubles, caps the long run's share by run days, and stops the race plan's line over the proven peak
summary: A new doubles mode "runs" puts a short easy second run (8 km) on run days when the week doesn't fit; the long run is at most 45/40/35 % of a week of 30 km+ on 3/4/5+ run days (40 % in a marathon plan's build week, 50 % on a long-run target or before the taper); a race plan's line stops 20 % over the proven peak at the plan's start, or 30 km less a tenth of it, whichever is more
type: decision
status: accepted
updated: 2026-12-19
---

# Fartlek carries high volume with run-day doubles, and caps the long run and the line

Settled in a chat on 2026-12-10, after the [edge-case matrix](fartlek-edge-matrix.md) showed 80–130 km runners stuck under their own level: every easy run at its most (about 15 km) beside a 32 km long run, with form to spare, and doubles only after gym or cross-training. It follows [the peak line](fartlek-peak-line.md).

## Decided

- **Run-day doubles.** A fourth doubles setting, "runs" ("Även ett andra lugnt pass på löpdagar (hög volym)"): when the run days can't carry the week, a short easy second run (`DOUBLE.runKm`, 8 km) goes on a run day, after the gym and cross-training days, never on the long run's day or the day before, and as before only in build weeks. "gym" and "all" are as they were. How high-volume plans do it: 9–13 sessions on 6–7 days, the doubles short and easy; the Norwegian model adds two double-threshold days.
- **The long run's share by run days.** From a 30 km week (`LONG_DAY_SHARE.fromKm`) the long run is at most 45 % of the week on three run days, 40 % on four and 35 % on five or more (*changed 2026-12-19:* on five or more, 40 % up to 45 km falling to 35 % at 55 km, see [the shakeout](fartlek-shakeout.md)); a marathon plan's build week keeps its 40 % (`RACE_PLAN.marathonLongShare`), and a week on the long-run track or right before the taper may give it half (`LONG_DAY_SHARE.key`). The long run now shrinks with a lower week instead of holding a longest run from a bigger one. Under 30 km the long-run ladder holds it. Daniels' rule of thumb is about 25 % or 2.5 hours; Higdon's novice plans run about 40–45 % on three days.
- **The line's top.** *(Changed 2026-12-19: run weeks may raise it, and the line climbs to it planned back from the race, see [the backward line](fartlek-backward-line.md).)* A race plan's line ([peak line](fartlek-peak-line.md)) stops `RACE_PLAN.lineTop` over the proven peak week when the plan started (`seed.planPeakKm`, so it doesn't climb as the plan is run): 20 % of it, or 30 km less a tenth of it, whichever is more (40 km → 66, 45 → 70.5, 100 → 120, 130 → 156). Without it, doubles let a 100 km runner climb to 160 km. The golden 16-week projection from 45 km now peaks at 70.5 km (79.5 with no top).

## Effect, in the matrix

- The 130 km runner with run-day doubles reaches about 156 km where it stayed at 117–120; the 100 km runner 123 km. Long runs over half the week: 43 → 41 roads; "no progression" 96 → 93.
- **Baseline loosened on purpose** (same commit): 16 roads of the 100 and 130 km runners got "race-day form" (over 25, because `COACH.race` is in points, 5–20, and a runner with fitness near 100 can't land there), 3 got "peak high" (over 160 km, the half 28–40 weeks out, whose weeks before the plan's window aren't on the line), 2 "no progression" (40 km to a marathon 40 weeks out: the line reaches its top and holds), 2 "longest run short" (the erratic runner's long run now follows its lower weeks).

## Open

- **Race-day form in points.** `COACH.race` (5–20) should be a share of fitness, as the form floors are; then the high-volume taper lands.
- **The "no progression" flag** counts a plan that reaches its top and holds as flat; it should look for a plateau below the top.
- A medium-long midweek run (18–25 km, Pfitzinger) and double threshold days (the Norwegian model) as session shapes for high volume.
