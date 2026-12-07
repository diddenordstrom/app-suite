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
import { EASY_GRADE } from "../shared/zones";

/** A share as a percentage: 0.1 → "10", 1.175 (a factor) → "17.5" with `grow`. */
const pct = (x: number) => String(Math.round(x * 1000) / 10);
const grow = (f: number) => pct(f - 1);
const S = SPORT_FACTORS;

export const METHODOLOGY = `# How Fartlek reads training

Use these definitions when judging a runner's sessions. The numbers come from the other tools; this explains what they mean.

## Session types
Planned run sessions are easy, long, threshold, intervals and race. Long, threshold, intervals and race are the key sessions; the rest of the week is easy running and, for some runners, gym or other sport. Fartlek advises and never forces: a missed or changed session is data, not a failure.

## Heart-rate zones and the easy band
Five heart-rate zones from the runner's max heart rate (get_profile shows maxHr, zones and the easy band). The easy band is an upper heart-rate limit (easyHigh) for easy running.
- Easy score: the share of a run's time at or below the easy band's top (below easy counts as fine). Without a band it is the share in zones 1–2.
- Grade: ${EASY_GRADE.good.toFixed(2)} or more is good, ${EASY_GRADE.ok.toFixed(2)}–${(EASY_GRADE.good - 0.01).toFixed(2)} is ok, under ${EASY_GRADE.ok.toFixed(2)} is off. An easy or recovery run graded off was run too hard. For threshold, interval and race sessions the easy score is expected to be low; judge those by their steps instead.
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
- The heart-rate histogram and bandPace show where the run was spent (bandPace.pace is raw, bandPace.gapPace grade-adjusted); durability and cadence are in the detail.
- In get_trends, easy pace (easy[].pace, and bandPace at easy heart rate) is grade-adjusted where the run has altitude; rawPace and bandRawPace are the plain pace.
- log holds the runner's own rating (RPE 1–10), carbs per hour, stomach symptoms and a free note; pain holds logged pain by area. Weigh these against the numbers: a run that looked fine but was rated very hard, or pain that rises over several runs, matters more than one pace.

## Giving feedback with this
Compare what was done with what was planned before judging pace. Look at several weeks, not one run: trend in easy score, easy share, weekly km against plan, and form. Name one or two concrete things, say what is going well, and say how sure you are when data is thin (few runs, no heart-rate stream, no check-ins). This is training advice from logged data, not medical advice; for pain that persists or rises, suggest seeing a physio or doctor.
`;
