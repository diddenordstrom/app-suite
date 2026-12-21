---
title: Fartlek's pace zones and running power sit beside the heart-rate zones
summary: Five pace zones at 78 / 88 / 95 / 102 % of threshold speed, time in pace and power zones per run and period, running power read from kept FIT files, critical power and W′ fitted like critical speed, and power-based load as an opt-in
type: decision
status: accepted
updated: 2026-12-20
---

# Pace zones and running power

Added after a comparison with TrainingPeaks and intervals.icu, which both show time in pace and power zones. Both sit beside the [heart-rate zones](fartlek-hr-zones.md) and read the same way: zone 1 recovery, 2 easy, 3 tempo, 4 threshold, 5 over threshold.

## Pace zones

- **Automatic by default.** The upper bounds of zones 1–4 are 78 / 88 / 95 / 102 % of threshold *speed* (`INTENSITY_ZONE_SHARES` in [zones.ts](../../apps/fartlek/src/shared/zones.ts), [`paceZonesFromThreshold`](../../apps/fartlek/src/shared/pacezones.ts)), so threshold pace lands in zone 4, as threshold HR does. A threshold of 4:00/km gives 5:08, 4:33, 4:13 and 3:55. Each run is judged on the threshold estimate valid on its date, so the zones follow the [threshold history](fartlek-best-efforts.md).
- **Own bounds are optional.** Settings → Puls och tempo → Tempozoner has four fields ("Z1 långsammare än" …), "Från tröskeltempo" and "Använd automatiskt". Saved in `user_settings.pace_zones`, always s/km, shown in the runner's units. Own bounds apply to every run, past ones too.
- **Time in zone** per run is computed from the stream on grade-adjusted pace when most samples have Garmin's GAP (as the pace bands do, `usesGap`), else on raw pace. Samples under 1 m/s count in no zone. A pace on a bound belongs to the slower zone, as a heart rate on a bound belongs to the lower one.
- **Cached with the period stats.** The seconds live in `activity_bands` (`pz1…pz5`) with the bounds they were computed with (`pace_key`), so a changed threshold or own bounds recompute that run. `BANDS_VERSION` 2.

## Running power

- **Read from kept FIT files, never from Garmin again.** `parseFit` keeps `power` in the stream when a file has it: the record's standard `power` field (Garmin's own running power) or a developer field named "Power" in watts (Stryd), whichever has more samples above zero. It goes into the stored ~5 s stream for new runs; for older runs the efforts backfill reads the kept file at 1 s. `EFFORTS_VERSION` 5 re-extracts every run once, in the background: best power per duration (`power_efforts`, same durations as the best efforts), average power and normalized power (`activities.avg_power`, `norm_power`). Without a kept file and without power in the stored stream a run has none.
- **Critical power (CP) and W′** are fitted from the best 3, 5, 8 and 12 min efforts of the last 84 days (at least three durations), by the same least-squares line as [critical speed](fartlek-best-efforts.md): work = CP × time + W′ ([power.ts](../../apps/fartlek/src/shared/power.ts)). The source is the runner's choice: from the runs (default), the newest test (maximal efforts or the 3-minute test, table `cp_tests`), or an own value.
- **Power zones** use the same 78 / 88 / 95 / 102 % of CP, automatic by default, own bounds optional (`user_settings.power`). Time in power zones is stored beside the pace zones (`wz1…wz5`, `power_key`) and computed from samples with watts above zero.
- **Settings → Effekt** is a sub-page in the Träning group, shown only when at least one run has power (`GET /api/power/summary`). It holds the critical power card (the efforts it was fitted from link to their runs, the formula "effekt = CP + W′ ÷ sekunder"), the zones, the load choice and a "Visa watt per kilo" switch, with a note that Garmin and Stryd measure differently.
- **Load on power is an opt-in.** "Belastning räknas på": "Tempo (som nu)" is the default and leaves every number as it was. "Effekt när den finns" gives a run with power a load of `hours × (NP ÷ CP)² × 100` (100 for an hour at CP, normalized power, else the average; intensity held to 1.2 like the other loads; method `pTSS`), against the CP of the run's date. Other runs are unchanged. The page shows today's fitness and form before → after (`loadPreview` in `GET /api/power`). The plan is not touched.

## Exposed data

- `GET /api/stats`: `a` and `b` totals, every `runs[]` / `runsB[]` row and every `weeks[]` entry carry `paceZoneSecs` (5 numbers) and `powerZoneSecs` (5 numbers, or null when no run had power) next to the heart-rate `zones`; `zoneBounds` holds the bounds in use today (`pace` and `power`, each with `auto`).
- `GET /api/activities/:id`: `zoneTimes` `{ pace, power | null }`; the `activity` has `avgPower` and `normPower`.
- `GET /api/power`: critical power, the automatic fit, zones, `best.recent` and `best.allTime` (best watts per duration with their run), `history` (CP per week end over 26 weeks), tests, `loadPreview`.

## On Utveckling

- **Fördelning reads pace and power too.** The card gets a "Puls / Tempo / Effekt" switch, shown only for sources with time in the range (`paceZoneSecs`, `powerZoneSecs` in `GET /api/trends`); the three-zone split and polarization index are the same calculation on those seconds ([ramp and monotony](fartlek-ramp-monotony.md)).
- **An "Effekt" card** beside best efforts, shown only when a run has power: critical power with its change over 8 weeks and W/kg, critical power over 26 weeks, and best power per duration for the last 84 days against all time with a CP line ([powercard.tsx](../../apps/fartlek/src/client/powercard.tsx)). It lifts like the other chart cards, the explanation behind ⓘ.

## Three questions

1. **It teaches.** Every zone shows its pace or watts and the share of threshold speed or CP it comes from; critical power shows the efforts it was fitted from, each linking to its run, and the formula.
2. **Ignoring it costs nothing.** Everything is automatic, nothing is red and nothing appears on Idag or as a notification. Power load is an opt-in with a before → after preview, the plan does not change and it can be switched back.
3. **It works untouched.** Pace zones come from the existing threshold; power is hidden without power data, and nothing needs entering.

## Passed over

- Pace zones as a second set of heart-rate-style fields on the same card: kept apart, the units differ.
- Power zones from the watch's own: the FIT file has none for running.
- Demo data with power: the demo has no FIT files, so the Effekt page stays hidden there.
