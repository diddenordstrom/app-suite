---
title: Fartlek's block planner says what a week does, plans around fixed sessions and re-plans from an edited week on save
summary: Each week gets a word from its end-of-week form (built), a too-heavy week offers two fixes, fixed sessions per weekday are set in "Din vecka" and planned around from the start (replacing a keep toggle in the session sheet, built and dropped the same day), saving after hand edits offers to re-plan the weeks after, and a phone list edits the key sessions
type: decision
status: accepted
updated: 2026-12-18
---

# Fartlek's block planner says what a week does, plans around fixed sessions and re-plans from an edited week on save

Settled with the user on 2026-12-18, from mocks on a design canvas (phone and desktop). The question was what a runner still lacks to plan good weeks themselves. The block editor ([`client/blockeditor.tsx`](../../apps/fartlek/src/client/blockeditor.tsx), used by Skapa block, Ändra block and Räkna om resten) already has live numbers, charts, before → after and locked race days, so this adds to it rather than building a second planner. The week's word is built (2026-12-18). Keeping a session from its sheet was built the same day and taken out again after a UX review (below); fixed sessions in "Din vecka" take its place and are sketched, not built. The two fixes, re-planning on save and the key-session list are not built.

## Decided

- **A word per week** from its form at the end of the week, as a share of fitness ([form as a share of fitness](fartlek-form-relative.md)): *Vilsam* above −10 % (first *Lugn*, renamed because it sat right above the session type *Lugnt*), *Bygger* −10 to −25 % (the build band), *Tung* −25 to −30 %, *För tung* under −30 % (the engine's floor, `underFloor`). Only För tung uses the warning colour, and it shows as a "!" on the week's tab on phones so the week is easy to find (a shape, not only a colour). The raw "form lägst / slut" line goes.
- **The word shows in Plan · vecka too**, in the week column, for weeks that are not over and have sessions planned. A week that is over has its status instead, so the column never carries two verdicts. Plan and the editor count form the same way (what was run, the planned sessions, the other-sports habit), and the editor shows form as a share of fitness everywhere, so a week reads one word and one number in both places.
- **A too-heavy week offers two "Prova"**, each with the form and km it gives ("Tisdag: tröskel → lugnt 8 km · formen −25 %"), and "Behåll veckan som den är". Nothing changes until the runner picks one ([the three-question test](fartlek-roadmap.md#the-test-for-every-new-feature)).
- **Fixed sessions belong to the week, set in "Din vecka".** The need is real (club intervals on Thursdays, a long run with friends on Saturdays), but it is a property of the runner's week, not of one session. In the "Din vecka" step of Skapa block and Ändra block the runner adds fixed sessions per weekday: what (Tröskel, Intervaller, Lugnt, Långpass, Annan träning), an optional name ("Klubbintervaller") and km or minutes. The engine plans around them from the start: the day is taken, the session's load and km count in the week, a fixed quality session takes the place of one the engine would plan, and a fixed long run moves the long-run day for that block. The block suggestion marks them "Fast" and says what it did around them. A fixed session lasts for the block; the next block's "Din vecka" starts with the same ones, to keep or remove. Away days skip them. Changing one in a single week is an ordinary edit of that session in Plan.
- **Doubles hold as in the engine: at most two sessions a day** ([volume and doubles](fartlek-volume-doubles.md), `markDoubles`). A fixed session takes one of a day's two places, not the whole day. The runner may set two fixed sessions on one day (a run to work in the morning, club intervals in the evening); "Morgon" or "Kväll" decides their order, and the sheet says when a day already has one. The engine never adds its own second session to a day with a fixed quality session or long run; on other days the doubles setting decides, as today, and the suggestion says why a double came ("veckan fick inte plats på löpdagarna"). The block editor and Plan show a day's two sessions in the same cell, the second under the first.
- **Why not a keep toggle on the session** (built and taken out the same day, 2026-12-18). A UX review against the user's UI/UX Playbook and the three-question test found it failed two of them: it taught nothing (a lock is a control, not knowledge), and "Behåll varje [weekday]" silently replaced planned sessions in later weeks with copies that "Får ändras" could not undo (four long runs of 15–19 km became 13 km in the demo). It was also hard to find, added a lock concept, and bent the engine's weeks after the fact instead of planning around the kept days. "Behåll det här passet" alone was taken out too, so fixed points live in one place.
- **Re-plan from an edited week, asked on save.** Editing does not interrupt: the runner may move twenty things. When "Spara" is pressed and a week was changed by hand, a step asks whether to re-plan the weeks after the first changed week from it, listing what stays (fixed sessions, away periods, the runner's own edits) and each week before → after with a reason. "Spara utan att räkna om" is always there.
- **Key sessions across the block on phones**: a list of the block's weeks with the long run (or the threshold session) per week, a stepper each, and the 30-day cap as a tick ([key sessions first](fartlek-key-sessions-first.md)). On phones the editor otherwise shows one week at a time.
- **Desktop** keeps the weeks-as-columns grid and adds the word and form to each week's head, fixed sessions marked "Fast", hatched away days, and beside it the end-of-week form per week against the band and floor, the heavy week with its two fixes, and the fixed sessions.

## Three questions

- **The week's word.** Teaches: partly; the word and its number say how hard the week is, not yet why (the ⓘ under Open). Ignoring it costs nothing: it is text. Works untouched: yes, it comes by itself.
- **Fixed sessions.** Teaches: the suggestion says what it planned around them, and why a double came. Ignoring it costs nothing: nothing is overwritten, an empty list plans as before, and doubles come only from the setting or two fixed sessions. Works untouched: yes.
- **The keep toggle** (removed) failed the first two, see above.

## Built (2026-12-18)

- **The word** is `weekWord` in [`shared/coach.ts`](../../apps/fartlek/src/shared/coach.ts), read on the whole percent shown (as `underFloor`); "Tung" starts under `WEEK_WORD.heavyFrom` (−25 %), which has no other use in the engine. The block editor shows it under each week's growth, with the "!" on the phone tabs. Plan · vecka shows it in the week column from `formPct` on each week of `/plan`: form the day after the week, from what was run, the planned sessions from tomorrow on and the other-sports habit (null for a week that is over or has nothing planned).
## Open

- How the two fixes are chosen: probably the dial's own steps (an easy run in place of the second quality session, a shorter long run), evaluated with `evaluateBlock`, keeping the two that land in the band.
- Whether fixed sessions should also hold for "Föreslå veckan" outside blocks ([suggest a week](fartlek-suggest-week.md) asks the same open question).
- What a lighter week does to a fixed quality session: today's rule would keep it whole and take the easing from the other sessions; the week's word shows when that is not enough.
- An ⓘ on the week's word that says what pulls the week down, so it teaches as well as labels.
