---
title: Fartlek roadmap: progress graphs for data nerds, today first
summary: Who Fartlek is for (self-coached, data-loving marathon runners), the three-question test every feature must pass, what it won't try to be, and the build order from late 2026 to the 2028 triathlon
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek roadmap: progress graphs for data nerds, today first

Settled in a chat on 2026-11-12, after comparing Fartlek with TrainingPeaks and Runna. It builds on an earlier comparison with intervals.icu and TrainingPeaks (kept in the private notes) and changes one of its recommendations (see "What changed" below). The business side (money, hosting, Garmin's terms) is kept in the private notes too. Loose where the chat was loose: the order is firm, the details of each item are not.

## Who it is for

- **Data nerds who love seeing progress in graphs and digging into optimal training.** Not a Runna clone that tells you what to do: Fartlek shows, explains and suggests, and the runner decides ([never lock anything in](fartlek-suggest-week.md)).
- The sharpest niche is the **self-coached marathon runner**: second or third marathon, knows the basics, wants to plan their own blocks and understand why.
- What is actually unique: explainable numbers (Dagsform as a list of deductions, ⓘ tips with the app's own thresholds), planning your own blocks in text with a coach beside it, Swedish with week numbers, and open/self-hostable.

## The test for every new feature

Added 2026-12-17, when sick mode, injury mode, word scales and more check-in questions made the user ask whether Fartlek was drifting from helping self-coached runners. The aim is to help every runner learn and plan for themselves: good suggestions, never a runner who serves the plan. A feature is built only if it passes all three:

1. **It teaches, it doesn't just decide.** The runner knows more afterwards ("ovanför halsen eller i hela kroppen", what a missed week costs, why a session is there), even without the app.
2. **Ignoring it costs nothing.** No red, nothing that breaks, no nagging. "Behåll planen", "Det är inget" and "Justera själv" are always there, and skipping a question leaves the app working.
3. **The app works as well for a runner who never touches it.** Extra input sharpens the suggestions; it is never required.

The questions are asked at the start of every mocking session and again before building, with the answers kept on the feature's decision page ([`.claude/rules/fartlek-features.md`](../../.claude/rules/fartlek-features.md), added 2026-12-18).

What follows from it:

- **Many modes in the engine, one door for the runner.** Illness, injury, travel and no energy are one "Pausa" with a question, not four modes to choose between ([sick mode](fartlek-sick-mode.md)).
- **Questions start folded.** A check-in is one tap by default; detail opens only when something is wrong. After a run only effort is asked by default.
- **One suggestion at a time on Idag.** Cards that each make sense (the Monday check-in, the injury offer, a low-form warning) add up to a nagging coach, so Idag shows at most one.

## What we won't build

- Week suggestions for triathlon (balancing three sports and bricks is months of work; plan those weeks by hand).
- Push to watch through Garmin's partner API (a `.FIT` workout export is the cheap stand-in, if wanted).
- Coach/athlete sharing and social feeds.
- A daily "here's what to do" nag.

## Build order

Trends already has threshold pace, threshold HR, easy pace in an HR band (pace at a fixed effort), durability (efficiency drop on long runs), critical speed, intensity distribution, HRV and resting HR. So "pace over time" is mostly there; what's missing is the curve of best efforts, a prediction, and ways to compare sessions.

1. **"Idag" first on Home** (built, see [Idag](fartlek-today.md)). A card at the top that says what's on today ("9 tröskel 3x8"), today's Dagsform with its verdict, and what the two mean together ("8/10 – kör som planerat"). It extends the [Home redesign](fartlek-readiness.md) ("Dagsform först") rather than adding a card beside it, and it is where item 3 shows up. Cheap and opened every day.
2. **Best efforts → curve → prediction** (built, see [best efforts](fartlek-best-efforts.md)). One data foundation, three uses:
   - Extract best efforts per duration (1, 3, 5, 10, 20, 60 min) and distance from each run's stream.
   - **Best-effort curve**: this block over the previous one, and all-time bests. The running equivalent of a cycling power curve.
   - **Critical speed fitted from those efforts automatically**, so it no longer needs a dedicated test (today it is "estimated from tests").
   - **Predicted race time over time** for the next race, with the goal time as a line.
   - **Garmin's own prediction as a comparison line, if it's reachable.** The community clients read it from `metrics-service/metrics/racepredictions` (latest and daily, keyed by display name); untested with the personal API key, so try that one call before building anything. Treat it as a second opinion, not the answer.
3. **Suggested changes on events, not daily** (missed run and low form on a key session built without what-if numbers, see [Idag](fartlek-today.md)). Triggered by a missed session, Dagsform ≤ 5, or a session far over plan. Framed as a what-if with numbers rather than an order: "Skip Thursday's threshold → race-day form +8 instead of +12", with one or two alternatives (move it, shorten the long run). Built on the existing projection from the [block coach](fartlek-block-coach.md) and [suggest a week](fartlek-suggest-week.md); nothing changes until the runner accepts. Designed in detail (Monday check-in, miss reasons, pause by repeating the week) in [adaptive engine](fartlek-adaptive-engine.md).
4. **More graphs to dig into:**
   - **Zoom into a segment** of an activity's curves with stats for the selection (time, distance, pace, HR, HR drift, cadence, elevation gain). Cheap version first: tap a step band to zoom there; drag-select on desktop only, because on phones dragging fights scrolling and the crosshair. Streams in the curves are ~5 s samples, enough for averages, coarse for strides.
   - **Same session side by side**: the last five "3x8 tröskel" with pace, HR and drift per rep.
   - **Cadence at a given pace** over time (already proposed in [structured workouts](fartlek-structured-workouts.md)).
   - **Marathon pace in long runs**: how many km of each long run were at goal marathon pace, over the block.
5. **Multi-sport foundation, during 2027** (ahead of a half or full Ironman in 2028), so there is a year of per-sport data when the push starts:
   - Today other sports count as hrTSS against the *running* threshold HR, which is wrong (bike HR runs lower, swim HR is its own thing). *Softened 2026-11-30:* heart-rate load is judged on heart-rate reserve and each sport counts by a factor towards fitness and fatigue ([load from other sports](fartlek-load-other-sports.md)).
   - Thresholds per sport (FTP, swim CSS, run threshold), power-based TSS for the bike and sTSS for the swim, fitness per sport plus total, zones per sport. Roughly 1–2 weeks of evenings.
   - What it looks like and how it is stored is settled in [triathlon](fartlek-triathlon.md) (built in December 2026).
   - [Swimrun](fartlek-swimrun.md), as a session and a race with load per leg, and "Mina sporter" (December 2026).
   - Then: a bike power curve (same code as item 2), sport per session ~~in the block text~~ (the block text was removed on 2026-12-07, [Fartlek drops the block text editor](fartlek-no-block-text.md)), race mode with three sports.

## Next (added 2026-11-20)

After comparing with Runna again (Fartlek should be an alternative to it, the only other pure running app):

- **Mål till plan** first: a goal (race, date, goal or recent time, run days) to a plan in two minutes, working before Garmin history. Planned in [mål till plan](fartlek-goal-to-plan.md); its whole-road view (a skeleton of phases to an A marathon or half) is specified in [race plan skeleton](fartlek-race-plan-skeleton.md).
- **Later: the morning notification at scale.** It syncs Garmin for one user at a time; with a few hundred users at the default 08:00 the last one would wait close to an hour. Parallel syncs with a cap and a small spread around the time, before an open instance has that many users ([morning notification](fartlek-morning-push.md)).
- Garmin's Connect Developer Program (Health API for sync, Training API for workouts to the watch) is what an open hosted instance needs; personal API keys don't scale past friends.

## What changed

The earlier comparison recommended skipping curves and multi-sport as intervals.icu territory and framed Fartlek as "a coach, not an analysis tool". This page narrows that: Fartlek *is* for people who love analysis, but each graph comes with Fartlek's interpretation on top, and multi-sport is data and planning by hand ([triathlon](fartlek-triathlon.md)), not plan generation. Separate graphs are still preferred over one overloaded graph ([structured workouts](fartlek-structured-workouts.md)).

## Open

- Does Garmin's race prediction answer with a personal API key? Built to work either way; see [best efforts](fartlek-best-efforts.md).
- Whether a `.FIT` workout export is worth it before the multi-sport work.
