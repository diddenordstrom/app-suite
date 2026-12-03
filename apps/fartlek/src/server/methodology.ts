/**
 * How Fartlek reads training, as text for the MCP tool `get_methodology`: what the numbers in the other tools
 * mean and the rules the plan follows, so a model judging a session uses the app's own yardsticks. Keep it short
 * and in step with the constants it names (shared/zones.ts, load.ts, periodstats.ts, recovery.ts, compliance.ts)
 * and the pages in docs/decisions/fartlek-*; it holds no personal data, as the repo is public.
 */
export const METHODOLOGY = `# How Fartlek reads training

Use these definitions when judging a runner's sessions. The numbers come from the other tools; this explains what they mean.

## Session types
Planned run sessions are easy, long, threshold, intervals and race. Long, threshold, intervals and race are the key sessions; the rest of the week is easy running and, for some runners, gym or other sport. Fartlek advises and never forces: a missed or changed session is data, not a failure.

## Heart-rate zones and the easy band
Five heart-rate zones from the runner's max heart rate (get_profile shows maxHr, zones and the easy band). The easy band is an upper heart-rate limit (easyHigh) for easy running.
- Easy score: the share of a run's time at or below the easy band's top (below easy counts as fine). Without a band it is the share in zones 1–2.
- Grade: 0.90 or more is good, 0.80–0.89 is ok, under 0.80 is off. An easy or recovery run graded off was run too hard. For threshold, interval and race sessions the easy score is expected to be low; judge those by their steps instead.
- Intensity distribution is meant to be about 80 % easy by time over a block (get_stats shows easyShare and time in zones). Most gains come from keeping easy days easy so the hard days can be hard.

## Pace
Threshold pace is the runner's own estimate, kept as a history with dates (get_profile, thresholds). Pace targets and threshold pace are flat-ground paces, so Fartlek judges pace on grade-adjusted pace (GAP) when the run has altitude, else on raw pace. A threshold session's reps (which laps count as work, whether they were in range, the threshold trend and the proposed new estimate) are judged against it on GAP; laps show raw pace with gapPace beside it. Undertröskel (sub-threshold) reps are a little slower than threshold pace: they tire less and let a second quality session fit in. Pace bands for steps come from the threshold and the race goal.

## Load, fitness, fatigue and form
- Load per activity: rTSS from pace against threshold pace for road runs (about 100 for an hour at threshold), judged on the run's grade-adjusted pace (GAP) when it has altitude so a hilly run scores what it was worth on the flat (load.gap is true then), else on raw pace; else a heart-rate load (trail and treadmill runs), else duration. Other sports count partly: a hike half towards fitness and 70 % towards fatigue, a bike 70 %, strength a fixed amount per minute.
- Fitness (CTL) is a 42-day average of load, fatigue (ATL) a 7-day average. Form (TSB) is fitness minus fatigue.
- formPct is form as a share of fitness (with fitness under 40 counted as 40). Above +5 the runner is fresh, +5 to -10 is normal or building, -10 to -30 is a heavy block, under -30 is overload. A negative form in a build week is normal and intended, not a warning.

## The plan's rules
- A run more than 10 % longer than the longest run of the previous 30 days is flagged as a spike (injury risk follows single long jumps more than hard-session counts).
- A planned week should grow at most about 10 % over the larger of the two weeks before it (ramp). Build weeks follow roughly 100 % → 105 % → 110 % of proven load before a lighter week.
- Training comes in blocks toward a goal race. After an A or B race of 10 km or longer the next block starts with recovery weeks at a share of the pre-race volume, and quality returns in the order strides, threshold, intervals. Do not read the reduced load after a race as lost fitness.
- The engine adapts by week, not by day: it checks Monday how the week went, asks why after two missed sessions in a row, and a pause repeats the week and shifts the block. One missed session never alone makes a week behind.
- A week is on track within about 15 % of its planned km; over about 25 % is overreaching. Unmatched past sessions are neutral "missed", unmatched runs are extras.

## Today's form (readiness)
A score out of 10 for "is the body up for today's session?", 10 minus deductions: HRV against baseline, soreness check-in, last 7 days' km against the 28-day average, resting heart rate, pain logged in the last 7 days, form, and sleep. Pain of 8 or more stops hard sessions for three days. It never looks at the plan, so a low score after a hard stretch means the plan may be too much.

## Reading a single run (get_activity)
- planned shows the session the run counts for and, for structured sessions, how each step went (in target, too fast, too slow). Judge reps by the steps and the laps, not by the run's average pace.
- The heart-rate histogram and bandPace show where the run was spent (bandPace.pace is raw, bandPace.gapPace grade-adjusted); durability and cadence are in the detail.
- In get_trends, easy pace (easy[].pace, and bandPace at easy heart rate) is grade-adjusted where the run has altitude; rawPace and bandRawPace are the plain pace.
- log holds the runner's own rating (RPE 1–10), carbs per hour, stomach symptoms and a free note; pain holds logged pain by area. Weigh these against the numbers: a run that looked fine but was rated very hard, or pain that rises over several runs, matters more than one pace.

## Giving feedback with this
Compare what was done with what was planned before judging pace. Look at several weeks, not one run: trend in easy score, easy share, weekly km against plan, and form. Name one or two concrete things, say what is going well, and say how sure you are when data is thin (few runs, no heart-rate stream, no check-ins). This is training advice from logged data, not medical advice; for pain that persists or rises, suggest seeing a physio or doctor.
`;
