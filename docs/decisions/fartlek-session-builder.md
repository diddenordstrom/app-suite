---
title: Fartlek session builder, strides and own templates
summary: Sessions are built row by row in one shared builder (workout dialog, week and block suggestions); strides as a step target; the week engine puts strides on one easy run; own templates saved from the builder
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek session builder, strides and own templates

*Partly superseded on 2026-12-07:* the block text editor's "+ Bygg pass…" and list-view chips, and `+ strides` in block text, went with the block text. See [Fartlek drops the block text editor](fartlek-no-block-text.md). The rest stands.

Mocked on 2026-11-13 in the Claude Design canvas **"Fartlek – bygg pass"**. Two directions were drawn: **A, row by row** (a short list, each row amount, unit and intensity, repeats as their own group) and **B, a timeline** where blocks are dragged out (width = time, height = intensity). The user chose A ("clean AF"); B needs drag and drop, touch and keyboard handling for little gain, and its inspector is A's row anyway.

## The builder

- One component, [`sessionbuilder.tsx`](../../apps/fartlek/src/client/sessionbuilder.tsx), used in all three places so they stay aligned:
  - **Plan › week view**: the workout dialog (type chips, day, then the builder; distance and time fields only when there are no steps).
  - **Suggest week / suggest block**: a "Steg ›" link on each run day opens the builder beside the week, so numbers and charts follow live. *Amended 2026-12-20:* the builder opens in a dialog (a sheet on phones) over the week instead of a panel at the end of the page, which on a phone landed far below the day; the numbers are up to date when it closes. Escape closes only the top dialog.
  - ~~**Block editor**~~ *(removed 2026-12-07)*: "+ Bygg pass…" next to the quick-add chips writes a block-text part back; in the list view a session chip opens the builder for that part.
- **The step text stays the source of truth.** Every row edit is written back with `stepsText` and parsed again, so the text view ("Visa som text"), the block text and the server read the same grammar ([structured workouts](fartlek-structured-workouts.md)). Edits are plain functions in [`shared/stepedit.ts`](../../apps/fartlek/src/shared/stepedit.ts).
- Roles (warm-up, run, rep, cool-down) are derived as before, not picked.
- A profile bar (width by time, height by planned intensity) and totals: distance, time, load and **quality** (minutes at threshold or harder, strides left out).
- Phones: rows fold to a one-line summary and one row opens at a time (the dialog is already a bottom sheet).
- Built-in templates: Tröskel 3×8, Lugnt + strides, Progressivt, Långpass med MP (MP as 88 % of threshold speed, with a note to change it to your own pace), Tomt pass. *Amended 2026-12-07:* MP is 90 % of threshold speed, from `mpFromThreshold` in [`shared/distances.ts`](../../apps/fartlek/src/shared/distances.ts), so the template, the race phase and the long run's faster finish give one marathon pace for one threshold.

## Strides

- **A step target, `strides`** (`stegringar` is read too), never judged: 20 s is too short for GPS pace or HR. In a repeat it doesn't turn the run before it into a warm-up. Planned intensity 1.1 of threshold, so strides add a few load points, not a session's worth.
- **Fartlek's strides** are 6 × 20 s with 1 min jog, at the end of an easy run (`STRIDES` in `shared/steps.ts`). *Amended 2026-12-20:* 4 × 20 s by default. 6 on a 6 km easy run felt like a lot; 4–8 is the usual range, 4 is a gentle start, and the builder can set more. Sessions saved with 6 read as before. The week engine also puts them on one easy run a week instead of two (`NEXT.stridesPerWeek`): once a week keeps the effect, a runner with a threshold session gets speed there too, and more is one tap in the builder. *Amended 2026-12-20:* "+ Strides" on a session without steps keeps its distance: an easy run of that distance minus the strides and jogs, then the strides (`stridesRunKm` in `shared/nextweek.ts`, the same split the week engine uses). Before, the strides replaced the run and a 6 km day became 1 km.
- **Named by the run, not the strides** *(2026-12-22)*: strides are written `+4S`, and where the session's name stands alone, on the watch, it is the whole run plus the strides: `6 km lugnt +4S` (`stepsName` in `shared/steps.ts`). Before, the watch and the activity it recorded were called only "+ 4 strides".
- ~~**Block text:**~~ *(removed 2026-12-07)* `8 lugnt + strides` / `8 easy + 8 strides` means the easy run, then the strides; written back the same way. Only easy and long runs take them.
- **Week engine:** the first two easy runs of a suggested week end with strides, never the long run *(one since 2026-12-20, see below)* ([suggest week](fartlek-suggest-week.md)). The run before them shrinks by what the strides and jogs add, so the week's km stay inside the cap; a run that would get under the 3 km easy minimum keeps none.
- Marathon pace and progressive runs need no new session type: a long run with MP reps, or steps that step up, already say it (the user's view: MP in the description or as steps, progressions as laps).

## Own templates (the session library, smallest version)

Picked up from [the deferred session library](fartlek-session-library.md) once the builder made it cheap: "Spara som mall" in the builder saves the steps under a name, and the runner's templates show next to the built-in ones under "Börja från" everywhere the builder is. Stored in `session_templates` (steps as JSON, handed out as text in the asked language and the runner's units), at most 50 per runner. A new table only, so existing data is untouched.

Still not built: a library view and a day picker. Comparing the same session over time turned out not to need workouts to remember their template ([same session](fartlek-same-session.md)).
