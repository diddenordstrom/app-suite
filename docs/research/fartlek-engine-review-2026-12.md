---
title: Fartlek's planning engine after the peak line (review, December 2026)
summary: What the edge-case matrix shows about the block and race-plan engine on 2026-12-10, the causes found in the code, and a ranked list of improvements (deep lighter weeks at low fitness, the 1:1 block where a half's plan window starts, the volume ceiling, gaps in the matrix's own rules, plus the open items already filed)
type: research
updated: 2026-12-10
---

# Fartlek's planning engine after the peak line (review, December 2026)

Asked for on 2026-12-10: an analysis of the engine and what can be improved, starting from the edge-case simulation page. Read on the engine as it stands after [peak line](../decisions/fartlek-peak-line.md), [peak week](../decisions/fartlek-peak-week.md) and the [edge-case matrix](../decisions/fartlek-edge-matrix.md), with `npm run edge -w apps/fartlek` (264 roads, 193 flagged: flat 96, deep 45, longLow 44, longShare 43, longHigh 16, peakLow 14, peakHigh 11, raceForm 2). Nothing here is decided; each item says what a fix would be and how the matrix would show it.

## What works

- **Mid-volume runners are sound.** 20–60 km runners toward a half or marathon 8–20 weeks out: one line up, lighter weeks at 70 %, the taper entered at −10 % or better, race-day form 5–15 %. 40 km/week toward a marathon in 16 weeks peaks at 61 km with a 30 km long run, close to the published plans the [research](marathon-specific-phase.md) compared with.
- **Race-day form lands in its window** on 262 of 264 roads; the two outside are a beginner 8 weeks from a half (−0.6 %).
- **Followed and planned-ahead roads agree** within about 5 %; the gap is the planned threshold sessions read back as time ÷ 6 min/km (`plannedKmOf`), already listed as open.

## New findings

### 1. Lighter weeks go down to 40 % at low fitness

`recover` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts) makes a lighter week lighter, by bisection down to `BLOCK.recover.minShare` (40 %) of the week before, until form at its end is back at −10 % of fitness. Form as a share of fitness is unstable when fitness is small: a 15 km week puts fatigue far above a fitness of a few points. In the matrix, lighter weeks under 60 % of the week before:

| Runner | Lighter weeks | Under 60 % |
|---|---|---|
| No history | 100 | 80 |
| Comeback after four weeks off | 100 | 47 |
| Spike (one 60 km week on 30) | 94 | 40 |
| Erratic (0–60 km) | 96 | 39 |
| Steady 40 | 100 | 7 |
| Steady 60 and up | 352 | 0 |

The road becomes a sawtooth (no history: 29 → 11.5 km; spike: 54 → 23.5 km), which slows the build for exactly the runners who have least time, and the lighter week's long run then passes half the week (the erratic runner's longShare flags). For the spike and erratic runners part of the cause is upstream (finding 6: their build weeks start from the spike), but the no-history and comeback runners have no spike.

Fix: keep `recover`, but don't judge it in % of fitness while fitness is small. Either a floor that depends on fitness (`minShare` 0.4 only from a fitness of about 30, 0.6 under it), or judge a low-fitness runner's lighter week in form points (TSB) instead of %. The matrix would show it as fewer lighter weeks under 60 % and fewer longShare flags for those four runners; add a rule for it (finding 5).

### 2. A half's plan window starts with a 1:1 block

A half gets a race plan 20 weeks out (`RACE_PLAN.windowWeeks.half`). `raceChunks(20)` counts back a 0:2 taper and four 3:1 blocks and leaves two weeks at the front, which become 1:1 (build, lighter). Before the window the ordinary blocks are 3:1, so a half 28 or 40 weeks away gets lighter, build, lighter where the two meet (steady 60: `l61.5 b75.8 l60 b75.8`). That is 40 roads, all halves. The marathon's 40-week window leaves the same two weeks when a plan is made 40 weeks out.

Fix, structural and low-risk: start the window on a block boundary, so that (window − 2) is a multiple of 4 (a half at 18 or 22 weeks; 3 with a careful runner's 2:1 blocks), or let the blocks before the window end where the window's first block starts. The short-horizon 1:1 front block (8, 12 and 16 weeks) is a separate question, already open on [peak week](../decisions/fartlek-peak-week.md): there it is the runner's first week, and a calm runner could take it as two build weeks.

### 3. A hard ceiling on the week, then a long flat road

Every road from 60 km up stops at about the same week whatever the horizon: 60 km on five days at 86.6 km for 30 weeks of a 40-week marathon road, 80 km at 101–105, 100 km at 118–125, and the 130 km runner never gets back to 130. The 40 km runner reaches 70 km in 28 weeks and 71 in 40. The numbers fit a cap of the long run's ceiling (32 km) plus easy runs of at most half the long run (`TUNE.easy.ofLong`) on the runner's days, which the [peak line](../decisions/fartlek-peak-line.md) open list already suspected. Another session is sizing easy runs from the week and adding doubles; that should lift this.

What to watch when it lands: with the ceiling gone, a long road is held only by the 6 % line, and a 40 km runner 40 weeks out could be planned to 150+ km. The cap that stops it today is an accident of session sizes. It needs a deliberate one: the suggested peak-week cap (`RACE_PLAN.capSuggest`, 1.75 × the proven peak for a marathon, 1.5 for a half) applied as a limit in the projection, or a per-distance peak by days a week. The matrix's peakHigh flag (3 × the start) will catch it.

### 4. The half's 24 km long-run cap holds only inside the window

Already on the handoff list; confirmed: 16 half roads 28–40 weeks out from 60 km up get 26–32 km long runs in the blocks before the window, because `halfLongMaxKm` reaches the long run through the plan's seed (`seed.raceKind`) and blocks before the window have none. Fix: give every block before an A half the race kind, or cap by the next A race's distance.

### 5. The matrix's own rules miss some faults

[edgecases.ts](../../apps/fartlek/src/server/edgecases.ts):

- **jump** compares a build week with the most of the three weeks before it on the road, and skips the road's second week (`i > 1`). The spike runner goes `l24 b54.2` (30 km a week as a habit) without a flag: the history is not in the base, and week 2 is never checked. Put the history's last weeks in the base and check from week 1.
- **No rule for a deep lighter week.** Add one (a lighter week under 55–60 % of the week before, the pre-taper week excepted), so finding 1 can be ratcheted.
- **No rule for lighter weeks close together** (two lighter weeks two weeks apart, finding 2).
- **flat** and **peakHigh** need the calibration already on the handoff list: flat should not fire when a long road reaches its peak early and holds it, and peakHigh only on short horizons. Calibrating them now hides finding 3 for the high-volume runners, so do it after the ceiling is fixed, or the baseline can't tell the two apart.

### 6. Tolerance from the highest single week (known)

`tolerance()` takes the biggest faded week of the lookback. One 60 km week on a 30 km habit plans 54–62 km build weeks from week 2, with form at −46 to −62 % for weeks. Already first on the handoff list: a robust measure (median or second highest of 6–8 weeks). Expect it to also remove most of the spike and erratic runners' deep lighter weeks (finding 1), so do it before tuning `recover`.

### 7. Beginners and comebacks: say when the goal doesn't fit (known)

No history to a marathon in 16 weeks: peak 33 km, longest run 11.5 km. The comeback runner (50 km before four weeks off) gets 46 km and a 12 km longest run in 16 weeks. The long run climbs on the spike rule's ladder (+10 % of the longest run in 30 days, at least 1 km), which is the injury guard and should stay. So the fix is not a faster plan, but the feasibility check already on the list: per distance, the weeks it takes from the runner's level to a minimum long run (for example 24 km before a marathon, 15 before a half) and peak week, stated plainly with a later race, a shorter distance or run/walk offered. For a comeback, a long-run re-entry like the weekly km's (`NEXT.reentryGrowth`) toward part of the longest run before the break would be a smaller, separate change; it touches an injury guard, so it needs its own decision.

## Smaller notes

- **Race-day form rises with volume**: 15–19 % for 100–130 km runners on long roads, close to `COACH.race.high` (20). The taper search starts at a 40 % cut; a high-volume runner may need a shallower first option. Worth a look once the ceiling is fixed and peaks are higher.
- **The form model is one Banister model with fixed time constants** (42 and 7 days) for everyone. The floors (−10, −30, −40 %) and the 6 % line are calibrated against it, so a change to the model moves every rule; keep it fixed until the rules settle.

## What came of it (2026-12-10, the same day)

- Findings 1, 2, 4 and 6: [lighter weeks and tolerance](../decisions/fartlek-lighter-weeks-and-tolerance.md). The cause of the 1:1 block where a half's plan starts was not the window's length but blocks before it in another rhythm; the 18-week window was dropped for aligning those blocks. Two causes the review missed turned up on the way: a race plan's tired-start test at −25 % against build weeks allowed to −40 %, and a lighter week that can't recover being cut to the floor anyway.
- Finding 5: the matrix's new rules in [edge matrix](../decisions/fartlek-edge-matrix.md).
- Finding 7: [reach](../decisions/fartlek-reach.md).
- Finding 3 (the ceiling) is being done with run-day doubles and a top for the line; flat and peakHigh are calibrated after that lands.

## Suggested order

1. Tolerance from a robust measure (6), then see what is left of the deep lighter weeks.
2. The matrix rules (5): jump with history, deep lighter week, lighter weeks two apart. New rules start in the baseline as they are, so the ratchet only stops them from getting worse.
3. `recover` at low fitness (1) and the window boundary (2), each with its baseline tightened.
4. The half's long-run cap before the window (4).
5. After the doubles and easy-run work lands: a deliberate peak cap (3), then flat and peakHigh calibrated.
6. The feasibility check (7). (`plannedKmOf` was done 2026-12-12, see below.)

## plannedKmOf (2026-12-12)

A session whose steps are all timed (3x8 min threshold) was stored as minutes only, so `plannedKmOf` read it back as minutes ÷ 6, too few km for a session that runs faster than 6 min/km. `plannedFromSteps` now stores the steps' km as well as the minutes, so every reader of the plan (Home, week review, the blocks and the simulator's planned-ahead roads) gets the km the planner gave it. Older rows keep minutes only until their steps are saved again. The matrix moved on 10 planned-ahead roads (jump 56 → 60, flat 49 → 47, longShare 20 → 18, raceForm 9 → 10); the baseline was regenerated on purpose, the new `jump` flags being comeback roads whose planned weeks are now counted at their full km.
