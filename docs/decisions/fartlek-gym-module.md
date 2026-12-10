---
title: Fartlek gym module: log sets in the gym, suggest sessions that suit the run week
summary: A gym logger inside Fartlek (sets with last time's weight, swap or add an exercise in one tap, offline, Bolt import), a rule-based choice of template from the run week, and since 2026-12-07 a gym tab with own routines, own exercises and statistics; why it lives in Fartlek, how it compares with the gym apps that exist, what is built and what is left
type: note
status: open
updated: 2026-12-10
---

# Fartlek gym module

Raised in a chat on 2026-11-23; **a first version was built the same day** (see "Built" below). It reopens one point of [which days gym and cross-training go on](fartlek-gym-cross-days.md), where Fartlek was not to suggest what to do in the gym; see "What changes" below. Gym as its own session type is in [gym sessions](fartlek-gym-sessions.md).

## Why

- Runners who lift 2–3 times a week want two things the gym apps do poorly: **a suggested routine** that suits running (about half muscle building, half injury prevention), and **swapping an exercise in one tap** when the machine is taken.
- **No app ties strength to the run week.** Running apps (Runna, Strava) have fixed strength sessions you can't edit; lifting apps (Hevy, Strong, Fitbod, RP) know nothing about tomorrow's threshold session. Fartlek already has the week, the key sessions and the gym days, so that is where the module earns its place.
- Don't build something worse than what exists: the logger has to feel at least as quick in the gym as an ordinary log app before the suggester is worth anything.

## Landscape (Nov 2026, from a web search; prices US App Store)

| App | Open source | What matters here |
|---|---|---|
| Bolt – Workout & Strength Log | No (iOS only, free + Pro) | Clean log with "last time" per set and Apple Health; routines and swapping are clunky; CSV export |
| Hevy | No (free up to 4 routines, Pro ~$24/yr) | Smooth log, easy swap mid-workout, no coaching |
| Strong | No (free up to 3 routines) | Clean log, no coaching |
| Fitbod | No (~$96/yr) | Generates each session from per-muscle recovery, swaps in one tap; closest to "suggest a routine" but blind to running |
| RP Hypertrophy | No (~$300/yr) | Feedback-driven volume per mesocycle; pure hypertrophy |
| MacroFactor Workouts (Jeff Nippard's technique videos) | No (~$72/yr) | Program import, programs sold separately |
| Starting Strength | No | Novice barbell program, max strength |
| Runna | No (subscription) | Strength built into the run plan, sessions can't be made or edited |
| Nordic Wellness GymCoachen | No (part of membership) | Builds a session for that gym's equipment; no periodization |
| Liftosaur | Yes | Very flexible, progression written in its own script language |
| wger | Yes (AGPL, Docker) | Free and self-hostable, clunky UI |

Most influencer apps are audience monetization on white-label platforms (Trainerize, Everfit and the like) with subscription pricing, which is why there are so many and why they look alike. The ones that add something are Fitbod (generation) and RP (feedback-driven volume).

## In Fartlek, not its own app

- The thing that makes it better than the log apps is the link to the run week. In Fartlek that is a query; as a separate app it needs an API between two apps, server-to-server sign-in and two data models kept in step.
- Gym is already a session type there: tap Monday's "Gym", start session A, and the synced Garmin `strength_training` activity matches it as today.
- Keep it in its own tables and its own folders (`shared/gym/`, `client/gym/`) so it could be moved out later if people who don't run want it.

## Flow and navigation (settled 2026-11-23)

Drawn in a private mock with six phone screens. Runna works the same way: strength sits in the plan as an ordinary session, reached from the day, with no tab of its own (and behind its subscription, 1 099 kr a year in Nov 2026).

1. **Home → the Idag card** shows today's gym session: template, number of exercises and time, the first exercises with last time's weights, and one line on *why* today suits it ("threshold Friday, long run Sunday, so heavy legs today"). Buttons: "Öppna pass" and "Annat pass".
2. **The session page** asks "start?": tabs for templates A, B and C, the exercise list with planned sets and weights, a swap button on each exercise and "Lägg till övning" (so the session can be changed before it starts, not only during it) and "Starta pass".
3. **"Annat pass"** opens a sheet: today's session, **a free gym session** (template A, B or C, or empty) for a gym day with nothing planned, and **move today's session** to another day with what it does to the key sessions. No "free run": Fartlek doesn't record runs, Garmin does.
4. **In the session**: set rows with steppers, swap per slot, rest after each set.
5. **Done**: time, sets, volume, what beat last time, the Garmin activity matched, and the next gym session with its reason.

- **No gym tab at first** (changed 2026-12-07, see "Gym tab" below). Templates and the exercise catalogue live under Plan, gym history under Activities next to the runs. A fifth tab fits on a phone and can come later if a shortcut is missed; a tab is easy to add and hard to take away.
- **No joint check-in in the first version** (dropped 2026-11-23, after first planning three buttons *Inget · Lite · Ont* where "Ont" offered C). The runner picks A, B or C on the session page; the suggestion only preselects one. The `feel` column stays so the question can come back without a migration.
- **Rest timer**: nice to have, not needed for the first version.
- **One gym session a week gets the full-body template F** (settled 2026-11-23): legs and prevention first (single leg, hinge, calves, outer hip), then a press and a row. With A and B in turns the legs would only come every other week, and they are what protects the running. Chosen when the week holds exactly one planned gym session; two or more go back to A/B.
- **Not only legs and prevention.** Upper-body work (bench press, pulls, arms) is logged in the same module through template B or a free session, so the runner needs no second log app.

## Data

Hardly any, and no model to train:
- the exercise catalogue (60–100 exercises with pattern and purpose tags) and the templates are written by hand once and ship with the app;
- the runner's own sets (exercise, kg, reps, date) are a few thousand rows a year.

"Last time", the suggested weight and "better than last time" are computed from the runner's own log. The log starts empty, which the CSV import covers. The hard part is the feel on the gym floor, not the data.

## Built (first version, 2026-11-23)

- **Catalogue and templates** in [`shared/gym.ts`](../../apps/fartlek/src/shared/gym.ts): about 60 exercises with pattern, load kind (kg, body weight, held), purpose and weight step, plus the names other apps export (Bolt) as aliases. Templates A, B and C as slots with ranked choices. Names are i18n keys `ex.<id>`; an exercise the catalogue doesn't know is stored as `x:<name>` and keeps its name.
- **Logic** in [`shared/gymplan.ts`](../../apps/fartlek/src/shared/gymplan.ts): double progression (every work set at the top of the range: one step up and back to the bottom; else repeat last time set by set; body weight +1 rep, holds +5 s), the template for the day (F when the week has one planned gym session; C only by hand; B the day before a threshold, interval, long run or race; else A and B take turns, legs first), improvements over last time, and a check of what the client sends. Warm-up, cool-down and drop sets are stored but never count as "last time", volume or progress.
- **Storage**: `gym_sessions` and `gym_sets` (migration `0022_gym`), part of "delete training data". A session is saved once per `clientId` made on the phone, so a resend is harmless. Routes in [`routes/gym.ts`](../../apps/fartlek/src/server/routes/gym.ts): `GET /gym?date=` (planned session, suggested template with its reason, last time per exercise, sessions logged that day, done/planned the last four weeks), `POST /gym/sessions`, list, one, delete, and `POST /gym/import` for a Bolt CSV (sessions already imported are skipped).
- **Pages**: `/gym` (session page, session in progress, done) and `/gym/history` (sessions, detail, Bolt import). Reached from "Öppna pass" on today's gym session in the Idag card, "Nytt pass" in the history, and a link from Activities. No tab (more ways in since 2026-12-04, below).
- **Order and search**: a handle on each row of the session page reorders the exercises (drag with touch or mouse, or arrow keys). During a session, up and down buttons next to "Byt" on each exercise card move it one place (added 2026-12-04); the open set follows its exercise. The exercise search covers both languages and export names.
- **On the gym floor**: steppers and a typed value for kg, reps and seconds, the next open set focused after each tick, a count-up rest clock since the last set, the screen kept awake (Wake Lock) where the browser allows it.
- **Offline**: the session in progress is kept in the browser's `localStorage`, not IndexedDB as first planned (one small JSON object is all it needs). A finished session that can't be sent waits in an outbox and is sent when the gym pages open or the phone comes online.
- **News and landing page**: its own "what's new" note (December 2026, not part of the November one) and a gym section with a FAQ entry on the [Fartlek landing page](fartlek-landing-page.md).
- **Demo**: gym planned on Mondays and logged A/B sessions with weights that creep up.

## Your own version of a template (settled 2026-11-24)

Asked for by the user: a swap made in one session was gone the next time, because every session started from the template's first choices.

- **The last finished session on a template is the new template.** Everything done to it sticks: swaps (before or during the session), order, exercises added, exercises removed, the number of sets. A session that is discarded doesn't count, and a free session leaves the templates alone.
- **Skipped is not removed.** An exercise with no set ticked (time ran out) stays in the template; one removed with the cross, or whose sets were all removed, is gone. So the session stores its layout (`gym_sessions.layout`, JSON: exercise, slot, sets and rep range), not only the sets logged. Sessions from before this have no layout and start from the suggestion.
- **No setup step first.** A blank routine builder is heavy before the runner has stood in the gym, and the suggested templates are the part that knows the run week. With this rule the templates become the runner's own after a few sessions anyway. Runna, for comparison, has fixed strength sessions that can't be edited.
- **On the session page:** while the runner has no version of any template, one line says the session is a suggestion and that what they finish becomes their session next time. With their own version it says "Your version from 17 Nov · Reset to the suggestion"; after a reset, "Use your version" brings it back. The reset only changes that session; finishing it makes the suggestion the new version.
- **Later, if missed:** editing the templates at rest under Plan. Routines of their own next to A/B/C/F came 2026-12-07 ("Gym tab" below).

## Warm-up and cool-down sets, and "Run again" (settled 2026-12-04)

Asked for by the user: marking sets as warm-up or cool-down, and repeating a session from the history instead of building it again.

- **Set kinds.** A set is work, warm-up or cool-down (drop sets come only from imports). Tapping a set's number cycles it 1 → U (warm-up) → N (cool-down) → 1, done sets included (a three-way switch in the open set was tried first and dropped as slower); the row then shows the kind instead of a number, and work sets are numbered among themselves, so "Förra" lines up with last time's work sets. A new weight on a warm-up set never spreads to the work sets, and "+ Set" adds a work set before any cool-down.
- **They stick.** The layout stores each exercise's warm-up and cool-down sets (kg, reps, seconds) next to the number of work sets, so your own version of a template brings them back. Work sets still get the progression; warm-ups come back as they were.
- **Run again.** A session in the history has "Kör igen": its exercises in order, its set counts and its warm-ups and cool-downs become today's plan on the session page (skipped exercises too, when it has a layout; an imported session is rebuilt from its sets). Work sets come from last time with the usual progression. It keeps the session's template, so finishing it also makes it your version of that template; a session in progress is thrown away only after asking.
- **Free sessions keep a layout now**, so a repeated free (or imported) session can be repeated again. Templates still only come from sessions on them.

## A logged session fills the plan, and is the Garmin activity of its day (settled 2026-12-04)

Asked for by the user: a session logged in Fartlek didn't count in the plan until Garmin synced, and Garmin's gym activity and the logged sets were two separate things.

- **One session, three views.** A logged session and a Garmin gym activity on the same day are the same session (several on a day pair in the order they started). Code: [`shared/gymlink.ts`](../../apps/fartlek/src/shared/gymlink.ts), used by the week summaries in `server/analysis.ts`.
- **The plan counts the logged session.** Until Garmin has it (or if it never does), the logged session stands in for the activity in week matching, with the id `gym:<session id>`, so it fills a planned gym session like a Garmin gym activity would: nearest day in the week, so Friday's session counts for Saturday's plan. A session started from a planned session fills that one first. Once Garmin syncs, its activity takes the stand-in's place and nothing counts twice.
- **Links both ways.** The plan's "Open activity" on a stand-in opens the session in the gym history. A Garmin gym activity's page shows the logged sets, and the session in the history links to the Garmin activity.
- **Load is unchanged.** Training load still comes only from Garmin (heart rate). Today's planned gym session keeps counting as planned load until Garmin syncs, since a logged session alone has no heart rate.

## Rest timer (2026-12-04)

Asked for by the user, with Bolt's rest timer as the example. Not Bolt's large panel, which covers the next exercise: a thin bar in the session's sticky header fills from the last ticked set towards a target, then turns green and counts on past it ("+0:22"), since rests in the gym often run long.

- **Target:** two minutes after a work set when the exercise's range starts under six reps, else one minute (warm-ups included). For reference, 60–90 s is the usual rest for 3×10 bench press and 2–3 min for 3×5.
- **−15 / +15** change the target, remembered per exercise on the phone. A tap on the bar skips the rest.
- **No sound and no lock-screen notification** (the user's choice). The screen is kept awake during a session, so the bar stays visible.
- Garmin can't fill in the sets: the user starts a strength activity on the watch and lets it run the whole session without logging sets, so it holds one long "set".

## Ways in (2026-12-04)

Asked for by the user: starting a session meant Activities → gym history → New session. Gym stays without a tab of its own (Fartlek is a running app and gym is one or two days a week), but it is reachable where it is needed:

- **Idag card:** when today has no gym session, the week's planned gym session not done yet shows as "Planned Monday · Start session", startable today; otherwise, for a runner with gym days or gym in the week, a small "Start a gym session" link.
- **Plan:** the dialog of a planned gym session not done has "Start session".
- **Activities:** "Start a gym session" next to the gym history link.
- **A session in progress** shows as a bar above the tab bar (bottom right on a wide screen) on every page but the session itself, with the session clock and the rest, so a look at the plan mid-session is one tap from getting back.

## Gym tab: own routines, own exercises, statistics (settled 2026-12-07)

Asked for by the user, after comparing with Fitbod, Runna and Bolt. Two mocks were drawn: gym cards at the bottom of Statistik (rutiner under Plan, history under Activities) against a tab of its own. **A tab of its own was chosen**: in Statistik the gym ends up in three places and the strength card is a thin list at the bottom, which is what made the gym feel hidden.

- **A fifth tab, Gym**, between Activities and Statistics, with three views: **Routines** (`/gym`), **History** (`/gym/history`) and **Statistics** (`/gym/stats`). The session page moved to `/gym/session` (old `/gym?date=` links land on Routines). The ways in from the Idag card, the plan and Activities stay.
- **Only for a runner who uses the gym**: gym days in Settings, a session in progress, or any logged session (asked once per app start until one is found, then remembered on the phone). A runner who never lifts keeps four tabs.
- **Routines view**: today's suggestion with its reason and "Start session" (or "Continue" for a session in progress), Fartlek's templates A/B/C/F with "your version from …", the runner's own routines, and their own exercises.
- **Own routines** (`gym_routines`): saved from the session page or the done page ("Save as routine"), or built from "New routine" (an empty session). Each has a name and a tag: legs, upper body, full body or other. **They follow the template rule**: the last finished session on a routine becomes the routine. A routine tagged legs or full body is flagged "spare the legs" the day before a key session (threshold, intervals, long run, race); the suggestion itself still picks among A/B/C/F. Deleting a routine keeps its sessions. At most 50 per runner.
- **Full body only until the week's session is done** (2026-12-10). Full body (F) is suggested for a week with one planned gym session only while no session is logged earlier that week; an extra session after it is upper body (B), since full body counts as legs. Once a session is logged today, the gym tab's top card says so ("Bra gymmat idag": name, sets and volume, a link to the session) instead of suggesting another. A Garmin gym activity with no logged session counts too (below).
- **Upper body in a race's taper** (2026-12-10). In the taper before an A race (the last 14 days, `TAPER.weeks`, race day included) and the last 7 days before a B race, the suggestion is upper body (B), "Tapering for <race>: upper body, legs saved for the race"; this wins over full body once a week and over the alternation. C races change nothing. A routine tagged legs or full body is flagged in that window too. The block and week planners still place gym sessions on the runner's gym days in taper weeks (none on race day or the day before, none in the days after the race that week); they plan "gym", not a template, so the gym tab decides what it holds. Code: `taperRace` in [`shared/gymplan.ts`](../../apps/fartlek/src/shared/gymplan.ts).
- **A Garmin gym activity with no logged session counts as done** (2026-12-10). Paired by [`shared/gymlink.ts`](../../apps/fartlek/src/shared/gymlink.ts), so a logged session and its Garmin activity count once. It counts in the week's "done" (so no second full body), in "done of planned", and, when it is the latest gym session before today, as full body for the alternation: what it trained is unknown, so assume it loaded the legs and suggest upper body next. One today shows on the top card as "Gympass från Garmin" with its length and a link to the activity; no sets, kg or statistics, since Garmin doesn't say.
- **Gaps: what the week missed, as extras** (2026-12-10). The suggestion card lists runner patterns with no work set in the rolling 7 days that the suggested session doesn't cover, most important first: calves, hip abductors, hamstrings, single-leg knee work, core, shins (upper body is not tracked). At most two, one exercise each: the one last used for the pattern, else the template's first choice, so "last time" works. "Starta med …" starts the session with them last, two work sets each, marked "Tillägg"; they are left out of the layout, so a template's or routine's own version never keeps them (fixed routines stay fixed; to keep one, add it by hand). The day before a key session and in a taper only core is offered. A Garmin-only gym session in the 7 days hides the gaps, since its content is unknown. Code: `gymGaps` in [`shared/gymplan.ts`](../../apps/fartlek/src/shared/gymplan.ts).
- **Own exercises described** (`gym_exercises`): a name typed in a session is still added at once (fast on the gym floor) and counted in kg; under "My exercises" the runner can describe it with a load (weight, body weight, held), a movement pattern and a weight step, so the suggestion, rest and statistics treat it right. History stays keyed by `x:<name>`, so a description can't rename one.
- **Statistics lead with the run week, not the kilos.** A runner cares about the race time, not the leg press. Order: sessions done of planned, per week, minutes per session; regularity per week against the plan; "Gym and the run week" (heavy legs the day before a key session, no key session the day after, share of sessions with heavy legs); then strength per exercise (best set per session, in kg, else reps or seconds; shown once done twice in the period) and volume per week. "Heavy legs" means a work set on a knee, hinge, hamstring or quad pattern that isn't a hold. Code: [`shared/gymstats.ts`](../../apps/fartlek/src/shared/gymstats.ts).
- **MCP**: a `get_gym` tool returns the statistics, recent sessions (optionally with sets), routines and own exercises ([MCP](fartlek-mcp.md)).
- **No "what's new" entry** for this (the user's choice).
- **Next: supersets** (two exercises in pairs with a shared rest). No new table: a group mark per exercise in the layout and a column on `gym_sets`; the work is on the gym floor (the next set alternates, the rest starts after the second exercise of a round).
- **Skipped: exercise instructions and videos.** Not worth it for now.

## Weight increases: no weekly cap (settled 2026-12-08)

Asked by the user: with the same lift twice a week, should the weight only go up on the week's first session, and should "10, 10, 8" wait for "10, 10, 10" before adding 2.5 kg?

- **The gate already exists.** Double progression only adds weight once every work set reaches the top of the range, so a missed rep keeps the weight.
- **No cap of one increase a week, for now.** Someone returning to lifting after a break gets strength back fast, and the gate already stops premature jumps; a weekly cap would slow progress in that phase. With two planned gym sessions the templates alternate A (legs) and B (upper body), so an upper-body lift like bench press comes once a week anyway.
- **If it comes back:** "at most one increase per exercise per calendar week" in `suggestSets`, for a runner who does the same exercise twice a week (own routine, or F twice). A fixed target per exercise (3×10 → +2.5 kg → 3×10) instead of a range was weighed and passed over.
- **Known gap:** "last time" is the latest session with the exercise whatever the template, so an exercise with different ranges in two templates (bench press 5–8 in B, 6–10 in F) swings between them.

## Left to build

- The "Annat pass" sheet on Home (free session and moving today's session); a free session is reached from the history for now.
- ~~"A lighter run week gives a lighter gym week".~~ Dropped 2026-12-01: gym is kept equally hard every session, so a lighter run week leaves the gym session as it is.
- ~~A rest timer that counts down and notifies.~~ A rest bar since 2026-12-04, without notification (above). The planner placing gym days ([gym and cross days](fartlek-gym-cross-days.md)).
- ~~Matching a logged session to its planned workout without a Garmin activity.~~ Done 2026-12-04, see below.

## The plan as first written

### 1. Logger (first, on its own)

- **Set rows** with kg × reps, pre-filled with last time's numbers for that exercise ("förra: 40 kg × 10"), and a suggested start weight: if every set hit the top of the rep range last time, +2.5 kg (dumbbells: the next step), otherwise the same.
- **Swap an exercise**: a session is made of slots (a movement pattern), each with a ranked list of alternatives. Swapping is one tap; history follows the exercise, not the slot.
- **Built for the gym floor**: big +/- steppers for kg and reps, no keyboard in the normal flow, the screen kept awake during a session (Wake Lock).
- **Offline**: gyms often have poor signal. A session in progress lives in IndexedDB and syncs when there is a connection; the server takes a whole session at once, idempotent on a client id.
- **Import a CSV export** from another log app (Bolt first) so "last time" works from day one.

### 2. Suggester (only once the logger is used for real)

Rules and data, not an adaptive model:
- **Exercise catalogue** tagged by pattern (knee-dominant single leg, hip hinge, hamstrings, calves, hip abduction, anti-rotation core, push, vertical and horizontal pull, shoulders, arms) and purpose (hypertrophy, prevention, both), with alternatives per pattern.
- **Session templates** as slots: A legs and prevention (single-leg work, hinge, knee-friendly quad work, hamstrings, calves, hip abduction, core), B upper body and core, C a short optional prevention session (slow step-downs, isometric wall sits, tibialis raises, Copenhagen plank).
- **Rules against the run week**: no heavy leg session the day before a threshold, interval or long run (B instead); a lighter run week gives a lighter gym week. Fartlek suggests and the runner decides, as everywhere else ([suggest a week](fartlek-suggest-week.md)).

## What changes in earlier decisions

- [Which days gym and cross-training go on](fartlek-gym-cross-days.md) settled that Fartlek doesn't suggest what to do in the gym. That point is reopened by this page: the gym page now suggests a template, while the planner still only places the day. The day placement and "easy running the day after gym" from that page stand and come first.

## Known limits

- A PWA can't run a rest timer while the phone is locked on iOS. Options: a web push from the server when rest is over (Fartlek already has web-push), or keeping the screen awake. Screen awake, without push, since 2026-12-04.
- No Apple Health from a PWA. Garmin covers the activity itself.

## Open questions

- **What it lacks next to Fitbod** (asked 2026-12-01, revisited 2026-12-07): strength graphs, own routines and described own exercises came with the gym tab; supersets are next; instructions and videos are skipped; sessions generated from per-muscle recovery and equipment per gym are left out, since the templates from the run week do that job better for a runner and swapping takes one tap.


- ~~When the rest timer comes: push or screen awake?~~ Screen awake, no push (2026-12-04).
- ~~Does a Garmin `strength_training` FIT file carry sets, reps and weights that could pre-fill the log?~~ Not for this runner: the watch only runs the strength activity for the whole session (2026-12-04).
- Templates in block text (like the run sessions) or only in the UI?
- ~~How much of the catalogue ships with the app versus what the runner adds.~~ The catalogue ships; the runner adds and describes their own (2026-12-07).
