---
title: Fartlek onboarding for new runners: the start wizard ends in a plan
summary: Finishing the start wizard makes the first block straight away (the engine's suggestion with every default), so a new runner lands on Home with sessions planned instead of in "Skapa block"; what comes next for runners who are not self-coached
type: decision
status: accepted
updated: 2026-12-23
---

# Fartlek onboarding for new runners

Settled in a chat on 2026-12-11, when runners who are not self-coached (beginners, people training together towards a spring half) started asking for Fartlek. The [start wizard](fartlek-light-mode.md) already asked level, approach, race, week and data source, but ended without a plan: the runner landed in "Skapa block" (a block, a rhythm, an editor) or in Settings with a key to paste. Compared with Runna, whose questionnaire ends in a ready plan, that was the biggest gap.

*2026-12-18:* the runners to design for are those with a half or a marathon booked who want the numbers, not people who have never run; "new runner" here means new to Fartlek. See [who Fartlek is for](fartlek-audience.md).

## Decision

- **The wizard ends in a plan.** On finishing, it makes the first block the way "Skapa block" would with every default taken: `GET /plan/block-suggest` from the default start (the running week when it is empty, else next week), 2:1 for a careful runner and 3:1 otherwise, counted back from the A race when there is one, then `POST` of exactly that suggestion ([autoplan.ts](../../apps/fartlek/src/client/autoplan.ts)). The same engine and the same write as the dialog, so nothing new to keep in step.
- **Not when a block is already running or ahead** (the wizard started again from Settings, or the demo), and not when the race phase must ask about race paces first: then nothing is written and "Skapa block" opens as before. A failed write never stops the wizard.
- **Where it lands:** "Jag loggar själv" goes to Home (today's session); a watch goes to Settings to connect, as before; "Visa mig runt" starts the tour. The plan is made from the runner profile. A runner whose history comes in afterwards can re-plan the block from Plan.
- **Races are picked, not typed**: see [race catalogue](fartlek-race-catalog.md).

## The watch first (2026-12-13)

A runner with a watch shouldn't have to answer what the watch already knows. So the wizard asks right after the welcome page:

- **"Springer du med klocka?"** with why it helps (the plan starts from how they actually train, today's form is worked out). **Nej, jag loggar själv** gives the questions as before, starting with the level.
- **Ja** opens **Koppla din klocka** in the wizard itself, no detour through Settings: intervals.icu first with a green **Rekommenderas** pill (it takes Garmin, Coros, Polar, Suunto and Wahoo, and Garmin's personal API refuses the server for days at a time, see [connections](fartlek-connectors.md)), Garmin second. The key form is inline; intervals.icu is connected and its pull turned on in one go.
- **Consent before the key.** Above the key field a box says what Fartlek reads (runs, heart rate, HRV, resting heart rate, sleep), what it sends (intervals.icu: upcoming workouts, so they reach the watch; Garmin: nothing), that intervals.icu is a separate service with its own terms, that the key is stored encrypted, and that connecting is the consent and can be withdrawn under Settings. The full privacy text from Settings folds out there, since Settings can't be opened during the wizard. The button says **Koppla och godkänn**.
- **Connected → no level question.** The first sync starts quietly (`/sync?auto=1`, so no run opens behind the wizard) and the first block waits up to 20 s for it, so the plan starts from the runs and the profile's start km only matter without history. **Senare** goes on without a watch and asks the level; the end then opens Settings on the connections, as before.
- Approach, race, week and gym are still asked: a watch doesn't know them.
- **A whole page on phones** (`Dialog` `fullScreen` in [packages/ui](../../packages/ui/src/Dialog.tsx)), with the buttons fixed at the bottom. A bottom sheet read as something to swipe away. On larger screens it stays a centred card.

## Found on the way

- A beginner's first, lighter week (8 km a week from the profile) left the long run at 0 km after the threshold session, and the server refused to save the block, so a new beginner could not use "Skapa block" either. A run under 0.5 km is now left out when a week is built (`build` in [nextweek.ts](../../apps/fartlek/src/shared/nextweek.ts)).

## The first week (2026-12-23)

Found by walking a new runner through the first days, with and without a watch, against a stand-in for intervals.icu. The wizard held; what came right after it didn't.

- **The first long run isn't questioned by the plan's own short runs.** Home offered to cut the first plan's long run because "your longest run in the last 30 days" was the easy run planned the day before. The profile's longest run (`PROFILES`), which the first block is planned from, now counts in the 30-day check as an assumed point the day before the first run (`assumedPoint` in [blocks.ts](../../apps/fartlek/src/shared/blocks.ts)). It ages out 30 days after that run, and a warning that rests on it says so.
- **What was run before a plan was made never fills it.** A plan made on a Wednesday counts Tuesday's run as done, and then Tuesday's run ticked off Thursday's session. A session written by a suggestion keeps the day it was made (`workouts.planned_on`), and matching skips activities before it. Sessions added by hand, linked by hand, or moved to before that day match as before.
- **The threshold set on intervals.icu is offered.** The wizard shows it once connected, ticked, and saves it before the first plan, so threshold sessions reach the watch with a pace. Home has "Leta på intervals.icu" while no threshold is set. A heart rate without a pace is not offered. Never saved unseen, and never over a threshold Fartlek already has.
- **The run days are filled in from the runs** (`habitDays` in [habits.ts](../../apps/fartlek/src/shared/habits.ts)): as many days as in a normal week of the last eight, on the weekdays run most, and the long run where the week's longest usually is. At least four weeks with runs, else the profile's days. Only in a new runner's wizard, and never over days they have changed.
- **HRV counts without Garmin's baseline**, see [today's form](fartlek-readiness.md).

Three questions ([roadmap](fartlek-roadmap.md#the-test-for-every-new-feature)): it teaches (the threshold is shown with what it means, the days with where they come from); ignoring it costs nothing (untick, change, or press on); and a runner without a watch meets none of the new questions.

## Next (agreed in the chat, not built)

1. **"How did it feel?" as easy / just right / hard**, stored as session RPE 3 / 5 / 8 so load counts as now; the 1–10 scale stays behind "more exact".
2. **A notification after the run**: with a watch when the run syncs (dropped 2026-12-12: it would mean polling the source, see [notification after a run](fartlek-post-run-push.md)), without one in the evening ("Did you run today?" → done, then the feel question). iPhone web push has no action buttons, so the notification opens the app on the question.
3. **Hide, not grey out, what needs a watch** when there is none, with one line linking to Connections. This would reverse "greyed out, not hidden" in [light mode](fartlek-light-mode.md); still to decide.

## Open

- ~~Whether a beginner should get easy runs only for the first weeks.~~ Dropped 2026-12-11: easy runs only would bore a new runner, so the first block keeps its threshold session. *Changed 2026-12-13:* weeks under 20 km get a fartlek instead of a threshold session, which keeps the point (not only easy runs), see [training styles](fartlek-training-styles.md) (the one method for every runner, [goal to plan](fartlek-goal-to-plan.md)).
- ~~**Strava as a source of runs**~~ (no HRV, sleep or resting HR). Dropped 2026-12-11: the single-athlete limit makes it a source for one runner. Passed over twice before ([connections](fartlek-connectors.md), [calendar feed](fartlek-calendar-feed.md)) because runners with a watch already reach Fartlek through Garmin or intervals.icu. Runners who only record with the Strava phone app change that; the cost is the paid developer tier, the single-athlete limit until Strava reviews the app, and its terms on data use.
