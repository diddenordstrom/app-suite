---
title: Fartlek's block planner says what a week does, takes a quality day and re-plans from an edited week on save
summary: Each week gets a word from its end-of-week form (built), a too-heavy week offers two fixes, a quality day beside the long-run day in "Din vecka" takes the week's threshold session (replacing a keep toggle and then fixed sessions, both dropped the same day), saving after hand edits offers to re-plan the weeks after, and a phone list edits the key sessions
type: decision
status: accepted
updated: 2026-12-18
---

# Fartlek's block planner says what a week does, takes a quality day and re-plans from an edited week on save

Settled with the user on 2026-12-18, from mocks on a design canvas (phone and desktop). The question was what a runner still lacks to plan good weeks themselves. The block editor ([`client/blockeditor.tsx`](../../apps/fartlek/src/client/blockeditor.tsx), used by Skapa block, Ändra block and Räkna om resten) already has live numbers, charts, before → after and locked race days, so this adds to it rather than building a second planner. The week's word is built (2026-12-18). Keeping a session from its sheet was built the same day and taken out again after a UX review (below); a quality day in "Din vecka" takes its place and is built (2026-12-18). The two fixes, re-planning on save and the key-session list are not built.

## Decided

- **A word per week** from its form at the end of the week, as a share of fitness ([form as a share of fitness](fartlek-form-relative.md)): *Vilsam* above −10 % (first *Lugn*, renamed because it sat right above the session type *Lugnt*), *Bygger* −10 to −25 % (the build band), *Tung* −25 to −30 %, *För tung* under −30 % (the engine's floor, `underFloor`). Only För tung uses the warning colour, and it shows as a "!" on the week's tab on phones so the week is easy to find (a shape, not only a colour). The raw "form lägst / slut" line goes.
- **The word shows in Plan · vecka too**, in the week column, for weeks that are not over and have sessions planned. A week that is over has its status instead, so the column never carries two verdicts. Plan and the editor count form the same way (what was run, the planned sessions, the other-sports habit), and the editor shows form as a share of fitness everywhere, so a week reads one word and one number in both places.
- **A too-heavy week offers two "Prova"**, each with the form and km it gives ("Tisdag: tröskel → lugnt 8 km · formen −25 %"), and "Behåll veckan som den är". Nothing changes until the runner picks one ([the three-question test](fartlek-roadmap.md#the-test-for-every-new-feature)).
- **A quality day in "Din vecka", beside the long-run day.** The need is real (club intervals on Thursdays, a long run with friends on Saturdays), and it is about days, not sessions. The long-run day already exists as a setting; the quality day joins it, picked among the run days, with "Fartlek väljer" as the default (today's rule: the run day furthest from the long run). The engine puts the week's threshold session on it and no other hard session the day before or after; length and outline follow the threshold ladder, and a lighter week shortens it as today. A club session run instead is logged as usual and compared with the plan. The suggestion says where the key sessions went and why ("Tröskel på torsdag, din kvalitetsdag"). Like the long-run day, it is a setting, not per block.
- **Why not fixed sessions** (sketched and dropped the same day). Fixed sessions per weekday, with their own type, name, length and time of day and two allowed on a day, raised questions without a good answer (should a fixed long run grow, what does a lighter week do to a fixed quality session) for a need that two fixed days cover. Fixing only the day lets the long run grow on its ladder and the threshold session follow its own, with no new concept, nothing to overwrite and doubles working as before. Own names ("Klubbintervaller") can come later if they are missed.
- **Doubles work as before** ([volume and doubles](fartlek-volume-doubles.md)): at most two sessions a day, the second a short easy run where the doubles setting allows it, never on the quality day or the long run's day. The block editor and Plan show a day's two sessions in one cell, the second under the first, as the editor already does.
- **Why not a keep toggle on the session** (built and taken out the same day, 2026-12-18). A UX review against the user's UI/UX Playbook and the three-question test found it failed two of them: it taught nothing (a lock is a control, not knowledge), and "Behåll varje [weekday]" silently replaced planned sessions in later weeks with copies that "Får ändras" could not undo (four long runs of 15–19 km became 13 km in the demo). It was also hard to find, added a lock concept, and bent the engine's weeks after the fact instead of planning around the kept days. "Behåll det här passet" alone was taken out too, so fixed points live in one place.
- **Re-plan from an edited week, asked on save.** Editing does not interrupt: the runner may move twenty things. When "Spara" is pressed and a week was changed by hand, a step asks whether to re-plan the weeks after the first changed week from it, listing what stays (the key days, away periods, the runner's own edits) and each week before → after with a reason. "Spara utan att räkna om" is always there.
- **Key sessions across the block on phones**: a list of the block's weeks with the long run (or the threshold session) per week, a stepper each, and the 30-day cap as a tick ([key sessions first](fartlek-key-sessions-first.md)). On phones the editor otherwise shows one week at a time.
- **Desktop** keeps the weeks-as-columns grid and adds the word and form to each week's head, hatched away days, and beside it the end-of-week form per week against the band and floor, the heavy week with its two fixes, and the runner's key days.

## Three questions

- **The week's word.** Teaches: partly; the word and its number say how hard the week is, not yet why (the ⓘ under Open). Ignoring it costs nothing: it is text. Works untouched: yes, it comes by itself.
- **Quality day.** Teaches: the suggestion says where the threshold session and the long run went and why. Ignoring it costs nothing: "Fartlek väljer" is the default and plans as today; nothing is overwritten. Works untouched: yes.
- **The keep toggle** (removed) failed the first two; **fixed sessions** (dropped) passed but were more than the need, see above.

## Built (2026-12-18)

- **The word** is `weekWord` in [`shared/coach.ts`](../../apps/fartlek/src/shared/coach.ts), read on the whole percent shown (as `underFloor`); "Tung" starts under `WEEK_WORD.heavyFrom` (−25 %), which has no other use in the engine. The block editor shows it under each week's growth, with the "!" on the phone tabs. Plan · vecka shows it in the week column from `formPct` on each week of `/plan`: form the day after the week, from what was run, the planned sessions from tomorrow on and the other-sports habit (null for a week that is over or has nothing planned).
- **The quality day** is the setting `qualityDay` (`user_settings.quality_day`, null = Fartlek picks), asked in Skapa block's long-run screen and in settings beside the long-run day, not in the start wizard (Fartlek picks there). The week editor lets go of it when the day stops being a run day or becomes the long run's. In `build` ([`shared/distribute.ts`](../../apps/fartlek/src/shared/distribute.ts)) the week's first quality session without a day of its own (the threshold session, or a small week's fartlek) gets the quality day when it is a run day other than the long run's, and the rest are placed around it as around any hard day; the race phase's sessions keep their own days. Week and block suggestions both use it, and their last line says "tröskeln på {dag}, din kvalitetsdag".

## Open

- "Föreslå veckan" should use the quality day too, as it uses the long-run day ([suggest a week](fartlek-suggest-week.md)).

- How the two fixes are chosen: probably the dial's own steps (an easy run in place of the second quality session, a shorter long run), evaluated with `evaluateBlock`, keeping the two that land in the band.
- An ⓘ on the week's word that says what pulls the week down, so it teaches as well as labels.
