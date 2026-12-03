---
title: Fartlek runner profiles: a welcome wizard asks about the body, and "Varsam" tightens the guards
summary: A few questions in Mål till plan suggest a runner profile (Varsam or Standard); a profile is a preset of the engine's numbers and may only tighten its injury guards, never loosen them; Varsam grows 5 %, runs 2:1 blocks, caps the long run at 24 km / 150 min, keeps long run plus threshold (from 3×6) and holds progression at lower pain; it can be picked for a while (8 weeks) after an injury; every runner gets a one-tap pain question
type: decision
status: accepted
updated: 2026-12-03
---

# Fartlek runner profiles

Discussed in a chat on 2026-12-03. The question was how Fartlek should serve **an experienced hobby runner who now gets injured easily** (a knee that keeps coming back) training for a half marathon, next to the data-loving marathon runner it is built for ([roadmap](fartlek-roadmap.md)). Today every number in the engine is global. The shape was agreed the same day and the Varsam values settled in a second round ("Decided" below); the wizard questions are still a proposal. Nothing is built.

## The decision in short

- **A welcome wizard, like Runna's, asks a few questions and suggests a profile.** It is a step in [Mål till plan](fartlek-goal-to-plan.md), not a separate flow.
- **A profile is about how robust the body is, not how good the runner is.** How much and how long someone runs is already read from Garmin (proven tolerance, longest run in 30 days, the no-history start). A self-picked label like "intermediate" would only contradict the data, so the wizard asks only what Garmin can't see: injuries, recurring areas, how careful the runner wants to be.
- **Two profiles to start: Standard (today's numbers) and Varsam.** No "Van" or "Aggressiv" profile: a profile may tighten the injury guards but never loosen them. That keeps the rule from [block progression](fartlek-block-progression.md) that the guards stay outside the tweakable table: Standard is the ceiling.
- **Not just "5 % instead of 10 %".** The numbers belong together. A slower growth rate alone would leave the pain limits, the long-run ceiling and the block rhythm at values meant for a robust runner, and for a runner with a sensitive knee the pain limits matter most.

## The wizard step "Kroppen"

Between "Var du står nu" and "Mål-tid" in [Mål till plan](fartlek-goal-to-plan.md). Every question has a default, so "Nästa" all the way gives Standard.

1. **Hur länge har du sprungit regelbundet?** Under 1 år / 1–5 år / längre.
2. **Har skador stoppat löpningen det senaste året?** Nej / en gång / flera gånger.
3. **Finns det ett ställe som brukar säga ifrån?** Nej / knä / vad eller hälsena / fot / höft / annat. The answer is the area the one-tap pain question asks about (below).
4. **Hur vill du öka?** Försiktigt / som Fartlek föreslår.

Varsam is suggested when the runner has run for under a year, was stopped by injury more than once, has a recurring area, or picked "försiktigt". The wizard says why in one line ("Varsam, eftersom knät brukar säga ifrån") and the runner can pick the other. The profile can be changed later in Inställningar, and an ⓘ lists the numbers it changes.

## What Varsam changes (decided 2026-12-03)

| Number | Standard (today) | Varsam |
|---|---|---|
| Build weeks' ramp, `TUNE.ramp.to` | 1.10 | 1.05 |
| Week growth, `COACH.weekGrowth` | +10 % | +5 % |
| A marathon's build weeks, `COACH.marathonGrowth` | +17.5 % | not used (+5 %) |
| Low-volume step, `NEXT.lowStepKm` | 2.5 km | 1.5 km |
| Block rhythm | 3:1 | 2:1 by default; the runner can still make a 3:1 block |
| Long-run ceiling, `NEXT.longCeiling` | 32 km / 180 min | 24 km / 150 min |
| Quality sessions | long run, threshold and up to two undertröskel ([second threshold](fartlek-second-threshold.md)) | long run and threshold; no undertröskel sessions |
| Threshold ladder's first rung | 3×8 min | 3×6 min, then the normal ladder from 3×8 |
| Pain that holds progression, `injuryStop` | 8+, or 5+ on 3 days in 7; race phase only | 5+, or 3+ on 2 days in 7; every block |
| Pain veto, `READINESS.painVeto.level` | 8 | 6 (proposal) |
| Pain deduction, `READINESS.pain.level` | 5 | 3 (proposal) |

Decided with the user:

- **+5 %, 2:1 and the 24 km / 150 min ceiling** as above. 2:1 is the default a block suggestion uses, not a lock.
- **The threshold session stays.** Varsam is not "long run and zone 2": a runner who only runs easy stops improving, and a controlled threshold session is the cheapest quality there is. What goes are the extra undertröskel sessions. The ladder starts one rung lower, at 3×6 min, so the first weeks ask less of a body that is coming back.
- **The pain limits hold progression in every block**: 5 or more once, or 3 or more on two days within 7. The veto and readiness deductions are still a proposal.

The spike rule (10 % over the longest run in 30 days) is already strict and stays. The pain limits follow the pain-monitoring model used in knee and Achilles rehab: pain up to about 3/10 during a run is acceptable if it has settled by the next morning.

## The one-tap pain question (decided 2026-12-03: for every runner)

The guards above only work if pain is logged, and a runner who mostly follows Garmin will not open the pain log. Fartlek asks about the area in one tap: "Knät idag? 0–10" in the morning notification and after a synced run. It is not tied to Varsam: **every runner** with a recurring area (from the wizard, or from pain logged lately) gets it. A higher number than yesterday's counts as a rising area (already a readiness deduction).

## Varsam for a while (decided 2026-12-03)

An injury can strike a robust runner too. Varsam can be picked **for a period**, 8 weeks by default, from Inställningar or from the pain card. When it ends Fartlek asks whether to go back to Standard; it never switches back by itself. The next block planned after the switch uses the new numbers; a running block is changed only through the existing re-plan.

## How it fits the code

- Per-runner overrides of `TUNE` already exist (`engine_tuning`, saved by an admin, used by the simulator). A profile is a stored setting whose preset is merged under those overrides.
- The guards outside `TUNE` (`COACH.weekGrowth`, `NEXT.longCeiling`, `READINESS` pain limits, `RACE_PHASE.injury`) become profile-aware, and only ever stricter than Standard.
- `injuryStop` today only holds the race phase. Varsam needs it to hold progression in every block ([race-specific phase](fartlek-race-specific-phase.md) says the planners read pain only through it).
- The simulator can run the same runner with each profile, so the cost of Varsam (lower peak week, slower long-run ladder) is shown before release.

## Simulator: Varsam against Standard (2026-12-03)

The runner in [`sim/careful-half-20.json`](../../apps/fartlek/sim/careful-half-20.json): about 25 km a week on four days with a gym day, a half marathon 20 weeks out. Varsam was run by changing its numbers by hand for the run (week growth, low-volume step, long-run ceiling, the 3×6 rung and `ramp.to` through the simulator's `tuning`), not by a built profile.

| | Standard | Varsam |
|---|---|---|
| Total km, 20 weeks | 640 | 582 (−9 %) |
| Peak week | 43 km | 37.5 km |
| Longest run | 17 km | 16 km |
| Race-day form | +8.9 | +8.3 |
| Threshold ladder | 3×8 from the start, 3×10 by week 11 | 3×6 for five weeks, then 3×8 |

- **Varsam costs little for a half.** About 6 km off the peak week and 1 km off the longest run, and race-day form is almost the same. The long-run ceiling (24 km / 150 min) never binds for a half; it matters for a marathon.
- **Race mode ignored the 2:1 rhythm.** The simulator asked for 2:1, but a race road decides its own rhythm and stayed 3:1. Varsam has to reach the race road's skeleton too, or 2:1 only applies outside a race.
- Read as a lower bound, as always with the simulator: its made-up runs dig form deeper than real ones.

## Beginners and age (decided 2026-12-03)

- **No beginner profile for now.** A beginner gets Varsam plus the engine's no-history start, and run-walk once it exists (below). A profile of its own only if that turns out not to be enough.
- **Age is not asked.** The injury questions say what matters; age alone would brake runners who are robust.

## Uphill intervals and run-walk (decided 2026-12-03)

Both become session types, for every runner and as Varsam's natural tools: uphill reps as quality that spares the knee, run-walk in place of an easy (zone 2) run. How they are dosed waits on more research; the first pass is in [uphill intervals and run-walk](../research/fartlek-hills-run-walk.md).

## Passed over

- **A free slider for growth (5–10 %)**: this leaves the other guards at robust values, and it is a number a non-nerd can't judge.
- **Profiles by level (novice / intermediate / advanced)**: the data already knows the level, and a level that loosens guards breaks the rule above.

## Open questions

- **Should an injury stop suggest Varsam for 8 weeks?** It would be the natural place for the offer; the runner still chooses.

- **2:1 on a race road**: Varsam's rhythm has to reach the race plan's skeleton (see the simulator run above).
- **Doses for uphill reps and run-walk**: see the open points in [uphill intervals and run-walk](../research/fartlek-hills-run-walk.md).
- **A marathon on Varsam**: the half costs little (above); run a marathon runner too, where the 24 km ceiling binds.
