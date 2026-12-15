---
title: Fartlek's redesign starts with depth: round cards, one main action, bold numbers, beginning with Home
summary: Cards lift with shadows instead of hairlines (24px corners in Fartlek), each card has at most one full-width pill as its main action, quick actions sit in a row of round buttons, titles and numbers are bold Geist instead of the serif; packages/ui and Home first, one page per change
type: decision
status: accepted
updated: 2026-12-14
---

# Fartlek's redesign starts with depth

Settled on 2026-12-14. Fartlek read as flat: hairline borders on cream, several small buttons competing in one card, small text and a serif for titles and numbers. Two layouts for Home were sketched, each in light and dark, and the one built on cards with depth was chosen. The rest of the app follows page by page.

## Decision

- **Depth instead of hairlines.** `--shadow-card` is deeper (a 24px soft drop in light; a top highlight and a darker drop in dark), and the dark ground is a step darker (`#16121f`, cards `#262033`) so cards lift off it. Suite-wide, in [skymning.css](../../packages/ui/src/skymning.css).
- **Round cards in Fartlek.** New tokens `--radius-card` and `--radius-inset`: the suite keeps a card one step rounder than its controls; Fartlek sets 24px and 18px ([tokens.css](../../apps/fartlek/src/client/ui/tokens.css)). `Card`, the lifted card and skeletons use them.
- **One main action per card.** `Button` gets `size="lg"`, a full-width 52px pill; anything else in the card is a link or a quiet button.
- **Quick actions.** `QuickAction` and `QuickActions` in [components.tsx](../../packages/ui/src/components.tsx): up to four round 56px buttons with a label. `raisedIconClass` is a round 44px icon control (Home's settings link).
- **Bold sans for titles and numbers in Fartlek.** Inside the app shell `--font-display` is Geist and display text is bold ([index.css](../../apps/fartlek/src/client/index.css)); the other apps keep the serif. *Titles went back to the serif the same day; numbers stay bold Geist: see [colour roles and type voices](fartlek-colour-roles.md).*
- **Home:** the week and block over the date; Idag shows today's form as a ring with the verdict beside it and today's session in a rounded field; quick actions under Idag in the same column (check in, with a tick once done; log a run; sync, or connect a watch outside the demo; gym for a runner who does gym), shown only once there is data; the week as one bar per day, planned as an outline and run km as a solid bar inside it, a dot under a gym day; the next race with its distance and unit on a six-sided badge in the signature colours; numbers with their unit small beside them.
- **An empty Home** after the wizard says the plan is ready and names the first run, with one full-width main action: log a run for a runner without a watch, connect a watch otherwise.

Changed after two critical reviews the same day: the desktop grid had holes, the check-in action looked done before it was, the week bars were too faint (below 3:1) and showed planned km only, the race badge ignored the language and the unit, an empty Home doubled its buttons, and bold numbers ran into each other; then a check-in from yesterday counted as today's, run km landed on the planned session's day instead of the day run, an empty Home with a connected watch offered to connect one, and a four-digit pace still ran into the heart rate.

## Fixed on the way

- Today's form shows no number until something is measured or reported (HRV, resting HR, sleep, soreness or pain above zero); "10*/10" for a runner with no data is gone.
- A runner who logs by hand gets "Lägg till pass" as the main action on an empty Home, and an empty Home no longer offers demo data (it stays under Settings).
- A gym session on Idag shows its minutes instead of "Gym" twice.
- The installed iOS app (Fartlek only, until it is checked on a phone) starts the page 0.75rem lower, out of the band iOS blurs under the status bar ([status bar](pwa-status-bar.md)).
- Every app's dark `theme-color` follows the new dark ground (`#16121f`), so the status bar and the page match.

## Open

- The other pages, one per change; the plan next.
- Whether the other apps take the round cards too.
