---
title: Fartlek's planner is held to an edge-case matrix with a ratchet baseline
summary: 264 simulated roads (11 made-up runners × a half and a marathon × 8–40 weeks × followed or planned ahead) are checked against coach's rules in npm run check; a road may only have the flags its baseline lists, so the engine can't silently get worse, and the baseline is tightened after each fix
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek's planner is held to an edge-case matrix with a ratchet baseline

Settled in a chat on 2026-12-10. The [plan simulator](fartlek-simulator.md) only ran the roads someone asked about, and a flat road for a runner planning ahead (see [race plan skeleton](fartlek-race-plan-skeleton.md), the break rule) went unnoticed until a person clicked through it.

## Decided

- **The matrix.** [edgecases.ts](../../apps/fartlek/src/server/edgecases.ts) simulates 11 runners (no history, 10, 20, 40, 60, 80, 100 and 130 km a week, a comeback after four weeks off, an erratic one and one with a single spike week), each toward an A half and an A marathon 8, 12, 16, 20, 28 and 40 weeks out, both followed (every session run as planned) and planned ahead (block after block with nothing run, the simulator's `follow: false`). `npm run edge -w apps/fartlek` prints it; `--json <dir>` writes it for a page.
- **The rules** are what a coach would see at a glance, generous on purpose: no progression over the road, a build week jumping more than 30 %, a lighter or taper week longer than the week before, a build week falling 20 %, a long run over half the week, a longest run too short (under 24 km before a marathon, 12 before a half) or too long (over 36 or 24), form past −40 % at the end of a week or −55 % on a day, race-day form outside 0–25 (in % of fitness and 0–40 since 2026-12-10, [race-day form in %](fartlek-race-form-pct.md)), a peak week too low for the distance or over three times the start. A flag is worth a look, not always a fault.
- **Rules added 2026-12-10** ([engine review](../research/fartlek-engine-review-2026-12.md)): `jump` now compares a build week with the mean of the four weeks before it, history included, from the road's first week (it used the most of three road weeks and skipped week 2, so a jump from history never showed); `lighterDeep`, a lighter week under 60 % of the week before (the one before the taper excepted); `lighterClose`, a lighter week two weeks after the last; `reachSilent`, a road that falls short of the race (`longLow`, `peakLow`) without saying so ([reach](fartlek-reach.md)). They joined the baseline as they stood after [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md).
- **Real life (2026-12-11)**: four runners with pain after long runs, a holiday, monthly long weekends and missed runs, and the rules `painIgnored` and `lighterTwice`; see [real life in the matrix](fartlek-edge-life.md).
- **flat and peakHigh calibrated (2026-12-10)**, after the line got its top ([volume and doubles](fartlek-volume-doubles.md)): `flat` fires only when the late peak is also under 95 % of the line's top from the runner's proven peak (a road that reached the top and holds it is done climbing, not flat), 96 → 24 roads; `peakHigh` only for three times the start within 16 weeks (over a longer road the top holds the peak on purpose, up to about 30 km more for a small runner), 14 → 0.
- **The clock is fixed.** The matrix runs with the date stopped at 2026-11-18 (`EDGE_TODAY` in `edgecases.ts`, used by the ratchet and by `npm run edge`), because the app reads the clock and the start week would otherwise move every Monday and make the ratchet fail without any change to the engine.
- **A ratchet, not a target.** [edge-baseline.json](../../apps/fartlek/src/server/edge-baseline.json) lists the flags each road has today. The `edgecases*.test.ts` files, run by `npm run check` in four groups side by side (about 30 s), fail when a road gets a flag its baseline doesn't list, and report the flags that went away. After a fix, tighten the baseline with `npm run edge -w apps/fartlek -- --baseline`. Loosen it only on purpose, with the reason in the commit.

## Why

- A fixed threshold per rule would either fail today or allow what is wrong today to get worse. A per-road baseline holds every road at least where it is, and each fix makes the bar higher.

## Open

- The rules' thresholds are calibrated, not taken from studies; change them with the baseline in the same commit.
- More runners (a 5-day 50 km runner with no long runs, an older or injury-prone runner) and other race distances can join the matrix as the engine learns them.
