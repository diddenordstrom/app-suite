---
title: Fartlek's heart-rate load uses heart-rate reserve, and other sports count by a factor
summary: The heart-rate load (hrTSS) is judged on (avg − resting) / (threshold − resting) so resting heart rate adds nothing; each sport has its own share towards fitness and towards fatigue (bike 0.7/0.7, hike 0.5/0.7, walk 0/0.3, yoga and other mobility 0/0, gym a fixed 30 an hour in both, other 0.7/0.7); planned load follows the same table
type: decision
status: accepted
updated: 2026-12-07
---

# Heart-rate load on reserve, and factors for other sports

Settled in a chat on 2026-11-30, after a 9-hour hike at an average heart rate far below threshold scored 352. That was more than two threshold sessions in one day: fatigue jumped by about 50 for a runner with a fitness of 24, and form fell towards −130 %. Form drives Dagsform, the lighter first week in "Skapa block" and the block coach's form guard, so one walk in the mountains moved the plan. The km rules (ramp, spike, proven peak) only count run km and were never affected.

## Two separate problems

1. **The formula gave resting heart rate a load.** hrTSS was hours × (avg / threshold HR)² × 100. At rest (55 against a threshold of 182) that is about 9 an hour, so a long day at low heart rate piles up load for just being alive.
2. **Other sports counted in full against a running fitness.** A hike or a ride builds the engine but not running economy, tendons or speed, while the legs still get tired.

## Decision

**Heart-rate load on heart-rate reserve** (`hrIntensity` in [load.ts](../../apps/fartlek/src/shared/load.ts)): intensity is (avg − resting) / (threshold − resting), squared, × 100 per hour. Resting is 0, an hour at threshold heart rate is still 100. Resting heart rate is the median of Garmin's daily values over the 30 days up to the activity; without any, 50. The same intensity is used for a planned step with a heart-rate target.

Passed over: Banister's TRIMP (exponentially weighted heart-rate reserve) calibrated to the threshold. It gives the hike about 160 instead of about 210, but weights easy heart rate so much lower than the squared form that an easy run scored on heart rate (trail, treadmill) would land well under the same run scored on pace (rTSS), so a trail week would look lighter than a road week. The squared form keeps the two in line (an easy run is about 52 an hour on heart rate, 56 on pace).

**A factor per sport, separate for fitness and fatigue**, as intervals.icu has per activity type ([forum](https://forum.intervals.icu/t/fitness-and-fatigue-for-different-activity-types/652)). Fixed in `SPORT_FACTORS` for now, not a setting:

| Sport | Fitness | Fatigue |
|---|---|---|
| Running (all kinds) | 1.0 | 1.0 |
| Bike (cycling, biking, rides) | 0.7 | 0.7 |
| Hike | 0.5 | 0.7 |
| Walk | 0 | 0.3 |
| Mobility (yoga, pilates, stretching) *(added 2026-12-06)* | 0 | 0 |
| Gym (strength) | 1.0 *(was 0)* | 1.0 |
| Other (swim, ski, everything else) | 0.7 | 0.7 |

Fatigue is above fitness for a hike because hours on the feet tire the legs even when they don't build running. The activity page still shows the activity's own load and adds what share counts ("räknas 50 % i kondition, 70 % i trötthet"). The hike above now gives 211, of which 106 towards fitness and 148 towards fatigue.

**Gym has a fixed load and counts the same in both** *(changed later on 2026-11-30)*. A gym session is 30 an hour whatever the heart rate (`STRENGTH_PER_HOUR`), planned or done, and counts in full towards fitness and fatigue, as TrainingPeaks does with the TSS the athlete enters for strength. The first version (0 / 1, intervals.icu's default) made a lasting form offset: a sport done every week that only adds fatigue keeps fatigue above fitness for as long as the runner keeps it up, about −10 % of fitness for one hour a week, half the build window ([form window](fartlek-form-window.md)). In the simulator a runner with one gym hour a week went from 34 to 37 in fitness over a 16-week marathon road with the old factors and from 34 to 46 with the new ones (peak week 45 → 51 km, longest run 21.5 → 24.5 km). Heart rate in the gym says little about the load, so it isn't used. The legs the day after gym are the job of the rule that keeps the quality session off that day ([gym and cross days](fartlek-gym-cross-days.md)).

**Planned load follows the same table**: a planned cross session counts as "other", a planned gym session at its fixed load, and the weekly other-sports habit as "other". *Amended 2026-12-07:* the habit was loaded at intensity 0.65 (`COACH.cross.intensity`) and a planned cross session at 0.6 (`PLAN_IF.cross`); `crossLoadPerDay` now reads `PLAN_IF.cross` from [load.ts](../../apps/fartlek/src/shared/load.ts), so an hour a week of other sports projects 36 load, not 42. Neither number has a source; one value keeps the habit and a planned session of the same length equal. Walks are left out of that habit, and so is mobility. A planned yoga session has no load ([cross sports](fartlek-cross-sports.md)).

## Sources and how firm the numbers are

- No source gives exact factors; 0.7 for the bike and 0.5 for a hike are coaching rules of thumb. Millet et al. (2002) found transfer between cycling and running, not to swimming, in four elite triathletes; a refit reads about 3 h of cycling as 2 h of running. A 1994 review found that cross-training never gives more than the sport itself. ([Millet 2002](https://pubmed.ncbi.nlm.nih.gov/11774068/), [Tanaka 1994](https://pubmed.ncbi.nlm.nih.gov/7871294/))
- Reports that hrTSS overstates long easy hiking are anecdotal (forums), but consistent. ([Uphill Athlete](https://uphillathlete.com/?p=14333))

## Open

- Whether the factors should become a setting, as in intervals.icu.
- Thresholds per sport (FTP, swim CSS) are still the multi-sport item on the [roadmap](fartlek-roadmap.md); until then other sports are scored against the running threshold heart rate, and the factor softens that.
