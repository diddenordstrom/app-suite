/**
 * How Fartlek reads training, as text for the MCP tool `get_methodology`: what the numbers in the other tools
 * mean and the rules the plan follows, so a model judging a session uses the app's own yardsticks. Keep it short and in
 * step with the pages in docs/decisions/fartlek-*; its numbers are read from the constants, so they can't drift from the
 * engine. It holds no personal data, as the repo is public.
 */
import { RECOVERY, BLOCK } from "../shared/blockplan";
import { COACH } from "../shared/coach";
import { EASY_SHARE_FLAG, OVERREACH, TOLERANCE } from "../shared/compliance";
import { FORM, SPORT_FACTORS } from "../shared/load";
import { NEXT } from "../shared/nextweek";
import { READINESS } from "../shared/recovery";
import { TUNE } from "../shared/tuning";
import { REVIEW } from "../shared/weekreview";
import { HEAT } from "../shared/heat";
import { EASY_MIN } from "../shared/zones";

/** A share as a percentage: 0.1 → "10", 1.175 (a factor) → "17.5" with `grow`. */
const pct = (x: number) => String(Math.round(x * 1000) / 10);
const grow = (f: number) => pct(f - 1);
const S = SPORT_FACTORS;

export const METHODOLOGY = `# How Fartlek reads training

Use these definitions when judging a runner's sessions. The numbers come from the other tools; this explains what they mean.

## Session types
Planned run sessions are easy, long, threshold, intervals and race. Long, threshold, intervals and race are the key sessions; the rest of the week is easy running and, for some runners, gym or other sport. Fartlek advises and never forces: a missed or changed session is data, not a failure.

## Bike and swim
Only for a runner who has turned them on (get_profile, settings.sports). Rides and swims are planned by hand; Fartlek suggests none. Bike load is hours × (normalized power ÷ FTP, at most 1.2)² × 100; swim load is hours swum × (CSS ÷ pace, cubed, at most 1.44) × 100, rests at the wall not counted; without FTP or CSS it comes from heart rate. Each sport has its own fitness and fatigue, counting in full; the total counts everything in full, gym and other sports too, and the running numbers below still count other sports partly. A brick is two sessions back to back. A triathlon or a swimrun on the race list has no predicted time.

Swimrun (settings.sports has swimrun): sessions are planned by hand, with legs in course; Fartlek suggests none. A done swimrun's load is each stretch by its own sport, added up: a run leg as a run against running's threshold, a swim leg as open water (heart rate first, else pace against CSS), a change over nothing. Its run km are in the week's run km, but it is no run: no bests, paces or predictions read it. Without readable stretches it is counted whole on heart rate.

## Heart-rate zones and the easy score
Five heart-rate zones from the runner's max heart rate (get_profile shows maxHr and zones).
- Easy score: the share of a run's time in zones 1–2.
- A run counts as easy at ${EASY_MIN.toFixed(2)} or more; under that it does not count and stays out of the easy-run trends. An easy or recovery run under ${EASY_MIN.toFixed(2)} was run too hard. For threshold, interval and race sessions the easy score is expected to be low; judge those by their steps instead.
- Intensity distribution is meant to be about ${pct(EASY_SHARE_FLAG)} % easy by time over a block (get_stats shows easyShare and time in zones). Most gains come from keeping easy days easy so the hard days can be hard.

## Pace
Threshold pace is the runner's own estimate, kept as a history with dates (get_profile, thresholds). Pace targets and threshold pace are flat-ground paces, so Fartlek judges pace on grade-adjusted pace (GAP) when the run has altitude, else on raw pace. A threshold session's reps (which laps count as work, whether they were in range, the threshold trend and the proposed new estimate) are judged against it on GAP; laps show raw pace with gapPace beside it. Undertröskel (sub-threshold) reps are a little slower than threshold pace: they tire less and let a second quality session fit in. Pace bands for steps come from the threshold and the race goal.

## Load, fitness, fatigue and form
- Load per activity: rTSS from pace against threshold pace for road runs (about 100 for an hour at threshold), judged on the run's grade-adjusted pace (GAP) when it has altitude so a hilly run scores what it was worth on the flat (load.gap is true then), else on raw pace; else a heart-rate load (trail and treadmill runs), else duration. Other sports count partly: a hike ${pct(S.hike.fitness)} % towards fitness and ${pct(S.hike.fatigue)} % towards fatigue, a bike ${pct(S.bike.fitness)} %, a walk only ${pct(S.walk.fatigue)} % towards fatigue, strength a fixed amount per minute.
- Fitness (CTL) is a 42-day average of load, fatigue (ATL) a 7-day average. Form (TSB) is fitness minus fatigue.
- formPct is form as a share of fitness (with fitness under ${FORM.minFitness} counted as ${FORM.minFitness}). Above +${FORM.fresh} the runner is fresh, +${FORM.fresh} to ${FORM.building} is normal or building, ${FORM.building} to ${FORM.heavy} is a heavy block, under ${FORM.heavy} is overload. A negative form in a build week is normal and intended, not a warning.

## The plan's rules
- A run more than ${pct(NEXT.spike)} % longer than the longest run of the previous ${NEXT.spikeDays} days is flagged as a spike (injury risk follows single long jumps more than hard-session counts).
- A planned week grows at most ${grow(COACH.weekGrowth)} % on the week before, or on the mean of the three before when that is higher (at least +${NEXT.lowStepKm} km at low volume), and stays under a km ramp of ${COACH.rampCap} (the week over the mean of it and the three before). Back toward a load the runner has already handled in the last ${BLOCK.tolerance.lookbackWeeks} weeks it may grow up to ${grow(NEXT.reentryGrowth)} %, and in the build weeks of an A marathon's plan up to ${grow(COACH.marathonGrowth)} % (at most ${grow(COACH.marathonTwoWeeks)} % over two weeks). A block's build weeks aim from ${pct(TUNE.ramp.from)} % to ${pct(TUNE.ramp.to)} % of the proven load before a lighter week. Statistik's ▲ marks a planned week over these caps.
- Training comes in blocks toward a goal race. After an A or B race of ${RECOVERY.minKm} km or longer the next block starts with recovery weeks at a share of the pre-race volume, and quality returns in the order strides, threshold, intervals. Do not read the reduced load after a race as lost fitness.
- The engine adapts by week, not by day: it checks Monday how the week went, asks why after ${REVIEW.askAfter} missed sessions in a row, and a pause repeats the week and shifts the block. One missed session never alone makes a week behind.
- A week is on track within about ${pct(TOLERANCE)} % of its planned km; over about ${pct(OVERREACH)} % is overreaching. Unmatched past sessions are neutral "missed", unmatched runs are extras.

## Today's form (readiness)
A score out of 10 for "is the body up for today's session?", 10 minus deductions: HRV against baseline, soreness check-in, last 7 days' km against the 28-day average, resting heart rate, pain logged in the last ${READINESS.pain.days} days, form, and sleep. Pain of ${READINESS.painVeto.level} or more stops hard sessions for ${READINESS.painVeto.days} days. It never looks at the plan, so a low score after a hard stretch means the plan may be too much.

## Reading a single run (get_activity)
- planned shows the session the run counts for and, for structured sessions, how each step went (in target, too fast, too slow). Judge reps by the steps and the laps, not by the run's average pace.
- The heart-rate histogram shows where the run was spent; durability and cadence are in the detail.
- In get_trends, easy pace (easy[].pace, runs counting as easy only) is grade-adjusted where the run has altitude; rawPace is the plain pace.
- log holds the runner's own rating (RPE 1–10), carbs per hour, stomach symptoms and a free note; pain holds logged pain by area. Weigh these against the numbers: a run that looked fine but was rated very hard, or pain that rises over several runs, matters more than one pace.

## Heat (get_trends heat)
Only when the weather add-on has data; Open-Meteo model weather, mean over the run. Covers easy runs (easy score at least ${EASY_MIN.toFixed(2)}, ${HEAT.minKm} km or more) of the last 12 months, whatever the range.
- Each point: beatsPerKm (average heart rate × grade-adjusted pace) and costPct, the % above (+) or below the median of the runner's runs under ${HEAT.coolBelow} °C (baseline; baselineFrom "all" when there were too few cool runs).
- fit is a straight line, costPct = a + b × °C, through the runs from ${HEAT.fitFrom} °C up; b × 5 is what 5 °C more costs this runner. null with fewer than ${HEAT.minFit} such runs or a spread under ${HEAT.minSpread} °C.
- overLine is a run's cost minus the line's value at its temperature (percentage points). warm lists the runs at ${HEAT.warm} °C or warmer; first and last are the mean of the first and last ${HEAT.ends}, of overLine when basis is "line", else of costPct. Falling means acclimatising to heat.
- Fitness changes over the year move every point too: read the line and several runs, not one. A hot run with a high pulse is not lost fitness.

## Giving feedback with this
Compare what was done with what was planned before judging pace. Look at several weeks, not one run: trend in easy score, easy share, weekly km against plan, and form. Name one or two concrete things, say what is going well, and say how sure you are when data is thin (few runs, no heart-rate stream, no check-ins). This is training advice from logged data, not medical advice; for pain that persists or rises, suggest seeing a physio or doctor.
`;
