---
title: Fartlek's charts colour things by role, not by position in the palette
summary: Session types on one cool-to-warm effort ramp, block phases on their own ramp, measures in three families (lavender speed/fitness, pink body cost, teal freshness/form), planned dashed and done filled in every chart; the lavender dusk stays
type: decision
status: accepted
updated: 2026-12-14
---

# Chart roles

Settled on 2026-12-14, following [colour roles](fartlek-colour-roles.md). Charts picked `chart-1`…`chart-5` by position, so one colour meant different things on different pages: blue (`chart-4`) was the form curve, heart rate, races, fartlek sessions, the taper and the longest run per week; session types and block phases shared one palette; and "planned" was a dashed bar in one chart and a dark tick in another.

## Decision

Tokens in [tokens.css](../../apps/fartlek/src/client/ui/tokens.css); components name the role, not a chart slot.

- **Session types on one effort ramp, cool to warm**, built from the heart-rate zone and pace-band colours so a type, a zone and a band of the same effort look alike: easy `zone-2`, long `zone-3`, fartlek/steady `band-mp`, threshold `zone-4`, intervals and race `band-over`, cross-training and gym `muted-foreground`. The warm end shares the signature's hue on purpose: coral is effort and heat in Fartlek, and "now" is drawn as a line or ring, never as a fill.
- **Block phases on their own ramp**: base, build and specific step up through `zone-1…3`; the taper takes form's teal (it freshens up); recovery is muted. Week roles in the block and race road charts follow the phases instead of the signature.
- **Measures in three families**, the same in every chart: lavender for speed and fitness (`metric-fitness`, `metric-pace`), pink for what training costs the body (`metric-cost`: fatigue, heart rate, resting heart rate, heat cost), teal for freshness and running form (`metric-form`, `metric-cadence`).
- **Periods:** the period being looked at is `period-now` (signature), the one compared against is quiet.
- **Planned is dashed, done is filled, everywhere.** Km per week draws a done week's plan as a dashed outline behind its bar, like the weeks ahead and Home's week bars; the dark plan tick is gone.
- **A legend where colour carries meaning.** Statistik's run strip now names its zone or pace-band colours.
- The month ring's week colours avoid status and "now": lavender, teal, pink, orchid, amber, muted.
- **The lavender dusk stays.** A cooler blue-night ground was mocked beside it and passed over as too cold.

`chart-1…5` remain for series that have no role (a single neutral series such as body weight or carbs per hour defaults to `chart-1`). Fartlek Wrapped keeps its own palette.
