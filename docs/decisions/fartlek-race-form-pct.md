---
title: Fartlek's race-day form window is in % of fitness, 5–35 %, like every other form band
summary: The taper search, the block dialog's race-day card, the simulator and the compare page read race-day form as a share of fitness (formPct), not points; the window is +5 to +35 %, because the shallow end of the taper range lands steady runners at 16–33 % and runners of 100–130 km a week could never land the old 5–20 points
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek's race-day form window is in % of fitness

Settled in a chat on 2026-12-10, after [volume and doubles](fartlek-volume-doubles.md) left 16 roads of the 100 and 130 km runners with race-day form over the window. [Form relative to fitness](fartlek-form-relative.md) moved every form band to % of fitness on 2026-11-25 and named race day +5 to +20 %, but the taper search (`taperFit` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts)) and the block dialog's race-day card still read `BlockEval.race.form`, in points. At a fitness near 40 the old 5–20 points is about 13–50 %; at 110 it is 5–18 %, which a taper in the Bosquet range can't reach.

## Decided

- **Race-day form is judged in % of fitness** (`formPct`, the same `max(fitness, 40)` as the other bands): the taper search, the race-day card in "Skapa block", the simulator's and scenarios' race-day form, the compare page's row and the edge matrix. `BlockEval.race.form` keeps the points for anything that wants them.
- **The window is +5 to +35 %** (`COACH.race`). The taper search tries the Bosquet range from shallow to deep and stops at the first depth inside; its shallowest (taper week 80 %, race week 60 % of the peak) lands steady runners at 16–33 % and beginners lower. With +20 % nearly every road would have been "fresher than needed" with no shallower taper to offer, so the high end would only have painted the card amber. A tired runner (under +5 %) still gets a deeper taper. The window remains a convention ([engine evidence](../research/fartlek-engine-evidence.md)).
- **The edge matrix's rule** reads % too: outside 0–40 % is flagged. Race-day form flags went from 18 roads to 2 (a beginner 8 weeks from a half, −1.5 %).

## Cost

- Four beginner roads (10 km a week toward a marathon 12–16 weeks out) now taper shallower, and their taper week comes out 1 km over the week before: its target is under it, but three runs at their shortest fill the week past it. Joined the baseline as `taperUp`; it goes with the open question of how short a run may be in a small week.

## Open

- Whether the window should narrow once there are race results to compare against ([race results](fartlek-race-results.md)).
