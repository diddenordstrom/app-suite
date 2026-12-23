---
title: Fartlek takes triathlon: three sports in the planner, planned by hand
summary: How bike and swim become full sports in Fartlek - bars in time stacked by session, thresholds and zones per sport, one settings page per sport, bricks, block goals per sport - the numbers and their sources, what a run-only runner sees (almost nothing new) and what is still unverified
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek takes triathlon

Item 5 of the [roadmap](fartlek-roadmap.md#build-order), taken from "data foundation" to something a self-coached triathlete can plan and follow in. Mocked and settled 2026-12-22, and built the same week.

## Fixed

- **Fartlek doesn't suggest triathlon weeks.** The runner plans them by hand ([what we won't build](fartlek-roadmap.md#what-we-wont-build)). The engine keeps suggesting run weeks.
- **The planner keeps its design.** Triathlon goes into the rows, slots and dialogs that exist ([two sessions a day](fartlek-two-sessions-a-day.md)).
- **Bike and swim are off from the start.** With only running on, every number and suggestion is as before. Three small things show anyway: the row "Fler sporter" in the settings, two runs on a day split into two parts of Home's bar, and the back arrow.

## What the runner sees

- **Colours.** Running keeps its type icons and colours; bike is ochre, swim petrol, gym grey. Checked for colour-blind separation. Blue was dropped: too close to the app's lavender.
- **Amounts.** Bike in time, swim in metres, running in km. The week shows one row per sport: done / so far, and the whole week under it.
- **The planner's week on desktop** puts a day's sessions beside each other in fixed columns; on a phone they stack.
- **Home's bars are time as soon as the week has more than running**, one part per session, the day's first session at the bottom. Filled is done, outlined planned, dashed missed. A run-only week keeps km; two runs on a day are split into two parts.
- **A brick is two ordinary sessions**, the second marked "Direkt efter cykeln". Each part has its own plan and result and can be moved alone.
- **Key sessions** are threshold, intervals and long sessions in any of the three sports, swimming included.
- **Block goal**: hours, hours per sport, run km, or none. A block without the engine says "Planera v. N" where a run block says "Räkna om resten". The phase is a label with an explanation.
- **Settings: one page per sport** with threshold, zones and days, and the whole week in one grid under the training settings. "Puls och tempo" becomes the Running page once more sports are on.
- **Back is an arrow beside the page's title**, without text, on every page that has a way back. It goes to the page the runner came from, else to the page's parent, and its screen-reader name says which.
- **"Löpkondition"** is what Home and Framsteg call running fitness while a sport is on, since it counts bike and swim at 70 % and isn't how fit the whole body is. "Form per sport" has a row for gym and the rest, so its column adds up.

## Data structure

| Part | Decision |
|---|---|
| Planned session | Keep `type: "cross"` + `sport` and add a nullable `effort` (easy, long, threshold, intervals). Everything that reads `threshold` as a run stays right; key sessions read `effort` too |
| Activity | Keep `isRun` and add a sport beside it; ask per question ("has power", "has pace") only where bike and swim need it |
| Thresholds | A `sport` column on the same table, existing rows are running, unique on user + sport + date. Bike: FTP and heart rate. Swim: CSS, heart rate optional |
| Brick | A link from the second session to the first on the same date |
| Steps | Extend `v: 1` with watts, share of FTP, CSS and metres. Stored steps stay valid |
| Blocks | Minutes in total and per sport beside `goalKm` |
| "Din vecka" | A cross day gets a sport, and a day can hold a run and a ride or a swim. Days stored without a sport read as "Annat" |
| Own zones | Per sport |

## Numbers

**Thresholds.** FTP is 95 % of the average of 20 all-out minutes (258 W gives 245). CSS is (400 m time − 200 m time) ÷ 2 per 100 m (7:12 and 3:24 give 1:54); the 400 must take more than twice the 200, else the times are swapped or the 200 wasn't all-out. Either can be typed in. When a test is saved, the server works the number out from it. A threshold holds from its date, and earlier sessions keep the one they had. As in running, the very first threshold also covers everything before it.

**Zones.**

| | Bounds of zones 1–4 | Example |
|---|---|---|
| Bike power | 55, 75, 90, 105 % of FTP | 245 W: 135, 184, 221, 257 |
| Swim pace | 115, 107, 102, 98 % of CSS pace, slowest first | 1:54: 2:11, 2:02, 1:56, 1:52 |
| Heart rate, bike and swim | running's shares (80, 89, 95, 102 %) of the sport's own threshold heart rate | 162: 130, 144, 154, 165 |

A pace on a bound belongs to the slower zone. The runner's own bounds always win. Coasting counts as zone 1. Open water gets no time in pace zones.

**Load**, 100 for an hour at threshold:

- Bike: hours × (normalized power ÷ FTP)² × 100, on the average when there is no normalized power, with the share held to 1.2.
- Swim: hours swum × (CSS ÷ pace)³ × 100, with the cube held to 1.44. The rest at the wall is not counted. When the watch doesn't say how long it was, the whole time is used, the load reads a little low, and the app says so. The ceiling is there for a pool set to the wrong length, which would otherwise count eight times.
- Open water goes by heart rate first and by pace only without it: 10 % wrong on the distance is about 30 % on the load.
- Without power or pace against a threshold: heart rate against the sport's own threshold heart rate, else against running's as before.
- A sport that is off is counted as before. So is a planned ride or swim without an effort.

**Planned load.** A ride's or swim's effort sets its share of threshold, for the bike .65, .72, .82 and .83 (easy, long, threshold, intervals) and for the swim .88, .90, .94 and .95, cubed. A swim is counted on its metres, else on 85 % of its minutes. A ride with only km is taken at 27 km/h. Steps are counted one by one, standing still as nothing. Without FTP or CSS a planned session counts as any other cross session (.6), on its time.

**Fitness.** Each sport's own fitness counts its load in full. The total counts every activity in full, gym and walks included, but not yoga and other mobility, which are recovery. Running fitness, which the plan and Dagsform read, keeps its shares (bike and swim 0.7). It moves only through the loads themselves: once a sport is on and has a threshold, a ride's 0.7 is taken of a load judged on power and not on heart rate.

**Sources.** Swim load follows the published swim version of the training stress score: speed as a share of threshold speed, cubed, times hours swum, with rest left out ([method](https://www.trainingpeaks.com/learn/articles/calculating-swimming-tss-score/)). The cube reflects that drag grows with about the square of speed ([Toussaint 1988](https://pubmed.ncbi.nlm.nih.gov/3417695/)); it is a convention, not something a training study has proved. CSS is the slope between two all-out swims ([Wakayoshi 1992](https://pubmed.ncbi.nlm.nih.gov/1521952/), [Dekerle 2002](https://pubmed.ncbi.nlm.nih.gov/11842355/)). It lasts about 24 minutes on average ([Dekerle 2009, summary](https://coachsci.sdsu.edu/swim/training/dekerle.htm)) and lies above the speed where lactate stays level ([Dekerle 2005](https://pubmed.ncbi.nlm.nih.gov/16195984/)). There is no standard for speed bands around CSS: ours are set close to published coaching bands ([example 1](https://sporttracks.mobi/node/14631394), [example 2](https://blog.swimsmooth.com/p/understanding-training-zones)) but as shares, so they fit slow and fast swimmers alike. Peak heart rate is 11–14 beats lower in the water ([DiCarlo 1991](https://pubmed.ncbi.nlm.nih.gov/1889941/), [Roels 2005](https://pmc.ncbi.nlm.nih.gov/articles/PMC1725090/)), so a swim judged on running's threshold heart rate reads low. Ride load and normalized power are [the usual ones](https://www.trainingpeaks.com/learn/articles/normalized-power-intensity-factor-training-stress/), and bike zones are [Coggan's levels](https://www.trainingpeaks.com/learn/articles/power-training-levels/) with everything above 105 % joined. FTP as 95 % of 20 minutes is right on average but can miss by about 9 % for one rider ([2019 study](https://pubmed.ncbi.nlm.nih.gov/30676826/)). The shares for planned sessions, the 85 % of pool time, 27 km/h and the ceiling are our own estimates.

## Rules

**The planner**

- **Rows per sport**: swim, bike and run, each in its own unit. Gym and other sports have no row, but their time is in "Tid" and they count in "Pass". The run row keeps the week's km target when there is one, as the run tile does.
- **A day's sum** stands on a day that is today or later with two or more sessions still to do. It is time (and load on wide screens) as soon as one of them isn't a run, km when all are runs. A day where something is already done has no sum: what is left is one session, and it says its own amount.
- **"missat"** stands on a session from an earlier day of the running week in a mixed week. A run-only week says so only when the week is over, as before. The session can still be done or moved; nothing else reads the word.
- **Estimated time** (a run planned in km, a swim without minutes) is in the sums. They say so in their title text, and the dialog writes "cirka".
- **Sessions side by side** when two columns of 14 rem fit, else stacked. The two halves of a brick never part: they wrap together, with the line between them.
- **In the month's narrow cells** a ride or a swim is its icon and amount, with its effort under it; its full name is the cell's label.

**The session dialog**

- With a sport on: Sport first, then what kind of session. "Annat" holds gym, cross-training by sport and rest. A sport that is off is offered only by a session that already has it.
- A new session starts at the weekday's ride or swim from "Din vecka" with its minutes, unless the day has one. Without such a day a ride starts at 60 minutes and a swim at 2 000 m. An amount can still be left out: a day's sum then says "minst".
- Steps give the amount, so the amount can't be typed while there are steps.
- "Direkt efter ..." shows when the day holds a session of another of the three sports that has no session after it yet. It takes the place of a time of day.
- The load line says where the load comes from only when it is true: more than half of it from steps at 90 % of threshold or harder.

**A brick that is parted.** Moving either half, changing its sport or deleting the first leaves two ordinary sessions. A toast says so for ten seconds, with undo, which puts both the session and the link back. Copying a week keeps its bricks; copying one half makes an ordinary session. A dropped or skipped first half hides the link until it is planned again.

**Suggestions.** Rides and swims planned by hand are never replaced or moved by a suggested week, a block or a replan; their load is counted, and the dialog lists them. A run that follows a ride straight on is a run like the others and is replaced; the dialog says so before anything is saved, and undo puts the brick back. Bike and swim days carry load in run weeks but take no run day, and count for nothing while the sport is off.

**Matching.** A ride or swim fills a session of its own sport: the nearest day, then size, time of day and how hard it was. In a brick the run that starts within 90 minutes of the ride's end is the brick's run.

**Settings**

- A threshold is stored whole: the dialog carries the number along when only the heart rate is changed, and the test only when the day is the same.
- The dialog says which sessions a threshold is used on. The first one also covers everything before it, so "Pass före … räknas som förut" shows only when there is an older one.
- Bike and swim days are set on the sport's page and may share a day with anything. "Din vecka" and the block planner carry them through every edit.
- A day saved without minutes gets 60 (bike) or 45 (swim).
- Running's heart-rate zones can be the watch's, so the line under the table says where each column comes from.

- What lies around CSS in a set (more than the threshold zone holds) is called "Nära CSS", so "Tröskel" is only the zone.
- "Skapa block" opens on "Planera själv" when the latest block was planned by hand.

**Races**

- While the next A race is a triathlon the long run isn't offered a road race's pace ("Krydda långpasset?").
- The transitions stand on a row of their own, so the legs add up to the total.
- A triathlon is excluded from everything about running (`isRunRace` / `listRunRaces`).
- Two-part leg times are m:ss when the leg can be done that fast, else h:mm.

**Detail from the watch.** A sync fetches at most 25 details: every run first, then new rides and swims (this sync or the last 14 days), then old ones. A file that fails is tried three times. Turning a sport on writes nothing; the old rides and swims are simply wanted from then on. A triathlon recorded as one file becomes one activity per leg.

**Blocks.** A block with a goal in hours, in total or per sport, is a time block; so is one without a goal whose weeks hold rides or swims. It is shown in hours while a sport is on. "Timmar per vecka" (in "Ändra block"): an empty week gets its share of the goal, worked out when shown and never saved. Minutes the runner sets are never changed, and never change what a finished week was asked for.

## Three questions

[The test for every new feature](fartlek-roadmap.md#the-test-for-every-new-feature), against the mocks:

1. **It teaches**: time and load stand beside each other per sport, a threshold shows how it was worked out, and a brick says what it is for.
2. **Ignoring it costs nothing**: goals, steps, times of day and thresholds are optional, nothing is moved or rewritten, and a sport that is turned off keeps its sessions.
3. **It works for a runner who never touches it**: bike and swim are off until chosen, and what shows anyway asks for nothing.

For the pages that had no mock:

**The month**

1. **It teaches.** Three sports only add up in time, so the month and each week say hours done against hours planned, and under it what each sport's share is in its own unit. A run-only number (km behind) would call a good bike month a failure.
2. **Ignoring it costs nothing.** Nothing is asked for and nothing turns red: undone sessions are grey, and a month behind is one calm line, as in the run month.
3. **It works for a runner who never touches it.** A month without rides and swims keeps its km, its tiles and its calendar.

**"Fler sporter" (turn on bike and swim)**

1. *It teaches*: each sport says what it brings before it is on: its own threshold and zones, its days in the week, sessions planned as rides or swims, and that a week with more than running is shown in time.
2. *Ignoring it costs nothing*: it is one row in the menu, never a prompt. Turning on is one tap and asks for nothing; turning off is one tap and keeps sessions, threshold and days.
3. *It works for a runner who never touches it*: nothing in running changes, on or off, and the page says so.

**The swim page with a CSS**

1. *It teaches*: the two times stand beside the CSS they gave, what an hour at an easy pace comes to in load, and five zones in pace per 100 m.
2. *Ignoring it costs nothing*: without a CSS the page says that the load rests on heart rate and that leaving it so works fine. No warning, here or elsewhere.
3. *It works for a runner who never touches it*: the page exists only while swimming is on. Heart rate, days and minutes are optional.

**Own zones for bike and swim**

1. *It teaches*: the four bounds are filled in with the ones worked out from the threshold, so the runner starts from a number and sees what they change.
2. *Ignoring it costs nothing*: automatic is the default, saving unchanged numbers stays automatic, and the way back is one button that shows the numbers before they are saved.
3. *It works for a runner who never touches it*: it is behind a text button; the zones follow the threshold without it.

**A ride's page**

1. It teaches: what normalized power is, how the load came about from watts, FTP and time, how much of it feeds running fitness, and which zones the time went to.
2. Ignoring it costs nothing: missing power or FTP is one calm line (an FTP is an offer, a link), and nothing outside a target is red.
3. It works untouched: every card comes from the file alone; one without data is left out, so a trainer ride has no empty distance or speed.

**A swim's page**

1. It teaches: how much of the pool time was swimming, how even the sets were, and which of them were easy, at threshold or fast against CSS.
2. Ignoring it costs nothing: without CSS the pace is shown and not judged; drills and open water are never judged.
3. It works untouched: sets are read from the rests at the wall, so no lap press is needed. A stroke count the watch didn't take is left out, never 0.

**The list**

1. It teaches: each sport's own amount (metres and pace per 100 m, time and watts), so rides and swims can be compared with each other.
2. Ignoring it costs nothing: a file that hasn't arrived is said in muted text, without a button.
3. It works untouched: a sport that is off looks as before.

**Form per sport**

1. It teaches: how fitness is spread over the sports, and that the plan and Dagsform read running fitness, where bike and swim count 70 %.
2. Ignoring it costs nothing: no verdict and no goal, only the numbers now and since when.
3. It works untouched: worked out from the activities. Not shown to a runner.

**The bike's power curve**

1. It teaches: the best watts per duration now against ever, and what has to be ridden before critical power says anything.
2. Ignoring it costs nothing: no missing test is asked for more than once, as one muted line.
3. It works untouched: every ride with power fills it. Not shown without one.

**A block planned by hand** ("Skapa block" > "Planera själv", only with another sport on)

1. **It teaches.** The phase says what it is for, and the goal is shown as hours a week beside what the last four weeks were.
2. **Ignoring it costs nothing.** "Löpveckor", today's way, is what opens; the block moves and replaces no session, a goal is optional, and a block in the way is only pushed on after a yes. Deleting it leaves the sessions.
3. **It works without it.** The plan, the week and Home need no block; a runner without other sports never sees the choice.

**A triathlon on the race list**

1. It teaches: each leg's goal shows what it means (pace /100 m, km/h, /km) and the total is the visible sum.
2. Ignoring it costs nothing: goals and results are optional; no prediction, no warning, nothing changes the plan.
3. Without it: a runner sees today's race form; the type switch only shows with a sport on, and no running number reads a triathlon.

## Passed over

- **Load in Home's bars.** It says more about how hard a week was, but nobody plans in it.
- **Typed bike sessions** (`type: "threshold"` for a ride). Every place that reads a type as a run would have to be found and changed.
- **Replacing `isRun` with a sport.** Same reason: large, and nothing a runner notices.
- **A brick as one session with two parts.** Matching, load and results would all need a second way of working.

- **Swimrun.** A race is swim, bike and run once each, and a brick is two sessions. A swimrun recorded as one activity is loaded on heart rate as any other sport, since its distance over its time is neither sport's pace.

## Unverified

Built and tested on made-up files, never on a real one:

- Real bike and pool files from a watch: drills, rests at the wall, strokes, and what a multisport activity looks like when its legs are listed apart. If a source lists both the whole and the legs, the whole still counts as "other" load beside them.
- Whether detail for old rides and swims can be fetched again.
- Whether structured rides and swims reach the watch through intervals.icu, and in which order the two events of a brick show. Known there: a swim's rests add to its distance on some watches, and its pace can show per km.
- The shares for planned sessions, the 85 % of pool time and the swim load itself against how training feels.
