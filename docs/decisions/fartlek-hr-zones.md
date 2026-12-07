---
title: Fartlek's five HR zones put threshold HR in zone 4
summary: Zones from threshold HR are 80 / 89 / 95 / 102 % (recovery, easy, tempo, threshold, over), replacing Friel's 84 / 89 / 94 / 99 %, which put the threshold in zone 5 once his seven zones were cut to five
type: decision
status: accepted
updated: 2026-12-07
---

# Fartlek's five HR zones put threshold HR in zone 4

Decided 2026-11-26, after the [period stats](fartlek-period-stats.md) page showed a runner over an hour in zone 5 but only about half an hour at threshold pace.

## The model

Five zones, read the same way everywhere in the app and on the watch:

| Zone | Meaning | Share of threshold HR |
| --- | --- | --- |
| 1 | Recovery | under 80 % |
| 2 | Easy | 80–89 % |
| 3 | Tempo | 89–95 % |
| 4 | Threshold | 95–102 % |
| 5 | Over threshold | over 102 % |

"From threshold HR" in Settings fills the four upper bounds with these shares ([`zonesFromLthr`](../../apps/fartlek/src/shared/zones.ts)). With a threshold HR of 170: 136 / 151 / 162 / 173. "From max HR" (60 / 70 / 80 / 90 %) also puts a typical threshold in zone 4, like the watch's zones.

## Why it changed

The button used Joe Friel's running zones, 84 / 89 / 94 / 99 % of threshold HR. Friel has seven zones (1, 2, 3, 4, 5a, 5b, 5c) and the threshold starts zone 5a. Taking his first four bounds into a five-zone model put the threshold at the start of zone 5, so threshold work showed as zone 5 while the rest of the app (structured workouts, the period stats, "zone 4 is the HR threshold") reads zone 4 as threshold.

## The watch's zones

Garmin's activity list gives only time per zone, not the bounds, but each kept FIT file has a time-in-zone message with the watch's zone tops (`hr_zone_high_boundary`, from zone 0 up), max HR and threshold HR. `GET /api/settings/watch-zones` reads them from the newest kept FIT file of a run that has them ([`watchZonesFromFit`](../../apps/fartlek/src/server/providers/fit.ts)). "Använd klockans zoner" then fills the zone fields with them, and the LTHR field with the watch's threshold HR, for the runner to save; with no such file (the demo, or runs synced before files were kept) it clears the fields and uses the watch's time per zone, as before. Settings shows the watch's zones next to "Nu: klockans zoner" when they are known.

## Consequences

- Saved zones are the runner's own numbers and do not change by themselves. Settings says when the latest threshold HR falls outside zone 4 with the saved zones and suggests pressing "From threshold HR".
- Time in zone per run is recomputed from the streams when the zones change ([period stats](fartlek-period-stats.md), stale detection on the zones used).
- The demo runner's zones come from the same function (threshold HR 169).

## What counts as an easy run (2026-12-07)

Zones 1–2 are the only definition of easy. The separate "easy band" (own low and high heart rate in Settings) was removed, with its two database columns (migration 0037), the pace-in-band chart variant and the band branches in the easy score and step targets: it was a second definition of "easy" next to the zones, and the zones can already be edited by hand.

- **Easy score** = share of a run's time in zones 1–2.
- **A run counts as easy at 80 % or more** (`EASY_MIN` in `shared/zones.ts`). The old 90 % "good" tier is gone. At 80 % or more the run gets a green pill and a line saying why; under it the pill is neutral ("Inte lugnt"), not red, since a hard session is often on purpose.
- The Easy runs charts (pace, cadence) only draw runs at 80 % or more and say so under the chart; the score chart shows every run with the 80 % line. The week-level 80 % flag (`EASY_SHARE_FLAG`) is a separate rule about the share of easy training.
- Passed over: keeping the band for a tighter pace-at-same-HR comparison. Lost on purpose; pace on runs counting as easy is coarser but needs one setting less.
