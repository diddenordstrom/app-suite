---
title: Fartlek chart cards lift like a modal when tapped
summary: A tap on a chart card or its ⓘ lifts the card toward the user, with the ⓘ text under the chart; the page sinks back
type: decision
status: open
updated: 2026-12-22
---

# Fartlek chart cards lift like a modal when tapped

## Decision (first version)

- Every chart card with an ⓘ lifts when tapped anywhere: `ChartCard` ([packages/ui](../../packages/ui/src/chartcard.tsx), used by the Trends view, durability and session quality) and, through `LiftCard`, Statistik's km per week, longest run and intensity cards, the VO2max and best-efforts cards, and (2026-12-14) Home's Idag and Belastning cards and durability's empty state. A `Stat` with `info` inside a `LiftCard` gets an ⓘ that lifts the card (`CardInfoButton`), so the card's `info` carries every value's text: Belastning lists fitness, fatigue and form; Idag says why the score is what it is. The ⓘ lifts it too. It grows from its place to the middle of the screen, the page behind scales down a little, dims and blurs. Esc, a tap outside or on the lifted card itself (2026-12-22: no reaching for the corner), or the close button puts it back the same way. In the lifted card, taps on its controls and on a chart's plot (`data-scrub`, read by tapping) keep it open. The logic is `LiftCard` (with `useLiftCard` / `LiftedCard`) in [liftcard.tsx](../../packages/ui/src/liftcard.tsx).
- In the lifted card the ⓘ text is written out as plain text under the chart, after a small ⓘ (below, not above: the chart comes first; no box, since a box next to the warning callout was too much), so the ⓘ on a chart card no longer opens a toggletip. This keeps "one home for each sentence" from [metric-info-tips.md](metric-info-tips.md): the static text still lives in `info`, it is just shown in the lifted card.
- Taps on the card's own buttons, links and controls (pill switches, clickable bands) do their own thing and never lift it. A chart in a resting card does not get its tap: the tap lifts the card, and the chart is read in the lifted one.
- **Text slides out (2026-12-10).** The ⓘ text starts folded away and slides out downward from the card's bottom edge while the card lifts, in one movement (2026-12-14: lifting first and then sliding out looked stepwise). The lifted card is placed for its full height, so the text grows from its bottom edge. Closing folds the text back in while the card returns. The text sits last in the card for this reason. Showing it at once looked like a jump.
- The card's spot on the page stays (invisible) while lifted, so nothing below it moves. With reduced motion there is no animation.

## Reasons

- Warnings computed from the runner's data (the ▲ on km per week) sit in a warning callout above the explanation, so the two never read as one block.

- The ⓘ is a small target and the bubble is cramped next to a large chart; a lifted card gives the chart and its explanation room at once.
- A tap anywhere is easier on a phone than hitting a 16 px icon.

## Open

- ⓘ that explain one row or one phrase rather than a card keep the toggletip: Home's signal rows, the race prediction inside a race row, same-session values, and the inline ⓘ in Idag's suggestions and the week suggestion. Whether those should change too is open.
