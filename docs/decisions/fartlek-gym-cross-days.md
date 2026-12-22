---
title: Fartlek asks which days gym and cross-training go on, and plans runs around them
summary: Skapa block has a step between the rhythm and the simulation that asks for gym days and cross-training days with minutes; the engine puts those sessions there, plans no run on them, keeps the quality session off the day after gym when another day will do, and never offers them as extra run days
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek asks which days gym and cross-training go on

Raised by the user on 2026-11-18, after [gym became its own session type](fartlek-gym-sessions.md); built 2026-11-25.

## The wizard

"Skapa block" with "Låt coachen föreslå" now has three steps:

1. **Utgångsläge**: where the runner stands and the rhythm (1:1, 2:1, 3:1), as before ([fartlek-skapa-block.md](fartlek-skapa-block.md)).
2. **Din vecka**: every weekday gets one role: rest, run, long run, gym or cross-training (with minutes), with the recommendation of at least one strength session a week. There is always exactly one long-run day: picking it on another day makes the old one a run day. A gym day right before the long run gets a note, not a block. The same editor replaces the run-day chips and the long-run-day select on the settings page, so the week is one setting in two places.
3. **Planera veckorna**: the simulation (with a line for the gym and cross-training days), the run-day question if needed, then the editor with gym and cross-training as sessions in every week.

"Bygg själv" skips step 2: the weeks start empty.

**Asked as three questions, not a role per day (decided 2026-12-15, Skymning redesign).** Two layouts were mocked for the step: **Din vecka**, seven rows with a five-way role control each (Vila, Löp, Lång, Gym, Annat), and **Dagar**, three short questions in order: which days you run (seven round day buttons), which of those is the long-run day, and gym and other training as one row each with day and minutes. The owner chose Dagar: it reads calmer on a phone, where 35 small segments were dense. What the role grid gave for free has to be kept by rules instead: a day picked as a run day is greyed out for gym and other training and the other way round, the long-run day can only be one of the run days. Dropping the long-run day as a run day moves the long run to the last run day left in the week, which the Långpass row shows at once; with no other run day the day can't be dropped. A day taken by one question shows dashed in the others. Built the same day in `client/weekdays.tsx` (`toggleDay`), for Skapa block, the start wizard and the settings page. The settings page uses the same three questions, so the week stays one setting in two places. *Amended the same day:* in Skapa block and the start wizard the week is asked on two screens, the days first (run days, gym, cross-training) and then "Vilken dag är långpasset?" among the run days alone; the settings page keeps all of it on one page. The step ends with "Visa förslaget". *Amended 2026-12-22:* on the settings page the questions are folded to one row each with the answer ("Gym · Mån · 45 min"), one open at a time. Open all at once they were seven questions with the weekdays repeated five times, on a page where one thing is changed at a time. Skapa block and the start wizard still ask them open.

## Rules

- **Stored in the settings** (`runDays`, `longRunDay`, `gymDays`, `crossDays` as weekday + minutes), not per block. The question is asked every time a block is created and prefilled with the last answer, which covers a winter with two gym days and a race season with one without a field per block. "Räkna om resten" and "Föreslå veckan" use the same days. *Passed over:* per-block columns, as the first plan suggested: more data and migrations for something the question already covers.
- **No run on those days.** The engine's run days are the settings' run days less the gym and cross-training days (all of them if that would leave none). The long-run day is never taken.
- **Placed as sessions.** Gym as a 60-minute `strength` session *(30, 45 or 60 since 2026-12-22, see below)*, cross-training as a `cross` session of the minutes given, in every week (lighter weeks too). Their load comes from the sessions, so the other-sports habit (`crossMin`) is 0 while any days are set and isn't counted twice. Around a race: nothing on race day or the day before, and neither gym nor cross-training later in the race week; gym waits for the rest days after a long race like running does.
- **Quality session not the day after gym, as a soft rule.** A day after gym counts as 1.5 days closer to the hard days when the threshold or race-phase session is placed, so it goes there only when every other day is worse. With only one free day it still goes there: the rule never makes a week unsolvable.
- **Never offered as an extra run day.** "Vi rekommenderar en löpdag till" leaves gym and cross-training days out of the days it offers.
- **Doubles, only when allowed.** A setting (`doubles`: off, after gym, after gym and cross-training; off by default) lets a short easy run (5 km, no strides, never quality) go on a gym day, or a cross-training day too, when a week wants more runs than its run days hold or its easy runs can't carry the rest. Only in build weeks, never the day before the long run. The user wanted gym only as the usual answer: cross-training (swimming) is the closest thing to a rest day in a hard week. When a week falls short and doubles are off, "Vi rekommenderar en löpdag till" also offers "Tillåt efter gym" (and "Efter gym och alternativträning"); when every day is taken it asks only that. The editors show a double as a small line under the day's gym session (shorter, longer, remove); `markDoubles` keeps the day's own session and its double apart.
- Planned gym sessions are now part of the weeks the editor and re-plan read (`workoutWeeks`), so a re-plan writes them back instead of dropping them.

## The length of a gym session

*Added 2026-12-22.* The engine wrote every gym session as 60 minutes. Planned gym load follows the minutes, so a runner whose sessions take 30 had double the gym load in the plan and in the form forecast. Now the runner picks **30, 45 or 60 minutes** (`gymMin`, 60 until chosen) beside the gym days, in Skapa block, the start wizard and the settings. It goes for all gym days; a single session can still be changed in its dialog, where a new gym session starts at the chosen length. Sessions already planned stay as they are. A gym session that is done counts its real time, as before.

The three questions: the setting says that the length decides the load (teaches); left alone, everything is as before (costs nothing); 60 is the default (never required).

## Reference week

Used as a test (`blockplan.test.ts`): gym Monday, swimming Thursday, a bike ride Saturday; runs Tuesday, Wednesday, Friday and Sunday. Every week gets gym on Monday and cross-training on Thursday and Saturday with no run, and the one threshold session lands on Wednesday or Friday, never Tuesday.

## Decisions on the way

- Settled 2026-11-18 with the user: **the planner doesn't suggest what to do in the gym**, only the recommendation and the days. The [gym module](fartlek-gym-module.md) suggests a template on the gym page.

## Open questions

- Whether gym should also keep the long run off the day after it. Today the long-run day is fixed by the settings, so the dialog only warns.
