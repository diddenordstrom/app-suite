---
title: Fartlek's edge-case matrix runs real life too: a sore knee, a holiday, monthly long weekends and missed runs
summary: Four runners on the steady 40 km runner's history join the matrix (pain after every other long run, two weeks off, away Friday–Sunday every fourth week, every fifth run missed); the simulator can log pain and miss runs; new rules painIgnored and lighterTwice; what they found: the block engine ignores pain, a two-week break costs a marathon its long runs, a long weekend makes two lighter weeks in a row, and the plan keeps building on runs not run
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek's edge-case matrix runs real life too

Settled in a chat on 2026-12-11. The [edge matrix](fartlek-edge-matrix.md) only had runners who run every session as planned; an adaptive engine is worth its logic where life gets in the way, so that is where it is tested now. Before plan templates are weighed against the engine (an open idea), the engine should show what it does with these.

## Decided

- **The simulator** ([simulate.ts](../../apps/fartlek/src/server/simulate.ts)) can log pain (`pain: { area, level, everyLong }`, the day after every n-th long run, through Idag's pain log) and miss runs (`miss: { every }`, every n-th planned run not run; the race always is). Each week reports the km actually run, its pain entries and missed runs.
- **Four runners**, all on the steady 40 km runner's history, days and pace so their roads compare with it: `knee` (knee pain 4 of 10 after every other long run), `mallorca` (two weeks away with no running from the sixth week), `weekends` (away Friday to Sunday in the third week of every four) and `misses` (every fifth run missed). The matrix is 360 roads, about 110 s.
- **Rules**: `jump` measures against the km actually run where the plan was followed; `painIgnored` flags a long run longer than the three weeks before it after two or more pain entries in them; `lighterTwice` flags two lighter weeks in a row (not two weeks away); a week with absence isn't judged on its size (`lighterDeep`, `longShare`, `taperUp`); `reachSilent` counts the warning on any road shown along the way, not only the first. The new runners joined the baseline as they stand.

## What they found (open, each waits on a decision)

- **The block engine doesn't read pain.** The knee runner's road is the steady runner's, km for km: pain counts in Idag's readiness and stops a race phase's progression after severe or repeated pain, but blocks and long runs never see it (`painIgnored` on 10 of the 12 roads where the plan is run). A fix: repeated pain in the same area after long runs holds the long run (no step up, a lower share of the week) until a few long runs pass without it, and says why.
- **A two-week break costs a marathon its long runs.** Back from two weeks off, the first week is 43 % of the week before although form is +17 %, the long run starts again at 11.5 km and climbs 10 % a week (the spike rule's 30 days no longer hold the 20.5 km run from before), so the longest run before the marathon is 13 km where it was 27.5; the 42-day fitness falls 30 % in two weeks, far more than fitness really does, which holds the weeks back too. A fix: days without running don't count in the spike rule's 30 days (up to about three weeks), and re-entry aims back at the level before the break.
- **A long weekend makes two lighter weeks in a row.** The weekend in a build week makes it a lighter week (it loses its long-run day), but the rhythm's lighter week right before it stays (`awayRoles` moves only the lighter week after an away week). Every month has two easy weeks in a row: the 40 km runner peaks at 48 km and 20.5 km toward a marathon. A fix: an away week that becomes the lighter week takes the place of the rhythm's lighter week on either side.
- **Missed runs inside a block don't move it.** A block is planned whole and the next one starts from what was run, so within a block the plan builds on runs that weren't (`jump` on 10 of its 24 roads). In the app the Monday check-in can re-plan the running week; the simulator doesn't use it yet.
- **The reach warning doesn't see absence or misses**: roads that fall short because of them still say they reach the race (`reachSilent` on 13 of these roads).
