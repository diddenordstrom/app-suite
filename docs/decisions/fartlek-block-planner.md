---
title: Fartlek's block planner says what a week does, keeps chosen sessions and re-plans from an edited week on save
summary: Each week gets a word from its end-of-week form, a too-heavy week offers two fixes with their form, sessions can be kept (one or every such weekday) through a re-plan, saving after hand edits offers to re-plan the weeks after, and a phone list edits the key sessions across the block; the word and keeping are built
type: decision
status: accepted
updated: 2026-12-18
---

# Fartlek's block planner says what a week does, keeps chosen sessions and re-plans from an edited week on save

Settled with the user on 2026-12-18, from mocks on a design canvas (phone and desktop). The question was what a runner still lacks to plan good weeks themselves. The block editor ([`client/blockeditor.tsx`](../../apps/fartlek/src/client/blockeditor.tsx), used by Skapa block, Ändra block and Räkna om resten) already has live numbers, charts, before → after and locked race days, so this adds to it rather than building a second planner. The week's word and keeping a session are built (2026-12-18); the two fixes, re-planning on save and the key-session list are not.

## Decided

- **A word per week** from its form at the end of the week, as a share of fitness ([form as a share of fitness](fartlek-form-relative.md)): *Lugn* above −10 %, *Bygger* −10 to −25 % (the build band), *Tung* −25 to −30 %, *För tung* under −30 % (the engine's floor, `underFloor`). Only För tung uses the warning colour, and it shows as a dot on the week's tab on phones so the week is easy to find. The raw "form lägst / slut" line goes.
- **The word shows in Plan · vecka too**, in the week column, not only in the block editor.
- **A too-heavy week offers two "Prova"**, each with the form and km it gives ("Tisdag: tröskel → lugnt 8 km · formen −25 %"), and "Behåll veckan som den är". Nothing changes until the runner picks one ([the three-question test](fartlek-roadmap.md#the-test-for-every-new-feature)).
- **Keep a session through a re-plan.** A session's sheet asks what happens when the block is re-planned: *Får ändras*, *Behåll det här passet* or *Behåll varje [weekday] i blocket* (a club session, say). Kept sessions go to the engine as locked days, the way race days already do (`lockedDays` in the editor), and count towards the week's km and form. Away days skip a weekly keep. **A keep lasts for the block only**, not the next one.
- **Re-plan from an edited week, asked on save.** Editing does not interrupt: the runner may move twenty things. When "Spara" is pressed and a week was changed by hand, a step asks whether to re-plan the weeks after the first changed week from it, listing what is kept (kept sessions, away periods, the runner's own edits) and each week before → after with a reason. "Spara utan att räkna om" is always there.
- **Key sessions across the block on phones**: a list of the block's weeks with the long run (or the threshold session) per week, a stepper each, and the 30-day cap as a tick ([key sessions first](fartlek-key-sessions-first.md)). On phones the editor otherwise shows one week at a time.
- **Desktop** keeps the weeks-as-columns grid and adds the word and form to each week's head, a lock on kept sessions, hatched away days, and beside it the end-of-week form per week against the band and floor, the heavy week with its two fixes, and what is kept.

## Built (2026-12-18)

- **The word** is `weekWord` in [`shared/coach.ts`](../../apps/fartlek/src/shared/coach.ts), read on the whole percent shown (as `underFloor`); "Tung" starts under `WEEK_WORD.heavyFrom` (−25 %), which has no other use in the engine. The block editor shows it under each week's growth, with the dot on the phone tabs. Plan · vecka shows it in the week column from `formPct` on each week of `/plan`: form the day after the week, from what was run and the planned sessions from tomorrow on (no word for a week with nothing done or planned).
- **Keeping** is `workouts.keep` ("one" or "weekly"), set with `PUT /workouts/:id/keep` from the session's sheet in Plan (a planned session inside a block, not over). "Weekly" puts a kept copy on the same weekday of every later week of the block, in place of what is planned there of the same kind (a run for a run, gym for gym), never over a race, a kept or done session or a day in an away period; leaving "weekly" lets go of the copies, which stay as ordinary sessions. Kept sessions show a lock in the calendar.
- **The re-plan** plans the weeks as before, then `mergeKept` ([`shared/keep.ts`](../../apps/fartlek/src/shared/keep.ts)) puts the kept sessions in: the engine's session of the same kind on a kept day goes, a hard session the day before or after a kept hard one becomes an easy run, a kept long run makes the engine's an easy run of at most half, and the km a kept session adds come off the engine's easy runs (never under 3 km). Kept sessions are listed apart from the ones a re-plan replaces, show locked in the editor ("Behålls: …"), count in its numbers, and are never written over. This bends the engine's week after the fact rather than planning around the kept days from the start; if a week still comes out heavy, its word says so.

## Open

- How the two fixes are chosen: probably the dial's own steps (an easy run in place of the second quality session, a shorter long run), evaluated with `evaluateBlock`, keeping the two that land in the band.
- Whether a kept session should also be honoured by "Föreslå veckan" outside blocks ([suggest a week](fartlek-suggest-week.md), whose open question this answers for blocks).
