---
title: Fartlek chart cards lift like a modal when tapped
summary: A tap on a chart card or its ⓘ lifts the card toward the user, with the ⓘ text written out; the page sinks back
type: decision
status: open
updated: 2026-12-10
---

# Fartlek chart cards lift like a modal when tapped

## Decision (first version)

- Every `ChartCard` ([packages/ui](../../packages/ui/src/chartcard.tsx), used by Fartlek's Trends view, durability and session quality) lifts when tapped anywhere, or when its ⓘ is pressed: it grows from its place to the middle of the screen, the page behind scales down a little, dims and blurs. Esc, a tap outside or the close button puts it back the same way. The logic is `useLiftCard` / `LiftedCard` in [liftcard.tsx](../../packages/ui/src/liftcard.tsx).
- In the lifted card the ⓘ text is written out under the title, so the ⓘ on a chart card no longer opens a toggletip. This keeps "one home for each sentence" from [metric-info-tips.md](metric-info-tips.md): the static text still lives in `info`, it is just shown in the lifted card.
- Taps on the card's own buttons, links and controls (pill switches, clickable bands) do their own thing and never lift it. A chart in a resting card does not get its tap: the tap lifts the card, and the chart is read in the lifted one.
- The card's spot on the page stays (invisible) while lifted, so nothing below it moves. With reduced motion there is no animation.

## Reasons

- The ⓘ is a small target and the bubble is cramped next to a large chart; a lifted card gives the chart and its explanation room at once.
- A tap anywhere is easier on a phone than hitting a 16 px icon.

## Open

- Whether the same should apply to other cards with an ⓘ (Dagsform on Home, single `Stat` values), which still use the toggletip.
