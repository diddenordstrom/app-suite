---
title: Fartlek's Utveckling gets Ramp, Variation i veckan and Fördelning
summary: Three cards after Belastning, from load and heart rate already synced: weekly change in fitness, Foster's monotony and strain, and the three-zone split with its polarization index
type: decision
status: accepted
updated: 2026-12-20
---

# Ramp, Variation i veckan and Fördelning

Added to Utveckling's first section, right after Belastning, after comparing what TrainingPeaks and intervals.icu show that Fartlek did not. All three are descriptions of the runner's own training. None of them is a target, a warning or a score. Code: [`shared/rhythm.ts`](../../apps/fartlek/src/shared/rhythm.ts), [`shared/distribution.ts`](../../apps/fartlek/src/shared/distribution.ts), the cards in [`rhythmcards.tsx`](../../apps/fartlek/src/client/rhythmcards.tsx), the numbers on `GET /api/trends` (`rhythm`, `zoneSecs`). Every card is a lift card like Statistik's ([lift cards](fartlek-lift-cards.md)): ⓘ top right, a tap lifts it, the explanation slides out under the chart.

## Ramp

- **What:** fitness (CTL) at the end of each week minus the end of the week before, the last 12 weeks, as bars around a zero line. The week holding today ends at today's fitness and is left out of the mean. The big number is the mean of the last four finished weeks, with its share of fitness now ("+1,8 kondition per vecka · +3,1 %").
- **Planned weeks:** the next two whole weeks the plan's projection reaches are dashed outline bars (planned is dashed everywhere, see [chart roles](fartlek-chart-roles.md)).
- **Colours:** build weeks `metric-fitness`; a week that dipped (negative ramp) `phase-recovery`, muted. The plan does not store which weeks are lighter, so a dip stands in for it. The current week has a signature ring, never a fill ([colour roles](fartlek-colour-roles.md)).
- **Why it fits:** ramp is the [form window](fartlek-form-window.md) seen from the other side: with form around −20 % of fitness, fitness grows by about 3 % a week. TrainingPeaks calls 5–8 a week high but manageable for cyclists; a runner's tendons and bones adapt slower, so the text says Fartlek builds more gently and gives no limit.

## Variation i veckan

- **What:** Foster's (1998) monotony = mean daily load ÷ population standard deviation of the daily load over the seven days, rest days as 0; strain = the week's total load × monotony. A zero deviation (no load, or exactly the same load every day) gives no number instead of dividing by zero.
- **Daily load:** the day's load in the fitness model's series (what it adds to fatigue), so cross-training counts as it does there.
- **A week still running** counts only the days so far, and shows a number from its fourth day; before that the card shows the last full week.
- **At rest:** monotony with one decimal and strain as an integer, this week's daily load as a small bar row (`metric-cost`), and 12 weeks of monotony with a quiet dashed reference line at 2,0 and a signature ring on the current week. Bars above 4 are drawn to the top; the tooltip has the number.
- **The 2,0** is Foster's own mark for illness and worse results together with high load. It is a reference in the text and on the chart, never a limit, and nothing turns red or appears on Idag. Strain is only comparable with the runner's own weeks.

## Fördelning

- **What:** the range's time in heart rate zones as three zones: easy = Z1+Z2, moderate = Z3, hard = Z4+Z5 (the same split as Statistik's weekly split). Three tiles with %, a stacked bar and a verdict in the coach's serif italic.
- **Polarization index** (Treff et al. 2019): log10(easy ÷ moderate × hard × 100) with shares as fractions; undefined when moderate or hard is 0, and then the verdict shows without it.
- **Verdict:** pyramidal (easy > moderate > hard); polarized (easy > hard > moderate and index over 2,0); mostly threshold (moderate is the biggest share); otherwise a neutral "Blandad".
- **Zone-agnostic on purpose:** `distributionOf(z: ZoneDurations)` takes five durations, so a later step can feed it pace-zone or power-zone seconds instead of heart rate.
- Both pyramidal and polarized work. The card describes the training; the plan aims for about 80 % easy ([HR zones](fartlek-hr-zones.md)).

## Three questions

1. **It teaches.** Each card shows its number (ramp per week, monotony and strain, the three shares and the index), and ⓘ shows the calculation with the runner's own figures ("snitt per dag 61 ÷ spridning 52 = 1,2").
2. **Ignoring it costs nothing.** No red, no warning, nothing on Idag; the reference lines are quiet and sourced (Foster's 2,0), the text says they are not targets, and a lighter week's dip is explained as intended.
3. **It works untouched.** Everything comes from load and heart rate already synced; the runner enters nothing. Without enough history or heart rate the card simply is not there.

## Open

- Pace-zone and power-zone seconds as input to Fördelning (the function is ready; the zones come with the settings work).
- The plan's own lighter weeks could colour Ramp's bars instead of the dip rule, once weeks carry their role.
