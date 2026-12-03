---
title: Fartlek runner profiles: a welcome wizard asks about the body, and "Varsam" tightens the guards
summary: Proposal for a few questions in Mål till plan that pick a runner profile (Varsam or Standard); a profile is a preset of the engine's numbers and may only tighten its injury guards, never loosen them; experience is read from Garmin, not asked; a one-tap pain question for the area that keeps coming back
type: decision
status: open
updated: 2026-12-03
---

# Fartlek runner profiles

Discussed in a chat on 2026-12-03. The question was how Fartlek should serve **an experienced hobby runner who now gets injured easily** (a knee that keeps coming back) training for a half marathon, next to the data-loving marathon runner it is built for ([roadmap](fartlek-roadmap.md)). Today every number in the engine is global. Status open: the shape below is agreed in principle, the values and questions are a first proposal, nothing is built.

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

## What Varsam changes (first proposal)

| Number | Standard (today) | Varsam |
|---|---|---|
| Build weeks' ramp, `TUNE.ramp.to` | 1.10 | 1.05 |
| Week growth, `COACH.weekGrowth` | +10 % | +5 % |
| A marathon's build weeks, `COACH.marathonGrowth` | +17.5 % | not used (+5 %) |
| Low-volume step, `NEXT.lowStepKm` | 2.5 km | 1.5 km |
| Block length, `BLOCK.maxWeeks` | 4 (3:1) | 3 (2:1) |
| Long-run ceiling, `NEXT.longCeiling` | 32 km / 180 min | 24 km / 150 min |
| Quality sessions | up to three ([second threshold](fartlek-second-threshold.md)) | one |
| Pain that holds progression, `injuryStop` | 8+, or 5+ on 3 days in 7; race phase only | 5+, or 3+ on 2 days in 7; every block |
| Pain veto, `READINESS.painVeto.level` | 8 | 6 |
| Pain deduction, `READINESS.pain.level` | 5 | 3 |

The spike rule (10 % over the longest run in 30 days) is already strict and stays. The pain limits follow the pain-monitoring model used in knee and Achilles rehab: pain up to about 3/10 during a run is acceptable if it has settled by the next morning.

## The one-tap pain question

The guards above only work if pain is logged, and a runner who mostly follows Garmin will not open the pain log. For Varsam, Fartlek asks about the recurring area in one tap: "Knät idag? 0–10" in the morning notification and after a synced run. A higher number than yesterday's counts as a rising area (already a readiness deduction).

## How it fits the code

- Per-runner overrides of `TUNE` already exist (`engine_tuning`, saved by an admin, used by the simulator). A profile is a stored setting whose preset is merged under those overrides.
- The guards outside `TUNE` (`COACH.weekGrowth`, `NEXT.longCeiling`, `READINESS` pain limits, `RACE_PHASE.injury`) become profile-aware, and only ever stricter than Standard.
- `injuryStop` today only holds the race phase. Varsam needs it to hold progression in every block ([race-specific phase](fartlek-race-specific-phase.md) says the planners read pain only through it).
- The simulator can run the same runner with each profile, so the cost of Varsam (lower peak week, slower long-run ladder) is shown before release.

## Passed over

- **A free slider for growth (5–10 %)**: this leaves the other guards at robust values, and it is a number a non-nerd can't judge.
- **Profiles by level (novice / intermediate / advanced)**: the data already knows the level, and a level that loosens guards breaks the rule above.

## Open questions

- **A beginner profile.** A new runner differs from an injury-prone experienced one: they need run-walk and time-based sessions more than low pain limits. Until run-walk is a session type, a beginner gets Varsam plus the engine's no-history start.
- **Age.** Older runners recover more slowly, which speaks for 2:1. Ask for an age band, or leave it to the injury questions?
- **Uphill quality and run-walk as session types** for Varsam: worth building, or later?
- **The values in the table** are a first proposal and should be checked against the simulator and [the engine's evidence](../research/fartlek-engine-evidence.md) before building.
