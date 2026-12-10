---
title: Fartlek heat card (Värme)
summary: What warm weather costs on easy runs (heartbeats per km against temperature, against the runner's own cool runs) and whether that cost falls over a warm spell; a card on Utveckling built on the weather add-on
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek heat card (Värme)

## Why

The first use of the weather add-on ([fartlek-weather](fartlek-weather.md)) in the analysis: "how does heat affect me" and "am I getting used to it". Heat raises heart rate at the same pace, so an easy run on a hot day looks like lost fitness unless the weather is beside it.

## How

- **Measure: heartbeats per km** on easy runs: average heart rate × grade-adjusted pace ([shared/heat.ts](../../apps/fartlek/src/shared/heat.ts)). One number that rises whether heat shows as a higher pulse or a slower pace at the same pulse. Only runs that count as easy (≥ 80 % in zones 1–2, not threshold) of 3 km or more, so effort is comparable from run to run.
- **Against the runner's own cool runs**: each run as % above or below the median of their runs under 15 °C over the last 12 months (all runs' median when there are fewer than three cool ones). A percentage carries over between runners and seasons better than beats.
- **Temperature tab**: a dot per run against the run's mean temperature (Open-Meteo model value). A least-squares line through the runs from 10 °C up (at least 6, spread over at least 8 °C), drawn over the range it was fitted on; colder runs are hollow and outside the line, since cold has its own smaller cost. The headline is the slope per 5 °C, with the line's value at 25 °C beside it.
- **Acclimatisation tab**: the runs at 18 °C or warmer over time, each as its pulse cost; the headline compares the mean of the last three with the first three. The x axis spans only the warm runs, so a summer fills the width.
- **Window: the last 12 months, whatever Utveckling's range**, so the summer is there in December. The card shows only when there are easy runs with weather (the add-on is on); otherwise nothing, so runners without it aren't nagged. On Utveckling under "Tål kroppen det?", behind the light-mode filter like the other heart-rate cards. A tap on a dot opens the run.
- **A new `ScatterChart`** in [packages/ui](../../packages/ui/src/charts.tsx): one measure against another, nearest-dot tooltip, an optional straight line and hollow dots named in the legend. The chart-layout rules hold (one y axis; [chart-layout](chart-layout.md)).

## Limits and what was passed over

- Fitness changes over a year move every dot too; a single baseline does not remove that. Read the line, not single runs; the ⓘ says so. A rolling baseline (cool runs near each run's date) was passed over for now: in a Nordic summer there are few cool runs near the warm ones.
- Temperature, not dew point or feels-like, on the x axis: the easiest to read. Dew point is in each dot's tooltip. Humidity could become a second pill later if the temperature line turns out to be too noisy.
- The acclimatisation view uses the raw cost; a hot day late in the summer can hide part of a gain. Reading each warm run against the temperature line instead (the remainder) is the natural next step if the plain view turns out too noisy.
- Not yet in the MCP tools, and not yet used elsewhere (a heat allowance on easy pace, threshold readings on hot days); see [fartlek-weather](fartlek-weather.md).
- Not tried on real weather yet: checked on demo runs with made-up weather.
