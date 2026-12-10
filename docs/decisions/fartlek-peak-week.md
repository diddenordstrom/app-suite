---
title: Fartlek's form peak is a 3:1 block with a small step down 3 weeks out, then a 0:2 taper
summary: An A race's last blocks are counted back as a taper block of 2 weeks (0:2), a form-peak block 3:1 ending in a lighter week at 90 % three weeks out, and 3:1 builds before it; the lighter weeks fall 3, 7, 11 … weeks out; the long-run track and the race-phase schedule moved with them
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek's form peak is a 3:1 block with a small step down 3 weeks out, then a 0:2 taper

Settled in a chat on 2026-12-10 and built the same day. It builds the "peak week 4–5 weeks out, and the week 3 weeks out at about 90 % of it" that [form window](fartlek-form-window.md) agreed on 2026-12-01, and changes the blocks of [race blocks](fartlek-race-blocks.md).

## Decided

- **The last block is the taper, 0:2.** Taper week and race week (the race week alone when only one week is left). It is saved as its own block of the race plan, with the block kind `specific`.
- **The block before it is the form peak, 3:1.** Three build weeks (6, 5 and 4 weeks out) and a lighter week 3 weeks out. The peak week is the last or second-last of the three builds, 4–5 weeks out.
- **The lighter week right before the taper keeps 90 % of the week before** (`TUNE.lighter.beforeTaper`), not 70 %, and its long run 90 % of the longest run (about 29 km after a 32 km run), where an ordinary lighter week holds the long run to its share of the week. The taper does the resting; a 70 % week and a 70 % taper week in a row only made a plateau. It is also exempt from the "make a lighter week lighter until form is back at −10 %" rule (`recover`). The shares are in developer settings next to the other lighter-week numbers.
- **Builds before that are 3:1, counted back from 3 weeks out.** So the lighter weeks fall **3, 7, 11, 15 … weeks out** (they were 5, 9, 13 …), and the front block is 1 to 4 weeks (1:1 or 2:1 when two or three are left, one build week when one is). With fewer than three weeks to build in right before the taper there is no lighter week (3 and 4 weeks to the race). `raceChunks` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts); a new block kind `taper` in the chunk list, the form peak is the build block that ends in the lighter week.
- **The long-run track follows.** Targets (weeks to the race, race week = 1): 26 km at 14, 28 at 12, 30 at 9, 30 at 6 and at 4 (32 where the week carries it at half). The old 27 km MP run at 3 weeks out is gone, since that week is lighter. The lighter weeks of the track are `lighterWip` = 3, 7, 11 … ([marathon long-run plan](fartlek-marathon-long-run-plan.md)).
- **The race-phase schedule moved the same way** ([race-specific phase](fartlek-race-specific-phase.md)): lighter weeks at W7 and W3, builds at W8, W6, W5 and W4, the peak MP long run at W4. The deep aim goes to the last two build weeks before the taper (W5 and W4), with the lighter week between them and the taper.

## Why

- **Peak 4–5 weeks out is what the plans do.** Runna's 16-week sample peaks its long run (34 km) 6 weeks out and runs 32 km 4 weeks out, with its first cut taper week 3 weeks out at −20 % ([research](../research/marathon-specific-phase.md)); Pfitzinger and Higdon taper in three weeks, the first a mild one. The 90 % week is that mild week, without making the taper three weeks in the engine: Bosquet 2007 found about 2 weeks at −40 to −60 % best, so the real taper stays at 2.
- **The old 2:2 had the peak right before the taper**, so the runner went from the biggest week straight to a −30 % week. A small step down in between lets the peak week be tolerated without a long taper.

## Cost, seen in the planning scenarios

- **The peak week is a few percent lower** on the same history (the golden 16-week marathon: 64.5 km against 72.5; the 8-week scenarios 3–7 % lower), because a lighter week now sits between the build weeks and the last weeks to the race, and after a lighter week a build week goes back to the level before it, no further. Race-day form stayed inside its window in every scenario.
- **A slow builder is right at the edge for a third 30 km run in 28 weeks from 35 km** (a 60 km cap): the week 9 out carries 29.5 km, so the road warns `longTrackShort` instead of promising it. 38 weeks from 35, and 20 to 38 weeks from 55, still reach all of them. That was why the 30 km target went from 10 to 9 weeks out and the 26 km target at 14 was added: the lighter week at 11 sits between targets 12 and 10.
- **16, 12 and 8 weeks to the race start with a 1:1 block** (a build week and a lighter week), where 10 and 14 did before. Two weeks left over at the front is the in-phase block as before, now at other lengths.

## Open

- Whether the front block should avoid a lighter week after one build week for a runner who is not tired.
- Whether the peak week should be allowed to go further above the lighter week's level than the 10 % cap does ("a build week goes back to the level before the lighter week, no further"), now that every peak comes right after one.
- Whether the 3-week marathon taper is still worth a test on the simulator; see [race plan skeleton](fartlek-race-plan-skeleton.md) open questions.
