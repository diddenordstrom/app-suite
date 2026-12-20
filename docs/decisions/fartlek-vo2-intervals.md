---
title: Fartlek plans VO2max intervals every other build week before a race's specific phase
summary: Saved as intervals and explained in the plan. In a race plan's build weeks 20–9 weeks out, every other one (even weeks out) from 35 km a week trades its first threshold session for VO2max intervals at threshold pace − 15 s/km, sized to 8 % of the week's km (4×3 → 6×4 min); the threshold ladder holds that week; "Behåll tröskel" puts the threshold session back
type: decision
status: accepted
updated: 2026-12-20
---

# Fartlek plans VO2max intervals every other build week before a race's specific phase

Settled in a chat on 2026-12-19 and built the same day. Code: `VO2` and `vo2Steps` in [`shared/nextweek.ts`](../../apps/fartlek/src/shared/nextweek.ts), `vo2Rung` and `qualityWeek` in [`shared/distribute.ts`](../../apps/fartlek/src/shared/distribute.ts), `vo2Back` and the label in [`client/suggestweek.tsx`](../../apps/fartlek/src/client/suggestweek.tsx).

## Why

The engine's quality sessions were threshold, undertröskel and the race phase's marathon- and half-pace blueprints; it never planned VO2max work. For a runner a few months into steady running whose limit is speed (their VDOT), not endurance, short intervals at about 5 km pace are the session that raises the ceiling, and the polarised advice ("when hard, really hard") points the same way. An independent coach's plan for such a runner put intervals in the spring before the half and the marathon block. A fixed 8-week template was passed over: it would be a second engine beside the first, blind to how the weeks went.

## Decided

- **Where:** a race plan's build weeks `VO2.fromWip` (20) to `toWip` (9) weeks out, the even ones, so it alternates with the threshold session; the race-specific phase (8 weeks out) takes over as before. Never a lighter, taper, race or recovery week, never outside a race plan, and only from `minWeekKm` (35 km) a week: under it the threshold session is the better use of the one hard day. *Changed 2026-12-20 ([the phased road](fartlek-phased-road.md), not built): every other week of the build phase instead of 20–9 weeks out, and a smaller dose in base's rotation, outside a race plan too. Built the same day (step 5): `VO2.fromWip`/`toWip` are gone; the window is `BlockSeed.buildFrom` to the race phase.*
- **What:** the week's first hard session becomes reps at threshold pace − `fasterSec` (15 s/km, about Daniels' I pace; zone 5 without a threshold pace) with as long a jog, from the rungs 4×3, 5×3, 6×3, 5×4, 6×4 min: the biggest whose work stays under `workOfWeek` (8 %) of the week's km, so the session grows with the week. A second quality session of the week stays.
- **The threshold ladder holds** in a VO2 week: the session it would climb on isn't run.
- **The suggestion says so**: "VO2max-intervaller i ungefär 5 km-fart: höjer taket på farten", with "Behåll tröskel", which puts back the threshold session the week would have had (`SuggestItem.alt`).
- **Saved as intervals.** To the engine a VO2 session is a threshold session with `vo2` set (placement, spacing and judging unchanged); it is written as a workout of type `intervals` (`insertItems`) and read back with `vo2` set (`workoutWeeks`), so the plan shows "Intervaller".
- **The plan says why** while a session is ahead (`sessionWhy` in [`shared/sessionwhy.ts`](../../apps/fartlek/src/shared/sessionwhy.ts)): an intervals session reads "höjer taket på farten", and an easy run the day before a long run that is the week's shortest easy run (beside at least one other) reads "uppmjukning före långpasset" ([the shakeout](fartlek-shakeout.md)). Read off the week's sessions, so nothing extra is stored and a week the runner planned the same way reads the same.

## Three questions

1. **It teaches:** the label says what the session is for, and its reps show the pace (threshold − 15 s/km).
2. **Ignoring it costs nothing:** "Behåll tröskel" puts the week's threshold session back; the session can be edited like any other.
3. **Works without input:** the pace comes from the threshold the runner already has; no new setting.

## Proof

A 36-week marathon plan for a runner at about 35 km a week (five run days): VO2 sessions in six build weeks, 20 to 10 weeks out, 6×3 min growing to 5×4 min with the week; threshold in the build weeks between; the marathon blueprints from 8 weeks out as before. Peak week and long runs unchanged (73 km, 32 km). The marathon-road test (`server/marathonroad.test.ts`) now also checks that VO2 weeks are build weeks inside the window, even weeks out.

Edge matrix: a VO2 week reads a little harder (more load per km), so a form-fitted week may come out 1–2 km smaller. Flags gone: several "flat", a "longShare", norsk-60's flat half; flags added on the line of their checks: steady-40's and knee's 16-week marathon "flat" (late peak 61 km against 61.05), spike's 28-week half "flat", misses' 16-week marathon "longShare".

## Open

- A B race on the way (a half in the window) could use the intervals as its own sharpening; not handled apart.
- Tune the window, `fasterSec` and the rungs on real runs.
