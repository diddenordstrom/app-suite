---
title: "Fartlek: a sick mode and a minimum week, so a missed week doesn't feel like failing"
summary: The pause flow for illness, injury and no energy is built, with the floor and a first week back at 70 % offered on Idag. A "Jag är sjuk" button any day asks how ill the runner is (above or below the neck), recommends rest or walks, re-plans the race at once and says honestly what the week costs; every week gets a low floor that counts as done, and a walk may stand in for a zone 2 run as done but not as load; a followed plan is still celebrated, a miss is shown neutral
type: decision
status: accepted
updated: 2026-12-23
---

# Fartlek: a sick mode and a minimum week

Settled in a chat on 2026-12-17; this page is the brief. The first part is built (2026-12-18, see "Built so far" below).

## Why

Runners who like following a plan as it is laid out tend to stop opening the app when they get ill: the week shows as struck sessions, a coral band and a falling form curve, so the app reads as a list of what they failed to do. Fartlek's idea is the opposite, the big picture over session by session, and getting out and moving at all is what matters. The engine already forgives (the [Monday check-in](fartlek-adaptive-engine.md) asks why, "sjuk" pauses and repeats the week, km are never made up), but what the app shows still punishes. The aim: a runner who is ill or away still wants to open the app, and coming back is easy.

## Decided

### Celebrate what was done, keep misses neutral

The green tick for a session run as planned stays: the reward of having followed the plan is real motivation and is not taken away. What changes is the other side: a missed session is not struck through or shown in red or coral. Reward without punishment. Red stays for things that need action, such as pain. Words follow: "vilade" or "pausad vecka" rather than "missad" where a reason is known.

*Passed over:* showing the plan only forward and only what was done backward. It would remove the miss, but also the satisfaction of seeing a plan kept.

### A minimum week

Every week has a floor beside the full plan, low enough to reach in a messy week, that marks the week as done. The floor is what keeps fitness, not what builds it: cutting how often and how long one trains by a third to two thirds keeps VO2max as long as each session's intensity stays (Neufer 1989), while cutting the intensity loses it (Hickson et al. 1985), and a week of full rest costs little and comes back quickly. So the floor for a healthy, busy week is short, with one short quality session in it; the floor when ill is rest (below).

**A walk may stand in for a zone 2 run.** It counts as done (the week's tick, the habit), not as training load: it does not feed the long-run ladder, the weekly km, fitness or form, so the plan doesn't grow on km that weren't run. Two separate things: "you kept at it" and "this built fitness".

### "Jag är sjuk", any day

A button on Home any day, not only Monday's check-in (which keeps "sjuk" as a reason). It asks how ill, by the above-the-neck rule:

| Level | Examples | Recommendation |
|---|---|---|
| Above the neck | runny nose, blocked nose, mild sore throat | Walks in place of zone 2 runs, skip the key sessions until feeling well. |
| Below the neck, whole body | fever, aches, chills, chest cough, a heavy cold | Rest completely until a couple of days after the fever is gone. Say clearly why: training with a fever can, rarely, inflame the heart muscle and leave lasting damage. |

While sick mode is on, the plan and form numbers step back, and pushes ([morning](fartlek-morning-push.md), [post-run](fartlek-post-run-push.md)) are silent. On the way back, the first week follows the existing re-entry (70 %, see [real life in the matrix](fartlek-edge-life.md)), and the first run back is celebrated as that, not measured against the plan.

### Re-plan at once, and say honestly what it costs

Pausing re-plans the race road straight away, with one tap to accept, and says what changed: *"Du har inget att ta igen. Toppveckan blir 52 km i stället för 56 och du når fortfarande loppet."* Two rules:

- **Computed, never a fixed line.** "Det påverkar inte ditt mål" is shown only when the re-plan shows it. A week far from the race usually costs nothing; three weeks before a marathon it does, and the text says so. Honest forward, kind backward.
- **Nothing is caught up.** As already decided ([adaptive engine](fartlek-adaptive-engine.md), [race plan skeleton](fartlek-race-plan-skeleton.md)): after illness km are never made up. The comfort is "nothing to catch up", not "you can train it back".

A line on fitness may say that a week of rest costs little and that it comes back fast. Don't promise "nothing": highly trained athletes who stop completely lose about 7 % of VO2max in the first two to three weeks and about 16 % by two to three months, the fall fastest in the first month (Coyle et al. 1984). The early part is mostly a smaller stroke volume (less blood plasma), which returns within days of training again.

### A streak that a pause freezes

A streak stays: it motivates. It counts weeks in a row where the week's floor was met, not sessions, so one missed run never breaks it. A paused week (ill, injured, away) **freezes** the streak instead of breaking it. Beside it, active weeks over the last twelve ("11 av 12") give the big picture.

### Injury: the engine offers it

The injury mode is offered on Idag, not only chosen: on the same limit the race phase already uses (`injuryStop` in [racephase.ts](../../apps/fartlek/src/shared/racephase.ts)), pain at 8 or more once in the last 7 days, or at 5 or more on three different days of them. A single bad day never triggers it. The card shows the logged levels and asks; "Det är inget" closes it. In injury mode: no running while it hurts, other training as the floor (bike, cross-trainer, upper-body gym, walks if painless), when to see a physio, and the race as scenarios ("back in 1, 3 or 6 weeks") since nobody knows how long an injury takes. Idag asks for the pain each day and shows the way back in steps: pain-free in daily life, a pain-free walk, a test jog, back in the plan at 70 %.

### Away: the life calendar, shown kindly

Travel is already in the engine ([life calendar](fartlek-life-calendar.md)). What is new is how Idag shows the days: "Bortrest · dag 6 av 12", today's run offered as optional, the floor (where walks count), and what happens back home. An unplanned trip goes through "Vad händer?" and is saved as a period afterwards.

### Words first, the number behind

Scales the runner answers become four words, each stored as the number the engine already reads, so rules and charts are unchanged. A number from 1 to 10 is hard to give; one of four words is quick and means the same each day.

| Scale | Words | Stored as | Why those numbers |
|---|---|---|---|
| Pain (everywhere: "Ont …?" Nej, then on Ja) | Märks knappt, Känns när jag springer, Ändrar hur jag springer, Kan inte springa | 0 for Nej, then 2, 4, 6, 8 | the pain signal and the three-day injury limit count from 5, the veto and the one-day limit from 8 |
| Soreness (check-in) | Ingen, Stel, Öm, Mycket öm | 1, 2, 3, 5 | today's form deducts from 3 |
| Effort (sRPE) | Lätt, Lagom, Hårt, Max | 3, 5, 8, 10 | the anchors `rpeIntensity` in [load.ts](../../apps/fartlek/src/shared/load.ts) is written for |
| Last third | Tom, Seg, Okej, Stark | 2, 4, 7, 10 | |
| Stomach | Lugn, Lite, Mycket | 0, 4, 8 | asks which symptom only when not calm |

"Exakt 1–10" under effort opens the numbers for those who want them, and the app remembers the choice. No setting: a setting is two paths to build and explain for a choice made once, and sRPE only sets the load of a run with no pace or heart rate.

**The check-in is one tap.** It opens on "Som vanligt"; "Något känns" unfolds soreness and pain, and weight is a quiet "Lägg till vikt". Skipping the check-in costs nothing: today's form is computed without it. After a run only effort is asked by default; the last third, stomach and pain sit behind "Mer". This follows the [three-question test](fartlek-roadmap.md#the-test-for-every-new-feature).

**Pain moves into the check-in.** Pain is logged per run today, which an injured runner who doesn't run never reaches. The check-in gets "Ont någonstans?" beside soreness: yes asks where and how much, and the answer goes to the pain log, not to soreness. The same four choices are offered after a run.

*Changed on 2026-12-21:* the pain words were first Inget, Lite, Ont, Kan inte springa (0, 3, 5, 8). They now describe what the pain does to running, which is easier to answer the same way each day; "Inget" is gone because "Nej" already says it. From "Ändrar hur jag springer" a day counts toward the injury limit (three such days in seven offer injury mode); "Kan inte springa" offers it at once. Each choice shows what it does to the plan and the number behind it. The same question, with the same look, is asked everywhere pain is: the check-in, injury mode's daily question on Idag ("Ont i knät idag?", where Nej logs 0) and the pain log for a run. Older entries (0, 3, 5, 8 or a typed number) are read with the same limits: 1–3 Märks knappt, 4 Känns när jag springer, 5–7 Ändrar hur jag springer, 8 and up Kan inte springa. A test jog that hurt logs Ändrar hur jag springer (6).

**Three questions (pain in the check-in).** 1. It teaches: each level says what it does to the plan, with the number (2, 4, 6, 8 of 10). 2. Ignoring it costs nothing: "Nej" is enough, the row can be skipped, and nothing in the plan changes in the check-in; a later injury offer always has "Det är inget". 3. Works without it: a check-in with no answer is saved as before.

### The Plan view shows pauses too

A pause, an injury or a trip shows in Plan the same way as on Idag, on the phone and on desktop:

- **Paused sessions stay, muted.** A dotted outline in place of the session's colour and the word "Pausat" with the reason. Never struck through, never red, never caught up.
- **A period is a named band** across its days ("Pausad · sjuk", "Bortrest · bara lugnt"), with an icon, so it never rests on colour alone. Planned is dashed, done is filled; coral is today only.
- **The week view** opens with a card saying what is going on and how to end it ("Pausad sedan tisdag · sjuk", "Avsluta paus"), and shows the next week as re-planned ("återstart, 70 %"). In injury mode the week lists the alternatives in place of the runs, with the way back beside it on desktop.
- **The month view** shows the bands and has "Planera bortrest" to mark a trip ahead in the [life calendar](fartlek-life-calendar.md).

## One pause flow for every reason (mocked 2026-12-17)

Mocked on the page "Sjukläge" of the Claude Design canvas **"Fartlek redesign – Nästa och identitet"**, in the Skymning look: the pause sheet, how ill, the recommendation with the re-planned race, Idag in sick mode, a week with a head cold and its floor, and the first run back with the streak and active weeks; then three injury screens, two for travel, the check-in and post-run log with the word scales, and Plan (week and month) on phone and desktop.

Illness, injury, travel and no energy share one flow: the button opens "Vad händer?" with Sjuk, Ont eller skada, Bortrest and Ingen ork, and only the recommendation differs. Injury asks where it hurts and keeps running out while it hurts, with other training as the floor; travel keeps the floor, where walks count, and is best marked ahead in the [life calendar](fartlek-life-calendar.md); no energy asks nothing more and offers only the floor. All four re-plan at once, catch nothing up, and compute what they say about the race.

## Built so far (2026-12-18)

The pause flow for illness, the first slice:

- **"Pausa" on Home** opens "Vad händer?" with Sjuk and Bortrest. Bortrest opens the existing life-calendar dialog. Ont eller skada came the same day and Ingen ork on 2026-12-23 (below).
- **Sjuk** asks above or below the neck ("Vet inte" picks the careful one), then shows the recommendation, how many of this week's sessions the pause stops, "nothing to catch up" and the line on fitness. The honest re-plan text about the race ("Toppveckan blir 52 km i stället för 56") is **not** shown yet: until it is computed, the sheet says nothing about the race at all.
- **A pause is a life-calendar period with a reason** (`away_periods.reason`, [pause.ts](../../apps/fartlek/src/shared/pause.ts)): above the neck is read as no runs (gym and other sport are fine), below the neck as off days. The race skeleton reads it at once, like any period.
- **Its end is a guess that the runner moves.** Illness has no known end, so a pause starts today with a short end (3 days above the neck, 4 below) and Idag asks every day: "Fortfarande sjuk" keeps it on at least 2 or 3 more days, "Feberfri idag" ends it two fever-free days on, "Frisk igen" or "Avsluta sjukläge" ends it yesterday. At most 42 days; longer is a break for the life calendar.
- **The planned sessions on its days are skipped with the reason `sick`**, so the block re-plan's existing rule (nothing caught up after illness) applies, and the Monday check-in already counts them. Ending early puts the sessions from today on back to planned. A week short only because of such sessions is **Pausad**, not "Lite efter".
- **In Plan, nothing is struck through any more**: a session not run is muted, and a paused one reads "Pausat · sjuk" (or "Pausat · skada"). The week list on Idag shows paused sessions muted with "Pausat", never as late, and the week's bars don't count them as planned km.
- **Idag in sick mode** replaces today's session and form with rest framed as training, "Hur mår du idag?", what holds while resting, and the week's runs before the pause. The morning push is silent while paused (a post-run push doesn't exist yet); Idag says "Notiser pausade" only when a morning push would have gone out (a time set and a device subscribed). A head cold reads "Fortfarande förkyld" and "Avsluta pausen", a fever "Fortfarande sjuk" and "Avsluta sjukläge".

### Injury mode (built 2026-12-18)

- **Offered on Idag** on `injuryStop`'s limit, with the area that has the most days among the pain that counted and the last five days as words. While it stands, the other suggestions on Idag wait (one suggestion at a time). "Det är inget" closes it until pain is logged on a later day (`injury_offers`); ending an injury pause closes it the same way, so the pain that started the pause doesn't offer it again at once.
- **"Ont eller skada" in the pause sheet** asks where it hurts (the pain log's areas), then shows no running while it hurts, the other training (bike or cross-trainer, upper-body gym, walks, each only if it doesn't hurt), and when to see a physiotherapist. The race scenarios ("back in 1, 3 or 6 weeks") are **not** shown until they are computed.
- **The engine reads an injury as no runs**, like a head cold: gym and other sport stay planned, the runs are skipped with the reason `injury`. The area is kept in the period's `label`.
- **Idag asks "Ont i knät idag?"** with the app's one pain scale (Nej is 0; on 2026-12-21 it replaced Inget, Lite, Ont, Kan inte springa: 0, 3, 5, 8). The answer goes to the pain log for the area and replaces that day's earlier no-run entry for it, so the last answer of a day counts. Each answer keeps the pause on at least three more days, since only the test jog ends it.
- **The way back** is counted from the answers since the pause began: the first day at Märks knappt or less is "Smärtfri i vardagen", the next ones the pain-free walk, and after three days in a row the test jog is offered. "Det gick bra" ends the pause and the sessions from today come back; "Det gjorde ont" logs Ändrar hur jag springer and the way starts over. A day not answered breaks the row.

**Pain and soreness as words in the check-in (built 2026-12-21):** "Ont någonstans?" in the check-in writes one pain-log entry for the day (no run attached), replaced when the runner checks in again the same day; "Nej" removes it. Soreness is the four words above.

### The first week back, and the floor (built 2026-12-23)

**The first week back at 70 % is an offer, never automatic.** When a pause is over, Idag shows the planned sessions of the seven days after it, before → after, with "Gör veckan lättare" and "Behåll planen" ([backweek.ts](../../apps/fartlek/src/shared/backweek.ts), [back.ts](../../apps/fartlek/src/server/back.ts)).

- It eases the runner's own sessions with the same rules as a lighter copied week ([repeat week](fartlek-repeat-week.md)): days stay, amounts go down, hard sessions keep their effort with fewer reps. Hard sessions in the first three days become easy, since the first runs after a fever or an injury are the ones to be careful with.
- After a fever or an injury it is always offered; after a head cold or no energy only from four paused days, since a shorter stop takes nothing. Never with a race in the week.
- The week's km target follows, so an eased week isn't read as one that fell short. "Ångra" stays on Idag all week; a session run or edited since is left alone. A new pause in the eased week first puts the plan's own sizes back, so the next one isn't 70 % of 70 %.
- The three days and the four days are judgement, not taken from a study.

**The floor is shown, never planned** ([floor.ts](../../apps/fartlek/src/shared/floor.ts)): the least that keeps fitness without loading a body that needs rest. It stands in the pause sheet and on Idag while paused.

| Pause | Floor |
|---|---|
| Whole body (fever) | Rest. No session helps. |
| Head cold | Two walks of 20 minutes, if the runner feels like it |
| Injury | Two sessions on a bike or cross-trainer, a few brisk minutes in one, only if it doesn't hurt |
| No energy | Two easy runs, a few brisk minutes in one if the legs want to; a walk counts |

The size is a third of the runner's usual running time over the four weeks before the pause, in two sessions of 20–40 minutes. That is the low end of the reduced-training studies below, which cut by a third to two thirds; the brisk minutes are there because intensity is what holds VO2max. Idag says what is done ("1 av 2 gjorda", "Golvet är nått") and never what isn't.

**Ingen ork** is a pause like the others: the runs are skipped with the reason `tired`, nothing is caught up, and Idag asks each day. It says to talk to a doctor when it lasts more than two weeks. A session skipped as tired, from the Monday check-in too, now reads "Pausat" like one skipped as sick.

**Three questions.** 1. It teaches: the week is shown before → after with why, and the floor says why short and brisk is enough. 2. Ignoring it costs nothing: "Behåll planen" closes the offer, undo is there all week, and a floor not met is never mentioned. 3. It works untouched: without an answer the plan comes back as it was.

## Open

- **The form curve over-punishes a break.** The 42-day fitness falls about 30 % in two weeks, far more than real fitness does ([real life in the matrix](fartlek-edge-life.md)), so a sick week looks like a collapse on the chart. Fix the model, or show the drop differently during and after sick mode.

## Sources

Looked up on 2026-12-17 (abstracts and secondary summaries, not every full text). Cite these, in these forms, in any app text.

- **Myocarditis and sudden death:** Wesslén L et al., "An increase in sudden unexpected cardiac deaths among young Swedish orienteers during 1979–1992", *Eur Heart J* 1996;17:902–910. Sixteen deaths, myocarditis often found at autopsy. The Swedish example for "don't train with a fever".
- **Return to sport after myocarditis:** Pelliccia A, Sharma S et al., "2020 ESC Guidelines on sports cardiology and exercise in patients with cardiovascular disease", *Eur Heart J* 2021;42:17–96 (doi:10.1093/eurheartj/ehaa605): no moderate to high intensity exercise for 3–6 months after confirmed myocarditis. The guideline's own wording on training with a fever was not found; app text says the general rule (rest with a fever or whole-body symptoms) and points to Wesslén for why.
- **The neck check:** Eichner's rule (symptoms below the neck rule out hard exercise; above the neck may be less serious), first in *Runner's World* 1992 and repeated in his GSSI Sports Science Exchange article "Contagious infections in competitive sports". His 1993 *Physician and Sportsmedicine* paper "Infection, immunity and exercise" is a separate piece.
- **Light exercise with a head cold:** Weidner TG et al., "The effect of exercise training on the severity and duration of a viral upper respiratory illness", *Med Sci Sports Exerc* 1998;30(11):1578–1583. Moderate exercise during a rhinovirus cold did not change how bad or how long it was.
- **Detraining:** Coyle EF et al., "Time course of loss of adaptations after stopping prolonged intense endurance training", *J Appl Physiol* 1984. Secondary summaries put the 7 % at day 12 or day 21; say "the first two to three weeks".
- **Reduced training:** Hickson RC et al., "Reduced training intensities and loss of aerobic power, endurance, and cardiac growth", *J Appl Physiol* 1985 (cutting intensity loses VO2max); Neufer PD, "The effect of detraining and reduced training on the physiological adaptations to aerobic exercise training", *Sports Med* 1989 (cutting frequency or duration by a third to two thirds keeps it if intensity stays). Mujika & Padilla 2000 was not confirmed and is left out.
