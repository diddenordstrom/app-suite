---
title: Fartlek plans a race plan's line back from the race, and lets run weeks raise its top
summary: A race plan's build weeks climb evenly toward the line's top so it is reached about 6 weeks before the race (never faster than the 6 % step), and the best week actually run may raise the top to 1.2 × it, by up to 25 % for a runner who started low and nothing from 100 km
type: decision
status: accepted
updated: 2026-12-19
---

# Fartlek plans a race plan's line back from the race, and lets run weeks raise its top

Settled in a chat on 2026-12-19 and built the same day. It changes how [the peak line](fartlek-peak-line.md) climbs and when [the line's top](fartlek-volume-doubles.md) may move. Code: `volumes` in [`shared/governor.ts`](../../apps/fartlek/src/shared/governor.ts), `RACE_PLAN.lineBack` and `lineRaise` in [`shared/raceplan.ts`](../../apps/fartlek/src/shared/raceplan.ts), `BlockSeed.runPeakKm`.

## Why

A 36-week marathon plan for a runner at about 37 km a week climbed 6 % a build week from the start, reached the line's top (proven peak + about 26 km, 63 km) in week 15, and held it for 20 weeks to the race. Winter build weeks sat at −35 to −40 % form, at the race plan's floor. Raising the growth rate only reached the same top two weeks sooner, with −40 to −44 % form. Asking for doubles changed nothing: the top held it, not the run days.

An independent plan for the same runner (a coach's view, written without Fartlek's rules) climbed slowly through winter and spring, raced a half on the way, and peaked late: four weeks of 70–78 km about 5–8 weeks out with a 32 km long run, gated on the weeks before it having gone well. Planning the line from the race, and letting what was run move the top, gets the engine close to that.

## Decided

- **The line is planned back from the race.** A race plan's build week aims at the last build week plus an even share of what is left to the top, over the build weeks left until `RACE_PLAN.lineBack.wip` (6) weeks out (`buildShare` 0.75 of the weeks, the 3:1 rhythm's). Never more than `TUNE.ramp.week` (6 %) over the last build week, as before, and short plans, where the even share is bigger than that, climb as before.
- **Run weeks may raise the top.** The top is still set from the proven peak when the plan started (`planPeakKm`), so a plan can't raise its own ceiling. Weeks actually run (`runPeakKm`, planned weeks left out) may lift it to `lineRaise.share` (1.2) × the best of them, at most `most` (25 %) over the starting top for a runner who started low, fading to nothing at `endsKm` (100 km) proven: a high-volume runner's top is already where it should be. The runner's own cap on the race still holds.
- Block seeds of a race plan now carry the race's date (`raceDate`), so a half's blocks are planned back too.

## Proof

The simulator with the runner above (five run days with gym and other sports beside them, a marathon 36 weeks out), plan followed:

| | Before | After | Independent plan |
|---|---|---|---|
| Build weeks, weeks 11–13 | 54–59.5 km, −34 to −40 % | 46.5–48.5 km, −22 to −26 % | 50–53 km |
| Weeks 15–21 | 63 km flat | 49.5 → 54.5 km | 55–58 km, a half marathon |
| Weeks 23–28 | 63 km flat | 56 → 66 km | 48 → 64 km |
| Peak | 63 km from week 15, 20 weeks | 73 km, three weeks from 6 weeks out | 70–78 km, four weeks 5–8 weeks out |
| Longest run | 30 km | 32 km | 32 km |

Across the edge matrix, peaks moved −4 to +5 km (marathon mean +0.3, half 0); long marathon plans from about 40 km peak 3–5 km higher where the run weeks show the runner takes it. Flags gone: steady-60's flat half in 20 weeks, weekends' race form and deep lighter weeks in a 28-week marathon. One flag added and accepted: mallorca's 20-week marathon "jump" (55 km after a mean of 37.3), the same road as before within a km (54 after 39.5) whose lighter week before it is now lighter.

## Passed over

- **A steeper climb.** Same top, reached sooner, deeper winter form.
- **Moving the top with every block** (proven peak + 26 km, recomputed): it chases itself (41.5 → 67, 44 → 70, 63 → 87) and stops limiting anything.
- **Planning back only through a marathon's base phase**, to keep a slower line from making the long-run track lift a week in one jump: the one jump it was meant for turned out to be a lighter week getting lighter, and without it the peak lands about 6 weeks out rather than 9.

## Rule audit

The same day, after the line was built, each candidate rule of the block engine was turned off on its own and the edge matrix (456 roads, 188 flags with every rule on), the scenarios, the golden net, the unit tests and the marathon-road test (`server/marathonroad.test.ts`, which locks the shape above) were run again. A rule that changes nothing anywhere goes; one that changes roads is a decision of its own and stays.

| Rule | Without it | Kept? |
|---|---|---|
| A marathon week at a long-run target going back to the level before a lighter week (`back` in `volumes`) | no road, scenario, golden or test changed | removed |
| A block never starting bigger than the week suggestion (`firstWeekMax`) | no edge road changed; two golden roads did | kept |
| A lighter first week easing from the tolerance after one big week | 18 roads changed, same flags | kept |
| Low-volume steps (`NEXT.lowStepKm`) | 195 flags | kept |
| Lighter weeks that recover (`recover`, [form window](fartlek-form-window.md)) | 186 flags, 162 roads changed | kept: it sets the lighter week's form, which the flags don't measure |
| The taper entry (`taperEntry`) | 190 flags | kept |
| The shakeout counted as midweek (`evaluate`) | the marathon-road test fails | kept |

The line's top and its even climb were folded into one aim (the next step toward the top), the same plans in fewer terms.

## Open

- **Judge form on the week's load, not on the end of the week.** It would make the shakeout rule in `evaluate` unneeded, but every form band (the −10 / −30 / −40 % window, the taper entry, race-day form) was tuned on end-of-week form and would need tuning again; tried in [the shakeout](fartlek-shakeout.md) and passed over for now.

- **The B race on the way** (a half about 14 weeks before) gets the race blocks' handling, but the simulator plans one race; check the road with both.
- **Tune** `lineBack.wip` and `lineRaise` against more histories (`npm run edge -w apps/fartlek`).
- At 73 km on five run days the planner asks for doubles or a sixth day, as the independent plan does from about 55 km.
