---
title: Fartlek's colours have one job each, and the serif is the coach's voice
summary: Coral (signature) means "now / you" only, never a status or a notice; notices sit on muted; Newsreader returns for titles and verdicts while numbers stay bold Geist with tabular figures
type: decision
status: accepted
updated: 2026-12-14
---

# Colour roles and the two type voices

Settled on 2026-12-14, after a UX review of the whole app (desktop and phone). The same coral fill stood for today, a finished gym session, the next race, the target pace and plain notices, and in dark mode its soft tint was close to an error colour. A runner could not tell good news from a problem.

## Decision

- **One job per colour** (written down in [tokens.css](../../apps/fartlek/src/client/ui/tokens.css)):
  - *signature* (coral): "now" and "you" only: today, the current week, your position, your race. Never a status, never a fill behind a notice.
  - *danger*: something went wrong or will be lost. *success* / *warning*: status only.
  - *primary* (lavender): what can be pressed.
  - zone, band and chart colours: the kind of effort, never good or bad.
  - Notices and plain information sit on *muted*.
- **Dark `--signature-soft`** is dusk plum warmed by coral (`#45303b`) instead of brick red, so a highlighted chip never reads as an alert.
- **Changed on the way:** today in Plan is a quiet lavender tint with the date in a small coral pill, instead of a brick-red fill (a hard coral outline was tried and dropped: it boxed the day in); the "källa" tag in Settings, the target-pace chip in Statistik, the deepest-week badge and the gym notices are neutral; a finished gym day is a plain card with a green tick.
- **Two type voices.** Newsreader (serif) is back for page titles and the coach's verdicts ("Kör på!", italic), which supersedes the bold-Geist titles in [the depth redesign](fartlek-depth-redesign.md). Display numbers (`font-display` with `tabular-nums`) are data and stay bold Geist ([index.css](../../apps/fartlek/src/client/index.css)).

## Small fixes in the same change

- Block reasons show numbers in the reader's format ("112,2 av 108,4"), not the engine's.
- Status "on track" reads "Enligt plan" in Swedish, so it is no longer the same words as the block name "I fas".
- The easy badge says what its percentage is: "✓ Lugnt · 96 % i lugn zon".
- The activity list offers "Markera som tröskelpass" only on runs Fartlek suggests; flagging otherwise lives on the run's page.
- The "Ny" tag on Statistik goes once the page has been opened on that device.
- Signing out is a quiet link in the sidebar instead of a full-width button.
- The demo banner (all apps) is a notice, so it sits on muted.
- `DialogActions` ([Dialog.tsx](../../packages/ui/src/Dialog.tsx)) pins a sheet's main buttons to its bottom edge; used in Skapa block and the session sheet.

## Open

- Whether danger should move further from coral in dark mode, once the roles have settled.
- Charts and session types: settled in [chart roles](fartlek-chart-roles.md).
