---
title: Fartlek load focus and a "productive" status: what kind of load, and does it work?
summary: Proposal after comparing fitness/fatigue/form with Garmin's Training Status, Load Focus and Training Effect. Split each run's load by intensity band and compare four weeks of it with what the block planned; add a status that reads the fitness trend against the performance trends Fartlek already has; show Garmin's own Training Effect from the FIT session as a second opinion. Not built; open questions listed
type: decision
status: open
updated: 2026-12-15
---

# Load focus and a "productive" status

Discussed in a chat on 2026-12-15: Garmin's watch shows a training status ("productive", "maintaining", "unproductive" …), a load focus split into low aerobic, high aerobic and anaerobic, and an aerobic and anaerobic Training Effect per session. What do those give that Fartlek's fitness, fatigue and form (CTL, ATL, TSB from [load](../../apps/fartlek/src/shared/load.ts)) don't, and should Fartlek take any of it in? This page is the proposal; nothing is built.

## What fitness, fatigue and form can't say

- **Which kind of load.** CTL and ATL are one number each. A week of easy running and a week with half its time in intervals can have the same load and look identical. Fartlek already shows *time* per band ([period stats](fartlek-period-stats.md): zones 1–2 / 3 / 4–5 per week, time below, at and above threshold pace), but not *load* per band, and nothing compares it with what the block meant to do.
- **Whether the load works.** A rising CTL means more training, not better running. Garmin's status puts its load next to the trend in its VO2max estimate, so it can say "load up, no effect". Fartlek has better performance markers than one VO2max estimate (threshold pace, critical speed, easy pace at a fixed heart rate, durability, best efforts), but they sit as separate curves on Utveckling and nothing reads them against the load.

## Why not copy Garmin

- Training Effect is Firstbeat's EPOC model on heart rate: a black box, and heart rate lags in short reps, so the anaerobic score is least reliable on exactly the sessions it is meant to describe.
- Garmin's target ranges for load focus are generic. They don't know that a base block means little anaerobic work on purpose, or that a [training style](fartlek-training-styles.md) like Norsk tröskel keeps almost everything under threshold.
- A status that swings with the VO2max estimate (heat, fatigue, a hilly week) is a label runners learn to ignore. Fartlek's numbers should be explainable, like Dagsform's list of deductions ([readiness](fartlek-readiness.md)).

## Proposed

### 1. Load per intensity band, against the plan

- Split each run's load (rTSS, hrTSS or sRPE as today) over the **same three bands as "Fördelning per vecka"**: zones 1–2, zone 3, zones 4–5 (on pace: below, at and above threshold). One definition of intensity in the app rather than Garmin's three.
- Computed at sync together with the bands already stored per run (`activity_bands`, [period stats](fartlek-period-stats.md)), with the same version and stale checks: load per sample on the same stream, summed per band.
- Shown over four weeks as three shares of the load, each against **what the block planned** for the same weeks. The planned sessions already have an intensity class (`intensityOf` in [`shared/guards.ts`](../../apps/fartlek/src/shared/guards.ts)), so the planned split comes from the plan, not from a generic target. Example of the line: "Blocket planerade ~15 % av belastningen vid eller över tröskel, du ligger på 6 %."
- Without a plan, show the shares alone, with no target.

### 2. A status that reads load against performance

Reads the fitness trend (four to six weeks) together with the performance trends Fartlek already computes, and says what they mean together, with the reasons listed like Dagsform's:

| Load | Performance markers | Status (draft) |
| --- | --- | --- |
| rising | at least one improving, none worse | Produktiv |
| rising | flat or worse for three weeks or more | Mer belastning, ingen effekt än |
| holding or falling | holding | Håller |
| falling | worse | Tappar |
| form deep below its floor | worse | Defer to Dagsform and the form guard; no separate verdict |

Markers: threshold pace estimate, critical speed, easy pace at a fixed heart rate, best efforts. Each counts only when it has enough data in the window; the status says which ones it read. Hilly weeks are handled by GAP. Heat is not: a warm spell slows easy pace at a fixed heart rate, so the status should read that marker with the cost the [heat card](fartlek-heat.md) measures, or leave it out in warm weeks.

### 3. Garmin's own Training Effect as a second opinion

Shown on the activity, never used in Fartlek's own calculations:

- **The FIT session carries it.** In Garmin's FIT profile (`@garmin/fitsdk`), the session message has `totalTrainingEffect` (field 24, aerobic, 0–5 in tenths), `totalAnaerobicTrainingEffect` (field 137) and `trainingLoadPeak` (field 168, Garmin's EPOC-based load). The decoder Fartlek uses returns them by those names; checked on 2026-12-15 with a file written by the SDK's encoder. Fartlek keeps the FIT file of each synced run, so old runs can be read again without a new sync. Not yet checked on a real watch file.
- **The activity list carries it too**, as far as the community clients document: `aerobicTrainingEffect`, `anaerobicTrainingEffect`, `trainingEffectLabel` (the "primary benefit", e.g. tempo or VO2max) and `activityTrainingLoad`. `mapActivity` in [`providers/garmin.ts`](../../apps/fartlek/src/server/providers/garmin.ts) reads none of them today. The label is not in the public FIT profile, so it comes only from the list.
- **intervals.icu as the source:** its detail fetch downloads the activity's original file (`/activity/{id}/file` in [`providers/intervalsicu.ts`](../../apps/fartlek/src/server/providers/intervalsicu.ts)), and Fartlek keeps it like Garmin's. A run recorded on a Garmin watch therefore carries the same session fields through intervals.icu; only the label (from Garmin's activity list) is missing. Files from other brands' watches, and runs intervals.icu got without the original file, have no Training Effect, so the activity shows none.

## Not proposed

- A model of Fartlek's own for aerobic and anaerobic effect (EPOC). A lot of work for a number that is weakest on intervals.
- Generic target ranges for the three bands.

## Open

- Order: 3 is cheap (read and show three fields) and could go first; 1 needs a change to the per-run aggregate; 2 needs the most tuning.
- Zone 3 and undertröskel: undertröskel sessions sit around zone 3–4; do they need their own band, or is "at threshold" enough?
- Gym and other sports: their own share, or left out like in the period stats until thresholds per sport exist ([roadmap](fartlek-roadmap.md))?
- Where the status lives: Home's Belastning card, Utveckling, or both.
- Check the Training Effect fields on real watch files and in a real activity list response before building 3.
