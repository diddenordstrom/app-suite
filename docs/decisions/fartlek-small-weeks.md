---
title: Fartlek's shortest run stays 3 km, and a rest just under it becomes that run
summary: In a small week, the km the long run and the threshold session leave are planned as one 3 km easy run when they come to 2–3 km, instead of being left out; a week then ends at most 1 km over its target, not 2–3 km under it; the shortest run stays 3 km (4 was passed over)
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek's shortest run stays 3 km, and a rest just under it becomes that run

Settled in a chat on 2026-12-11, after [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md) left 48 roads of the [edge matrix](fartlek-edge-matrix.md) with a lighter week under 60 % of the week before: the runner with no history and the one coming back, in their first lighter week.

## Decided

- **The shortest run stays 3 km** (`NEXT.easyMinKm`). The owner offered 3 or 4 km. 4 km would leave out more of what a small week has left over, so small weeks would come out smaller still. The 30-minute floor that spreads easy runs over fewer days (`NEXT.easyFloorMin`, [form window](fartlek-form-window.md)) is unchanged.
- **A rest just under it becomes that run.** When the long run and the threshold session leave 2–3 km on a free run day (`NEXT.easyLiftKm`, 1 km under the shortest run), it is planned as a 3 km easy run. Before, it was left out, so a beginner's 10.5 km lighter week came to 8 km (a 3 km long run and a 5 km threshold session) and was flagged as too deep. Now it is 11 km. A rest under 2 km is still left out.
- Effect in the matrix: lighter weeks under 60 % of the week before went from 48 roads to 2. Steady runners' roads are unchanged. Race-day form moved by up to 3 points for six low-volume half roads, all still inside the window.

## Open

- **The taper week of a 10 km runner toward a marathon** (3 roads, `taperUp`) comes out 1–2 km over the week before. Its target is under it, but the dress rehearsal is a fixed race-phase session of about 10 km ([race-specific phase](fartlek-race-specific-phase.md)), which is half of an 18 km week. Whether the dress rehearsal should scale with the week is open. These are also roads that warn they don't reach the race ([reach](fartlek-reach.md)).
- **Two 40-week half roads from no history** still have a lighter week at about 51 %, where `recover` cuts a week that can get form back. That is the rule working; the flag's 60 % may be too strict there.
