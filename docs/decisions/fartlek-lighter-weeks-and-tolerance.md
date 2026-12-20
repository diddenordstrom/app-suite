---
title: Fartlek's tolerance ignores one big week, lighter weeks keep their rhythm and their share, and a half's long run is a half's before its plan too
summary: Tolerance is the biggest week but at most 1.2 × the second (a lone lighter week doesn't count); a lighter week that can't get form back keeps its 70 % and the recover floor is 60 %; a lighter first week after a spike eases from the level; a race plan's block starts tired only past −35 %; blocks before an A race's plan put their lighter weeks in the plan's rhythm; the half's 24 km long-run cap holds before the plan
type: decision
status: accepted
updated: 2026-12-20
---

# Fartlek's tolerance ignores one big week, and lighter weeks keep their rhythm and their share

Settled in a chat on 2026-12-10, from the [engine review](../research/fartlek-engine-review-2026-12.md) and the [edge-case matrix](fartlek-edge-matrix.md). It changes items 3 and 5 of [form window](fartlek-form-window.md) and answers two open items of [peak line](fartlek-peak-line.md).

## Decided

- **Tolerance from more than one week.** `tolerance()` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts) still takes the biggest faded week of the last 26, but at most `BLOCK.tolerance.overSecond` (1.2) × the second biggest. A lone lighter week (`liftLighter`) doesn't count as the second. A steady climb keeps its top (a build week grows 10–17.5 %); one 60 km week on a 30 km habit is a level of 36, not 60. The median or second highest alone was tried first: it put every block's first week under the week before (the ramp starts at the tolerance), so a climbing beginner dropped back each block.
- **The proven peak is held the same way** (later the same day): `peakKm` is also at most 1.2 × the second biggest week, so the race plan's line top (`RACE_PLAN.lineTop`, from [volume and doubles](fartlek-volume-doubles.md)), the suggested cap and the re-entry note don't grow from one spike either (the spike runner's top: 84 → about 62 km).
- **A lighter week that can't recover keeps its share.** `recover` still makes a lighter week lighter until form at its end is back at −10 %, now down to 60 % of the week before (`BLOCK.recover.minShare`, was 40 %). When even 60 % doesn't get there, the week keeps the 70 % (`TUNE.lighter.volume`): with little fitness, form in % of it swings far and no cut gets it back, so going deeper only lost km. Lighter weeks under 60 % of the week before went from 190 to 62 in the matrix; most of what is left is the first lighter week of a runner with no history, which falls short of its target because three short runs don't fit (session layout).
- **A lighter first week after a spike eases from the level.** When a block starts with a lighter week and the week before is more than 30 % over the tolerance, it is 70 % of the tolerance, not of the spike (the spike runner: 42 → 21.5 km, then building from 32.5).
- **A race plan's block starts tired only past its own floor.** Build weeks in a race plan may end at −40 % ([peak line](fartlek-peak-line.md)), but the tired-start test (`formHeavy`, −25 %) put a lighter week first in almost every block after the first, so lighter weeks came two weeks apart and the line flattened. In a race plan a block now starts lighter for form only under −35 % (`RACE_PLAN.buildFloor` + `NEXT.startRoom`); a target the runner noted as lighter still counts. Outside a race plan nothing changed.
- **Blocks before an A race's plan keep its rhythm.** Before the plan window (40 weeks for a marathon, 20 for a half) a block's lighter weeks fall where the plan's will, every fourth week counted back from the third before the race (every third for a careful runner), `farRhythm` in [routes/blockplan.ts](../../apps/fartlek/src/server/routes/blockplan.ts). So the plan's first block follows on in the same rhythm, instead of a lighter week, a build week and a lighter week where the two met. *Superseded 2026-12-20 ([the phased road](fartlek-phased-road.md), not built): blocks keep their own 3:1 (careful 2:1) rhythm until the 8-week template, and only the block or two before it are stretched or shortened (never 1:1) to land in phase. Built 2026-12-20: `farRhythm` is gone.*
- **A half's long run is at most 24 km before its plan too.** The block seed carries the far A race's kind (`farRaceKind`), so `RACE_PLAN.halfLongMaxKm` holds from the first block. 16 roads had 26–32 km long runs before a half.

## Passed over

- **A half's window of 18 weeks** (so that 18 − 2 is whole 3:1 blocks). It doesn't help: the plan starts where a block starts, so the weeks left at the front of the window depend on when the runner plans, not on the window. Aligning the blocks before the window does it for every start.
- **Judging a low-fitness lighter week in points of form instead of %**: a second scale for one case. Keeping the share when no cut recovers says the same with less.

## Effect, in the matrix

Flags of the original rules: deep form 45 → 24 roads, no progression 96 → 76, long run too long 16 → 0; race-day form stayed between −0.6 and 19.1. The new rules ([edge matrix](fartlek-edge-matrix.md)): lighter weeks two weeks apart 72 → 2 roads. Steady runners' peaks, long runs and race-day form are unchanged; the spike runner's 8-week marathon peaks at 41 km instead of 62, the erratic runner's a little higher (no longer cut by lighter weeks).

## Open

- **The spike runner's long run** stays at the spike week's (20.4 km in a 32–40 km week, long run over half the week): the long run never steps down. A long run that may shrink with the week comes with [volume and doubles](fartlek-volume-doubles.md) (the long run's share by run days); with it merged, long runs over half the week went from 45 roads to 15, the spike runner's among them.
- **The erratic runner** still jumps from a lighter first week to 45 km (a mean of 28 before): its history holds 45, 60 and 50 km weeks, so 1.2 × the second is a real level. Whether an erratic history should count less is open.
