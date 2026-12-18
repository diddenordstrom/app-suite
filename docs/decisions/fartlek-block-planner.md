---
title: Fartlek's block planner says what a week does, keeps chosen sessions and re-plans from an edited week on save
summary: Each week gets a word from its end-of-week form, a too-heavy week offers two fixes with their form, sessions can be kept (one or every such weekday) through a re-plan, saving after hand edits offers to re-plan the weeks after, and a phone list edits the key sessions across the block; designed, not built
type: decision
status: accepted
updated: 2026-12-18
---

# Fartlek's block planner says what a week does, keeps chosen sessions and re-plans from an edited week on save

Settled with the user on 2026-12-18, from mocks on a design canvas (phone and desktop). The question was what a runner still lacks to plan good weeks themselves. The block editor ([`client/blockeditor.tsx`](../../apps/fartlek/src/client/blockeditor.tsx), used by Skapa block, Ändra block and Räkna om resten) already has live numbers, charts, before → after and locked race days, so this adds to it rather than building a second planner. Not built yet.

## Decided

- **A word per week** from its form at the end of the week, as a share of fitness ([form as a share of fitness](fartlek-form-relative.md)): *Lugn* above −10 %, *Bygger* −10 to −25 % (the build band), *Tung* −25 to −30 %, *För tung* under −30 % (the engine's floor, `underFloor`). Only För tung uses the warning colour, and it shows as a dot on the week's tab on phones so the week is easy to find. The raw "form lägst / slut" line goes.
- **The word shows in Plan · vecka too**, in the week column, not only in the block editor.
- **A too-heavy week offers two "Prova"**, each with the form and km it gives ("Tisdag: tröskel → lugnt 8 km · formen −25 %"), and "Behåll veckan som den är". Nothing changes until the runner picks one ([the three-question test](fartlek-roadmap.md#the-test-for-every-new-feature)).
- **Keep a session through a re-plan.** A session's sheet asks what happens when the block is re-planned: *Får ändras*, *Behåll det här passet* or *Behåll varje [weekday] i blocket* (a club session, say). Kept sessions go to the engine as locked days, the way race days already do (`lockedDays` in the editor), and count towards the week's km and form. Away days skip a weekly keep. **A keep lasts for the block only**, not the next one.
- **Re-plan from an edited week, asked on save.** Editing does not interrupt: the runner may move twenty things. When "Spara" is pressed and a week was changed by hand, a step asks whether to re-plan the weeks after the first changed week from it, listing what is kept (kept sessions, away periods, the runner's own edits) and each week before → after with a reason. "Spara utan att räkna om" is always there.
- **Key sessions across the block on phones**: a list of the block's weeks with the long run (or the threshold session) per week, a stepper each, and the 30-day cap as a tick ([key sessions first](fartlek-key-sessions-first.md)). On phones the editor otherwise shows one week at a time.
- **Desktop** keeps the weeks-as-columns grid and adds the word and form to each week's head, a lock on kept sessions, hatched away days, and beside it the end-of-week form per week against the band and floor, the heavy week with its two fixes, and what is kept.

## Open

- How the two fixes are chosen: probably the dial's own steps (an easy run in place of the second quality session, a shorter long run), evaluated with `evaluateBlock`, keeping the two that land in the band.
- Whether a kept session should also be honoured by "Föreslå veckan" outside blocks ([suggest a week](fartlek-suggest-week.md), whose open question this answers for blocks).
