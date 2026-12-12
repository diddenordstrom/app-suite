---
title: Fartlek onboarding for new runners: the start wizard ends in a plan
summary: Finishing the start wizard makes the first block straight away (the engine's suggestion with every default), so a new runner lands on Home with sessions planned instead of in "Skapa block"; what comes next for runners who are not self-coached
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek onboarding for new runners

Settled in a chat on 2026-12-11, when runners who are not self-coached (beginners, people training together towards a spring half) started asking for Fartlek. The [start wizard](fartlek-light-mode.md) already asked level, approach, race, week and data source, but ended without a plan: the runner landed in "Skapa block" (a block, a rhythm, an editor) or in Settings with a key to paste. Compared with Runna, whose questionnaire ends in a ready plan, that was the biggest gap.

## Decision

- **The wizard ends in a plan.** On finishing, it makes the first block the way "Skapa block" would with every default taken: `GET /plan/block-suggest` from the default start (the running week when it is empty, else next week), 2:1 for a careful runner and 3:1 otherwise, counted back from the A race when there is one, then `POST` of exactly that suggestion ([autoplan.ts](../../apps/fartlek/src/client/autoplan.ts)). The same engine and the same write as the dialog, so nothing new to keep in step.
- **Not when a block is already running or ahead** (the wizard started again from Settings, or the demo), and not when the race phase must ask about race paces first: then nothing is written and "Skapa block" opens as before. A failed write never stops the wizard.
- **Where it lands:** "Jag loggar själv" goes to Home (today's session); a watch goes to Settings to connect, as before; "Visa mig runt" starts the tour. The plan is made from the runner profile. A runner whose history comes in afterwards can re-plan the block from Plan.
- **Races are picked, not typed**: see [race catalogue](fartlek-race-catalog.md).

## Found on the way

- A beginner's first, lighter week (8 km a week from the profile) left the long run at 0 km after the threshold session, and the server refused to save the block, so a new beginner could not use "Skapa block" either. A run under 0.5 km is now left out when a week is built (`build` in [nextweek.ts](../../apps/fartlek/src/shared/nextweek.ts)).

## Next (agreed in the chat, not built)

1. **"How did it feel?" as easy / just right / hard**, stored as session RPE 3 / 5 / 8 so load counts as now; the 1–10 scale stays behind "more exact".
2. **A notification after the run**: with a watch when the run syncs (dropped 2026-12-12: it would mean polling the source, see [notification after a run](fartlek-post-run-push.md)), without one in the evening ("Did you run today?" → done, then the feel question). iPhone web push has no action buttons, so the notification opens the app on the question.
3. **Hide, not grey out, what needs a watch** when there is none, with one line linking to Connections. This would reverse "greyed out, not hidden" in [light mode](fartlek-light-mode.md); still to decide.

## Open

- ~~Whether a beginner should get easy runs only for the first weeks.~~ Dropped 2026-12-11: easy runs only would bore a new runner, so the first block keeps its threshold session (the one method for every runner, [goal to plan](fartlek-goal-to-plan.md)).
- ~~**Strava as a source of runs**~~ (no HRV, sleep or resting HR). Dropped 2026-12-11: the single-athlete limit makes it a source for one runner. Passed over twice before ([connections](fartlek-connectors.md), [calendar feed](fartlek-calendar-feed.md)) because runners with a watch already reach Fartlek through Garmin or intervals.icu. Runners who only record with the Strava phone app change that; the cost is the paid developer tier, the single-athlete limit until Strava reviews the app, and its terms on data use.
