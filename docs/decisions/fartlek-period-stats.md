---
title: Fartlek period stats: time in zone, threshold and target pace over any period
summary: Statistik with two tabs and their own pickers. Period ("Vad gjorde jag?") sums a week, month, block, 12 weeks or custom range, stepped with arrows (km per week with plan and weeks ahead, time in HR zone and against threshold and target pace on grade-adjusted pace, weekly split, plan against actual); Utveckling ("Blir jag bättre?") draws every trend curve over 3 or 6 months (the default), a year or everything, on one shared time axis
type: decision
status: accepted
updated: 2026-12-01
---

# Fartlek period stats: time in zone, threshold and target pace over any period

Settled 2026-11-26. The server side (the stored per-run aggregate and GET /api/stats) is built; the page is being built. The idea: look at training through one chosen period and see how the time was spent, instead of reading trends over a fixed window.

## What exists

- Time per HR zone per run: `zoneSecs` from Garmin, or recomputed from the stored stream with the runner's own zones ([`shared/zones.ts`](../../apps/fartlek/src/shared/zones.ts)).
- Threshold pace and HR estimates, intensity distribution, critical speed and a block-versus-previous-block comparison for best efforts, all on Trends (since 2026-11-27 a view of Statistik, since 2026-11-29 its Utveckling tab, [`pages/StatsTrends.tsx`](../../apps/fartlek/src/client/pages/StatsTrends.tsx)), each with its own time window.
- A goal time per race ([`goalPace`](../../apps/fartlek/src/shared/recovery.ts)).
- Grade-adjusted speed (GAP) is already used by best efforts and the race models when at least half the samples have it ([`shared/bestefforts.ts`](../../apps/fartlek/src/shared/bestefforts.ts)), but it is only in the on-demand parse of a stream and never stored.

What is missing is one period that drives everything, and time spent at a pace rather than only in an HR zone.

## Decisions

**A period picker** shared by the whole page: today, this week, last week, a chosen ISO week, this month, last month, this block, last block, and a custom date range. The page compares **a chosen period with another chosen period** (the default is the one before it). The choice survives moving between views.

**Key figures, shown as the difference between the two periods** ("selected against selected"). No generated sentence: the numbers and their change are the message.

- Total time, distance, number of runs, longest run.
- **Time in zone**, zones 1–5.
- **Time relative to threshold, in three bands: below, at and above.** Judged on **grade-adjusted pace**, with pace as the fallback when a stream has no GAP. "At" is **±3–5 %** of threshold pace (a runner with a 4:45 threshold aims at about 4:40–5:00; the width is tuned on real runs). On heart rate there is no separate threshold band: threshold on HR is **time in zone 4**, which the zone bars already show ([zone model](fartlek-hr-zones.md)).
- **Time at target pace**, judged on GAP with the same margin. The target is **today's target pace for the plan** (the plan's A race goal), not the one that held when the run was made: the row means "compare training data with X", where X is the pace being worked towards now. No A race or no goal time: the row is hidden.
- Plan against actual for the period (planned km, done km, missed sessions).

**Threshold at the time.** A past run is judged against the threshold that held on its date (the history exists), so a period three months back does not look worse because fitness has grown. Only the target pace is "as of today".

**Aggregate at sync.** Each run gets stored seconds per band (zones, below / at / above threshold, at target), filled when the activity is synced and recomputed when thresholds, zones or the target change. The page then sums rows instead of reading streams, and GAP, which is not stored in the stream, is used once while the stream is parsed. The target row has to be recomputed whenever the target moves, because it is judged against today's value.

**How the aggregate is stored** (built). One row per run in `activity_bands` ([`server/bands.ts`](../../apps/fartlek/src/server/bands.ts), the computation in [`shared/bands.ts`](../../apps/fartlek/src/shared/bands.ts)), holding the seconds and the inputs they came from: a version, the threshold pace on the run's date, today's target pace, which zones (the runner's or the watch's) and the run's detail (status and parse version). A row whose inputs no longer match is computed again. A new threshold estimate redoes only the runs it covers, a new target or new zones redo every run, and a stream that arrives after the run was first counted gets used. Rows are filled after each sync and by a background backfill at startup. When the page is read they are also filled within a time budget, the page's periods first; whatever is left carries on in the background, and the response says how many runs of the two periods are still waiting. The stream is the kept FIT file at 1 s with GAP, else the stored ~5 s one, as for best efforts. Each sample counts its gap to the next one, capped at 30 s, as the zones do. Samples slower than 1 m/s count as standing still and fall in no pace band. A run without a stream gets the watch's zones and its duration, and no pace bands.

**Target pace** is the goal pace of the next A race (on or after today) with a goal time. Without a goal, its locked race pace is used. The "at" band is ±3.5 % for now (`BAND_SHARE`).

**The response** (`GET /api/stats?from&to&cmpFrom&cmpTo`, contract in [`shared/periodstats.ts`](../../apps/fartlek/src/shared/periodstats.ts)):
- Totals per period, summed from the rows.
- Plan against done, from the run sessions dated in the period. They are matched to runs the way the plan page matches them: done or short counts as done, and key sessions are the plan's key types (long, threshold, intervals and race).
- The runs of both periods, each with the kind of session it matched.
- Weekly run km over at least 12 Monday weeks covering both periods, and the blocks in that span.

With no periods given, this month to today is compared with the same days of last month. With only A given, it is compared with the same number of days just before it. A period may be up to 400 days.

**Running only.** Gym and cross-training stay out of the pace and zone bands, since their HR is judged against running zones today. They show as plain time. Later, once thresholds per sport exist ([roadmap](fartlek-roadmap.md)), the page can filter per sport.

**Filtering the activity list** by the same measures: "runs with at least 10 min at threshold", "runs with time at target pace", "runs with time above threshold".

## Where it goes

A new page, built beside Trends first. Trends stays until the new page covers what it shows (threshold, easy pace, durability, critical speed, intensity distribution, HRV and resting HR); the charts that fit a period move over, the long-term curves stay as history. When nothing on Trends is missing from the new page, Trends is removed and the route redirects. Not a rewrite: the cards are reused.

## Build order

1. Period picker and the per-run aggregate (zones first, then threshold and target bands). Built.
2. The Statistik page (`client/pages/Stats.tsx`, route `/stats`, in the menu before Trender), from the design mock "C · rapport med spegel": mirrored header and key figures with the difference as the big number, a thin ribbon of all run time per period, a 12-week timeline where a week or a block can be clicked, mirror cards for zones and for threshold and target pace, day against day mirrored around a line, plan against actual with a tick for the other period, and the run list with filters and a small zone bar per run. Periods of different length are compared over the same number of days from each start ([`shared/periods.ts`](../../apps/fartlek/src/shared/periods.ts)), and the page says so. Built.
3. Plain totals first, comparison on demand (2026-11-26, after using the page live). The mirrored page answered "what changed?" when the main question is "how much time did I spend at threshold, in each zone, at target pace?", and the differences as the big numbers were hard to read. The page now shows one period with its absolute times and shares as the big figures (run time, distance, runs, longest, time at threshold, time at target pace; a bar per zone and per pace band on one scale, with h:mm and per cent). A "Jämför med …" switch, off by default and remembered per browser, adds the other period to the same cards: a thin lavender bar and a difference chip with the other value beside each figure, day against day mirrored, the plan's tick and the second ribbon. One page with a switch rather than two designs to pick between, so the figures stay where they are and only gain context. Built.
4. The chosen period's frame on the timeline can be dragged: the body moves it, the edges stretch it, a drag across the weeks draws a new one, and arrow keys (with Shift for the length) do the same from the keyboard. It snaps to whole weeks up to this week; the comparison period follows the usual rule when it is let go. The timeline always runs up to this week, so a period dragged back can be dragged forward again. Built.
5. Moving the remaining cards over from Trends, then removing Trends (settled and built 2026-11-27; the shared picker, the dropped cards and the period-driven window were reversed on 2026-11-29, see step 6). Statistik and Trends answer different questions: "how did I spend my time in this period?" is a sum over the period, "how is this measure changing?" is a curve over months, and a curve cut down to one week says nothing. So they become **one page with two views, Period | Trender**, under one menu item and one period picker, rather than two menu items whose periods compete. `/trends` redirects to `/stats` with the Trender view.
   - **Dropped, Statistik already shows them:** km per week (the 12-week timeline), intensity distribution (time per zone for the period) and plan followed (plan against actual).
   - **Curves with the period marked:** HRV, resting HR, threshold pace and HR, and fitness / fatigue / form. The chart shows a longer window with the chosen period shaded (`xBands` on `LineChart`), the comparison period too when the switch is on, and the big number on top is about the period: HRV and resting HR as the period's mean against the other period, threshold pace as its value at the start and end of the period, form as its value at the period's end.
   - **History, the period at most shaded:** best efforts, critical speed, VO2max, easy pace, durability, fuel and felt effort.
   - **The window follows the period** instead of Trends' fixed 12 / 26 / 52 weeks: about four times the period's length, at least 12 weeks, always reaching back past the earliest period shown, at most two years (`trendWeeks` in `client/trendperiod.ts`, removed on 2026-11-29). `GET /api/trends?weeks=` now drives every curve from that window (load, HRV and resting HR, easy pace, fuel, felt effort, durability), where they used to stop at 35 or 90 days. Threshold sessions are drawn from the window's start.
   - **Built as:** the view lives in the URL (`/stats?view=trends`), so old links and `/trends#same` land on it; the period card and the compare switch stay on top in both views. Pain over the last five runs stays on the Trender view as history. The Trends tour is down to load and threshold. `/api/trends` still returns km per week (`weekly`), because the portfolio's Fartlek landing draws its own copy of the old card from it; that card and the copy of the load card can be redone when the landing is next touched.

6. **Two tabs, each with its own picker** (settled and built 2026-11-29, after using step 5). One picker for both views made the curves follow a period they had no use for, and dropping km per week, the weekly split and plan followed left the period view unable to show how a block is going. The two tabs answer two questions, so each gets the picker that fits its question.
   - **Period, "Vad gjorde jag?"** Pills Vecka | Månad | Block | 12 v | Egen, with ‹ › to step to the period before or after of the same kind, never past the current one (`stepChoice` in [`shared/periods.ts`](../../apps/fartlek/src/shared/periods.ts)). Block shows the ongoing block, else the last one; 12 v is the twelve weeks up to this week. The draggable 12-week timeline is gone (the arrows and pills replace it); the run ribbon and the "Jämför med …" switch stay. In order: key figures (distance against planned, run time and runs, plan followed as done / planned sessions, form at the period's end), **Km per vecka** at full width, longest run per week, time in HR zone, against threshold and target pace, **Fördelning per vecka** (time in zones 1–2 / 3 / 4–5 per week, back from Trends), plan against actual when anything was planned, day by day and the runs.
   - **Km per vecka, reversing "dropped".** A real chart: an axis with gridlines, done km per week (signature colour inside the period, muted for the weeks around it), the plan as a tick on past weeks, this week as done so far plus the rest of its plan dashed, planned weeks ahead dashed, the blocks as a strip under the week labels (the ongoing one in the signature colour, a tap picks it), a legend, and a ▲ with a warning line where a planned week grows more than 10 % on the bigger of the two weeks before (`rampOver` in [`shared/periodstats.ts`](../../apps/fartlek/src/shared/periodstats.ts), the rule the old Trends card used). **Window:** from the period's first week, padded back with earlier weeks to at least 8 bars; if the period reaches this week, the planned weeks ahead are added, to the end of the ongoing block with Block and otherwise 4 weeks, but only as far as a plan exists. A past period shows no weeks ahead. The subtitle gives the mean, the biggest week and how far it is planned.
   - **`GET /api/stats`** gains `ahead=block`, and per week of that window: done and planned km, `current` / `future`, the longest run, the seconds in zones 1–2 / 3 / 4–5 (from the stored bands) and the ramp. Each period's totals gain fitness and form on its last day.
   - **Utveckling, "Blir jag bättre?"** (English "Progress") replaces the Trender view; `?view=progress`, and `?view=trends` and `/trends` land on it. Its own range, 6 mån | 1 år | Allt, default Allt from the first activity, not tied to the Period tab (`GET /api/trends?range=6m|1y|all`; `weeks=` still works for the portfolio's landing, which reads `weekly`). Past about a year and a half the daily curves (load, HRV, resting HR) are thinned to one point a week, wellness as weekly means. Every card from Trends stays, grouped under Volym (new **Km per månad**, the running month marked), Belastning och form, Prestation, Återhämtning, and Löpekonomi och bränsle. Every curve has its value now on top and the change since the window's start, green when better and in the warning colour when worse (lower is better for pace and resting HR; threshold HR has no better direction; HRV and resting HR compare the first and last seven values). Blocks lie behind every curve as faint bands, the ongoing one tinted in the signature colour; a tap opens the Period tab on that block (`/stats?block=ID`). Races are dashed markers.
   - **Terminology.** In Swedish, GAP is "Lutningsjusterat tempo (GAP)" everywhere in Fartlek; English keeps "grade-adjusted pace (GAP)".

7. **Utveckling opens on 6 months, and every curve shares the range's time axis** (settled and built 2026-12-01, after using step 6 with years of watch data).
   - **Range.** 3 mån | 6 mån | 1 år | Allt, default 6 mån, the choice remembered per browser (`?range=` still works). Allt as the default reached back to the first activity, which for someone who has worn the watch for years is a decade: the load curve went flat, km per month became slivers, and curves that only have a few months of data (threshold, fuel) looked unrelated to the rest. 3 mån is about one block. The "Från …" line names the year when it is not this year.
   - **One x-axis per range.** Each curve used to fit its own data, so with "6 mån" the threshold curve still showed only its last two months while HRV showed six, the block bands did not line up from card to card, and changing the range did nothing to most cards. Now every curve spans the window (`xDomain` on `LineChart`); the load curve runs on to the plan's end. A measure that only started later is a line that starts partway along, which is the honest picture, and its change reads "since" its first point.
   - **Pace axes** step in whole seconds and minutes (5 s, 10 s, 30 s, 1 min …), not 100 s (`yTime`), and best pace per duration no longer labels 1 h 59.6 min as "1 h 60".
   - **Fixed:** fuel, felt effort and durability came newest first from the server, so the fuel card called its oldest run "latest" and counted the change backwards.

## Open

- The exact "at" width (3 % or 5 %; 3.5 % for now), tuned on real runs.
- Easy pace and durability stay curves on Utveckling; whether either later gets a period figure on the Period tab.
- Whether Utveckling should drop cards that need hand-logged data (felt effort, fuel) when there is too little of it in the range, instead of an empty card.
- A whole month or block is still cut to the length of the one before it (the equal-length rule), also when the comparison is off; whether the Period tab should sum the whole period when not comparing.
