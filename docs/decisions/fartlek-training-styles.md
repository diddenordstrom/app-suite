---
title: Fartlek splits the engine into a governor and training styles, and the styles are data
summary: One governor for every runner (how much the body tolerates, the injury guards, the outer fitting loop) and a training style as data (which sessions, how many, the long run's shape, phases) read by one generic distributor; Fartlek's own plan becomes the first style; styles are named on their own and only described as inspired by a coach's ideas; the refactor plan, step by step, with identical plans as the safety net
type: decision
status: accepted
updated: 2026-12-13
---

# Fartlek splits the engine into a governor and training styles, and the styles are data

Settled with the owner on 2026-12-13. The question was whether Fartlek should only track km a week and load, and let the runner pick a fixed plan (Daniels, Pfitzinger, the Norwegian method) for the sessions, the way a book plan is laid out in fixed 8, 16 or 24 weeks of shares of the runner's capacity.

## The honest answer

- **A fixed plan is less adaptive than the engine.** A book plan is a table: week 7 has its km and its sessions whatever happened in week 6. Everything Fartlek does on top of that (the [Monday check-in](fartlek-adaptive-engine.md), the pause that repeats a week, the too-hard dial, the 30-day long-run rule, the form floor) is what the runner of a book plan has to do in their head.
- **A plan would not have solved what was hard.** Flat blocks, the ramp, the bisection, the form floor and the run-day question ([block progression](fartlek-block-progression.md), [form window](fartlek-form-window.md)) all sit in the volume layer: how many km, how fast it grows, how heavy it may get. The book plans have the same problem and solve it roughly ("a share of peak mileage", and the runner speaks up). That layer stays whatever chooses the sessions.
- **But the sessions are a separate question.** Which sessions, how many, how the long run looks and which phases a block has is a philosophy. Fartlek has one hard-coded today. Making it swappable gives "train like Daniels" without a fixed plan and without losing anything adaptive.

## Decided

The engine becomes three parts:

1. **The governor**, the same for every runner and every style. It answers *how much*: each week's km and role, the long run's ceiling, a quality budget, the gates after a race, absence, re-entry. It is also the **outer loop**: it plans a week through the style, judges form and load on the sessions that came out, and shrinks the budget when the week is too hard (today's `fitWeeks`). It has the last word: whatever the style proposes is clipped to its guards.
2. **A training style**, which is **data, not code**. It answers *what*: the session menu (ladders and blueprints), how many quality sessions at which run days and volume, the long run's shape (its share of the week under the governor's ceiling, pace parts, a long-run track), the phases and their lengths, the default rhythm of lighter weeks. Fartlek's current plan becomes the first style, `fartlek`.
3. **One distributor**, a generic function that reads a style and spends a week's budget: picks the sessions, sizes them, places them on the days. Never one function per style: four engines would each need the matrix, and a style the runner makes themselves would be impossible.

Plain functions and types, as in the rest of the code, not classes.

```ts
// governor
budgetFor(seed, i, history): WeekBudget        // km, role, long-run ceiling, quality budget, gates
guard(items, budget): SuggestItem[]            // last word: clips to the guards
fitBlock(seed, style): PlannedWeek[]           // the outer loop (today's fitWeeks + weeksFor)

// style
type Style = { id, knobs, menu, quality, long, phases, rhythm }

// distributor
distribute(budget, style, progress): { items, progress }   // progress: where the runner is on each ladder
```

### The line between them

`TUNE` in [`shared/tuning.ts`](../../apps/fartlek/src/shared/tuning.ts) and the constants left out of it already draw most of the line ([block progression](fartlek-block-progression.md)): what is in `TUNE` becomes a style's knobs, what was kept out because a bad value can hurt the runner is the governor (weekly growth, the spike rule, re-entry and tolerance fade, the form bands, the long-run ceiling in km and minutes, `NEXT.qualityMax`). The threshold ladders were kept out of `TUNE` too; they move to the style, but only styles in the repo can change them until there is an editor (see the levels below). The places where both are tangled today:

- **The long run** in `weeksFor` ([`shared/blockplan.ts`](../../apps/fartlek/src/shared/blockplan.ts)) is one expression mixing the spike rule and the ceiling (governor) with the share curve, the marathon share, the peak held near the race and the long-run track (style).
- **The quality sessions** in `weeksFor`: the one-two-three session ladder logic with its run-day and share thresholds (style) next to the post-race gate and the away weeks (governor).
- **`build` / `buildRuns`** ([`shared/nextweek.ts`](../../apps/fartlek/src/shared/nextweek.ts)): placing sessions on days is the distributor's, the gap between hard days is the governor's.

### The grey zones, decided

- **Lighter weeks.** The style sets the default rhythm (Fartlek 3 : 1; a Norwegian-style plan barely periodises). The governor forces a lighter week whenever form calls for one, in any style.
  - *A style with no fixed rhythm (asked 2026-12-13).* Allowed: a style may set no lighter weeks at all and rest inside the week (easy days between controlled sessions) and when the body says so. That needs one thing the governor doesn't do yet. Today lighter weeks come only from the rhythm (week roles); when form runs too deep the governor shaves the week (`fitWeeks`), which without a rhythm gives a plateau of shaved weeks instead of a rest. So before such a style ships, the governor gets a form-triggered lighter week: when a planned week would take form under the floor, or form has stayed in the bottom of the build band for some weeks, that week becomes lighter (the lighter-week rule of the [form window](fartlek-form-window.md)) instead of being shaved, shown with its reason. Day-level rest stays with Idag's readiness, which warns and never steers ([Idag](fartlek-today.md)). The taper and post-race recovery stay the governor's, whatever the rhythm.
  - The runner's existing approach (`careful` builds 2 : 1, `normal` 3 : 1, [light mode](fartlek-light-mode.md)) becomes part of the profile. With a fixed rhythm a careful profile shortens it; with a style without one, a careful profile makes the form trigger come earlier.
  - *The trigger, decided 2026-12-13.* A plan is never made deeper than the governor's floor, so it judges the form the runner actually *ran*: two weeks in a row whose lowest day is under the floor, or last week 5 points under it (the owner's "5 % deeper"), and the Monday check-in says the runner is nearing overload and recommends a lighter week now (`overloadOf` in [`shared/weekreview.ts`](../../apps/fartlek/src/shared/weekreview.ts), `OVERLOAD`). The floor is the one the plan was made against: −30 %, a race plan's −40 %, lifted by the profile. Not when this week is already lighter (a "backoff" target or a race plan week that isn't build). A card in the check-in, not a pop-up: the [Monday check-in](fartlek-adaptive-engine.md) is a card on purpose, and it stays until decided. Accepting re-plans the rest of the block from today with a lighter first week, block length kept (outside a block, "Föreslå veckan" lighter), shown before anything is saved. Since it only suggests, it is on for every style; a style without a rhythm will also plan the lighter week itself (with that style, step 10).
- **The long run's share.** The governor sets a hard ceiling (today's 50 % at most, the km and minute ceilings, the spike rule); the style picks where under it to sit.
- **Quality.** The governor gives a quality budget in load (or minutes per intensity class), not a number of hard sessions. The style decides whether it is one hard session or three controlled ones. Each session type carries an intensity class.
- **Hard next to hard.** A governor rule, judged by intensity class, so controlled undertröskel reps are not "hard" in the sense of the rule. Today's exception (undertröskel the day before an all-easy long run, [second threshold](fartlek-second-threshold.md)) becomes that rule.
- **Taper and phases.** Length and contents are the style's; the governor keeps a floor (the taper and the race-specific phase are never shortened, as in the [race plan skeleton](fartlek-race-plan-skeleton.md)).
- **No style loosens a guard.** A style that wants a 2.5 h long run or a 24 km medium-long run gets what the governor allows. This is already the rule of the [race-specific phase](fartlek-race-specific-phase.md); it now holds for everything.

### The governor's inputs: the runner's profile

The governor has inputs too, but they describe the runner, not the training: how careful it should be. A style says *what*, the profile says *how carefully*, so a Norwegian-inspired style for an older runner with sensitive knees is the same style under a stricter governor. Added with the owner on 2026-12-13.

- **A profile only tightens.** Today's values (+10 % a week, the spike rule, the form floor) are the ceiling. "Careful" goes under them; there is no "aggressive" over them. The marathon build's +17.5 % ([marathon weekly growth](fartlek-marathon-weekly-growth.md)) stays the engine's own exception, never the runner's choice.
- **The levels, decided with the owner on 2026-12-13** (`PROFILE_TIGHTEN` in [`shared/guards.ts`](../../apps/fartlek/src/shared/guards.ts); tuning values, to be checked on real blocks):

  | | Rhythm | Weekly growth | Spike rule | Quality budget | Form floor |
  |---|---|---|---|---|---|
  | **Normal** | 3 : 1; 4 : 1 offered at a steady, high volume | +10 % | 10 % | today's | −30 % (−40 % in a race plan) |
  | **Försiktig** | 2 : 1 | +8 % | 8 % | 85 % of today's | 5 points shallower |
  | **Mycket försiktig** | 2 : 1 | +6 % | 5 % | 70 % of today's | 10 points shallower |

  The growth is tightened as a share of the margin over 1, so a marathon plan's +17.5 % becomes +14 % and +10.5 %, and the low-volume step (+2.5 km) 2 and 1.5 km. "Steady, high volume" for 4 : 1 is the last six weeks each within 10 % of their mean, and that mean at least 40 km (`STEADY_FOR_LONG_RHYTHM` in `shared/style.ts`). Not tightened yet: the long-run ceiling, rest between quality sessions and re-entry after a break, which the first sketch had.
- **The level is the runner's approach** (`Settings.approach`: `normal`, `careful`, `veryCareful`), asked in the start wizard and now also in Settings. It already set the rhythm (2 : 1 for careful); the new level gets 2 : 1 too.
- **A profile may take sessions off a style's menu**, not only scale them: with a flag for sensitive joints the governor can strike hill reps and short fast reps, and the distributor picks the nearest allowed session of the style. The style knows nothing about joints.
- **How it is set.** The runner picks a level (Normal / Försiktig / Mycket försiktig) and optional flags. Age may suggest a level but never sets one: runners of the same age differ a lot, and the evidence for exact percentages by age is thin.
- **The governor may suggest a stricter level from data**, for example pain reported again and again after long runs (the pain check-in, and the runner with pain after every other long run in the [edge matrix](fartlek-edge-life.md)). A suggestion the runner accepts, as everywhere in Fartlek; it never loosens by itself below the level the runner chose.

### What the runner can change, in levels

1. **Pick a style.** Styles ship as data in the repo.
2. **Turn its knobs**, as Runna does: quality sessions a week, how hard they are, how often the long run has pace targets, how fast volume builds (inside the governor's growth). In practice a style of one's own, starting from a shipped one. The admin tuning panel (`engine_tuning`) is the first form of this.
3. **A full editor** (own session menu, own phases): later, if ever. The data model should allow it from the start even without a UI.

Because the governor holds for every style, a strange style of one's own can give poor training (no quality at all) but cannot raise injury risk beyond what the guards allow. That is a selling point: build what you like, Fartlek keeps you from getting hurt.

### Runna for comparison

Runna's custom difficulty (seen in its app, December 2026) is one generator with knobs, not several philosophies: mileage build rate, number of hard runs (0–2 a week), hard-run difficulty (share of speed in them), long-run structure (how often it has pace targets) and long-run difficulty, with presets that are combinations of them. Fartlek's style is that plus its own session menu and phases.

## Names and other people's methods

Fartlek never offers "Daniels' plan" or "Pfitzinger's plan". A style has its own name ("Två kvalitetspass", "Norsk tröskel", "Maraton med medellångpass") and its ⓘ may say it is *inspired by* principles described by a coach, with a line that Fartlek is not affiliated with or endorsed by them.

- **Ideas are free, text and tables are not.** Training principles, intensity distributions and pace formulas from physiology are not protected by copyright; a book's text, its tables and its exact plans are. Every session, ladder and phase in a style is written for Fartlek, never copied or closely paraphrased from a book.
- **Trademarks.** Product terms a coach's business has registered (for example "VDOT") are not used. Fartlek has its own pace model (race prediction and critical speed in [`shared/racemodels.ts`](../../apps/fartlek/src/shared/racemodels.ts)) and uses its own words for paces.
- **Names.** A person's name in a style's name or in marketing could read as endorsement; a factual "inspired by" in the description is far safer. "The Norwegian method", "polarised" and "80/20" as general terms describe ideas, not products.

This is the owner's and the session's reading, not legal advice; before a paid tier, or before a person's name is used anywhere a buyer sees first, have it checked.

## Passed over

- **Fixed plans in weeks.** Less adaptive than today's engine (above), and copying a book's plan would also be the legal risk.
- **One function per style.** Four engines to test and no style of one's own.
- **Classes** for governor and style: the code is functions and data throughout.

## Refactor plan

The aim of the first steps is **no change in any plan**. The [edge matrix](fartlek-edge-matrix.md) baseline only holds flags, so a stronger net comes first.

0. **A golden net.** A test that runs the planning scenarios ([scenarios](fartlek-scenarios.md)) and a spread of edge-matrix roads (followed and planned ahead) and compares every planned item (date, type, km, steps, blueprint) to a committed snapshot, with a script to regenerate it on purpose. Every step below must leave it unchanged; a step that changes it is a bug or a decision of its own.
1. **Types.** `WeekBudget`, `Style`, `Profile`, `Progress` and `IntensityClass` in new files `shared/governor.ts` and `shared/style.ts`; no behaviour yet.
2. **The volume side out.** Move `volumes`, `tolerance`, the caps, `floorFor`, `evaluateBlock`, the recovery and away rules into `governor.ts` (moves, not rewrites); `budgetFor` returns what `weeksFor` reads from `Volume` today.
3. **The long run split.** The governor's `longMaxKm` (spike, ceilings) apart from the style's choice (ladder step, share curve, marathon share, held peak, track). The expression in `weeksFor` becomes `min(style.long(...), budget.longMaxKm)`.
4. **The quality sessions out.** The one-two-three session logic, the ladders (`NEXT.ladder`, `subLadder`, `shortLadder`), their run-day and share thresholds and the race phase's blueprints become `STYLES.fartlek` and a generic `distribute`; the ladder counters become `Progress`. `NEXT.qualityMax*` become the governor's quality budget, still in shares of the week at this step.
5. **Placement.** `buildRuns`' day placement belongs to the distributor; the gap between hard days and the long-run day rule to the governor, by intensity class.
6. **`TUNE` split.** Knobs that belong to a style move into `STYLES.fartlek.knobs`; the admin overrides apply to the active style's knobs. `TUNE_RANGE` keeps the ranges.
7. **A style per runner.** A setting (`style`, default `fartlek`) read where seeds are made; no UI yet. Still identical plans for everyone.
8. **The profile and the governor's rest.** The governor's guards read from `Profile`, with `normal` giving today's values (still identical plans); the runner's `approach` moves into it; then the careful levels, checked against the matrix with careful runners added. In the same step the form-triggered lighter week (see Lighter weeks above), first only for a block without a fixed rhythm, so Fartlek's plans stay as they are. Done before the quality budget because both rest and the profile are about how much the governor allows, and the Norwegian-inspired style needs the trigger.
9. **The quality budget in load.** Turn the shares into a budget the governor can judge for any style (load or minutes per intensity class). This is the first step allowed to change plans for a normal runner, checked against the matrix.
10. **A second style** (built 2026-12-14, see above), the Norwegian-inspired one first: it is closest to the undertröskel ladders that exist and tests at once that the governor holds three controlled sessions a week. Then the knobs in the UI, then the others.

**Built so far (2026-12-13).**
- Step 0: [`server/golden.ts`](../../apps/fartlek/src/server/golden.ts) with `golden0/1.test.ts` and `golden.scenarios.test.ts`. Four roads for every runner of the matrix (a half 12 weeks out followed and planned ahead, a marathon 20 weeks out followed and 28 planned ahead) and every planning scenario, on a fixed clock, as text in `server/golden/`. Each planned item is its weekday, its code and a hash of its steps (the simulator's new `plan` per week); the scenarios are their whole result. About 13 s. Regenerate on purpose with `npx vitest run golden -u` in `apps/fartlek`.
- Step 1: [`shared/governor.ts`](../../apps/fartlek/src/shared/governor.ts) (`IntensityClass`, `Profile` with only `normal` so far, `Guards` and `guardsFor`, `WeekBudget`) and [`shared/style.ts`](../../apps/fartlek/src/shared/style.ts) (`Style`, `STYLE_FARTLEK` read from today's constants). Nothing reads them yet; a test holds that `normal` is today's guards, that no profile loosens one, and that every style is plain data.
- Step 2: tolerance, the week caps, `volumes`, `evaluateBlock`, `floorFor` and post-race recovery moved as they were from `blockplan.ts` to `governor.ts`, re-exported from `blockplan.ts` so no caller changed. Golden net unchanged. `fitWeeks` stays in `blockplan.ts` for now: it is the outer loop, but it calls `weeksFor`, which step 4 splits first.
- Step 3: the long run in `weeksFor` is now three calls. The style's choice, `styleLong` in [`shared/distribute.ts`](../../apps/fartlek/src/shared/distribute.ts) (the ladder, the share curve, the marathon share and the long-run track, a half's cap and the peak held near the race), returns a base, the share of the week it asks for and its own limits. A recovery week's long run comes from the governor (`recoveryLongKm`). The governor's last word is `guardLongKm` (the share of the week by run days, at most `LONG_DAY_SHARE.key` whatever the style asks, and no long run on a week away without its day). The spike rule and the ceilings that `longRun` applies come from [`shared/guards.ts`](../../apps/fartlek/src/shared/guards.ts), a module of its own because `nextweek.ts` can't import the governor: `raceplan.ts` reads `NEXT` while it loads, and the cycle would find it undefined.
- Step 4: the quality sessions come from `qualityWeek` in `distribute.ts`, which reads the style: its session types (ladder, intensity class, `weight` in the quality budget) and its steps (from how many run days, in which order the ladders climb and step down, and the rung the last ladder resumes from). `fitStep` is the one generic fit, replacing `twoQuality` and `threeQuality`. `Progress` holds the ladder counters and the blueprint steps that were loose variables in `weeksFor`. The governor's gate after a race comes in as `QualityGate`. Still Fartlek's own code inside it: the race phase's blueprints, the race week's sharpener (`RACE_SHARPEN`) and `withinQuality` for the one-session week. A made-up style in `style.test.ts` shows the distributor planning sessions and ladders it has never seen. The UI helpers (`secondFromKm`, `thirdFromKm`, Utveckling's quality card) still read `NEXT`; they move with step 7.
- Step 5: `build` (a week's sessions on its days) moved from `nextweek.ts` to `distribute.ts`. The spacing between key sessions is the governor's rule in `guards.ts`: `intensityOf` reads a session's intensity class from its type and steps, `isKeySession` says which sessions may not be on days next to each other, and `mayPrecedeLong` holds the one exception (a controlled session the day before an all-easy long run, from `NEXT_TO_LONG_FROM` quality sessions). The placement in `build` and the week's check in `evaluate` both ask it, where each had its own copy of the rule before. A race-phase session at marathon pace counts as hard, as it did. The day after gym stays the distributor's soft preference.
- Step 6: a style's knobs are the base the runner's tuning overrides are merged on (`resolveTuning` and `withTuning` take a `base`, Fartlek's `TUNE` by default). `TUNE` is Fartlek's knobs: every value in it is the style's, and the guards stayed outside it.
- Step 7: each runner has a style, `Settings.style` (column `user_settings.style`, migration 0048, default `fartlek`; an unknown id reads as Fartlek's). `repo.tuned`, where plans are made, puts it in force with `withStyle` and its knobs under the runner's overrides; the distributor reads `activeStyle()`. No UI yet: the settings page sends the value back as it got it. A block edited live in the browser still evaluates with Fartlek's defaults, as it already did for the admin's tuning.
- 4:1 (2026-12-13, asked by the owner): Fartlek's style offers the rhythms 1:1, 2:1, 3:1 and 4:1 for a block of one's own in "Skapa block" (`Style.rhythm.options`, read by the dialog). A 4:1 block is five weeks, four build and the last lighter, which the engine already planned (`lighterLast` in a block of three or more weeks; `BLOCK.maxEditWeeks` is 6, so a tired start's extra week still fits). Tried on steady runners of 25, 40 and 60 km before it was offered: the ramp spreads the same climb (`TUNE.ramp`, ×1.0 to ×1.1) over four build weeks, so each step is smaller and form goes a few points deeper than in 3:1 before the lighter week brings it back (40 km: −13 % in the fourth week against −11 % in the third of 3:1), all inside the governor's guards. Race plans keep 2:1 or 3:1 from the runner's approach: 4:1 there would also move the race plan's lighter weeks (`raceChunks`, `lighterWip`, `farRhythm`), which count in fours today.
- Step 8 (2026-12-13): the profile in `guards.ts` (`PROFILE_LEVELS`, `PROFILE_TIGHTEN`, `guardsFor`, and `activeGuards` / `withProfile` like `tune()` for a style's knobs), read by the engine for weekly growth (`weekCap`, `marathonWeekCap`), the spike rule (`longLimits`, `spikeMax`), the quality budget (`qualityCapKm`) and the form floor (`floorFor`, `evaluate`); `repo.tuned` puts the runner's profile in force. Normal gives today's values exactly (golden net unchanged). "Skapa block" offers 4:1 only to a normal profile at a steady, high volume (`rhythmsFor`, the route's `rhythms`). The overload card is on Home's check-in. Two careful runners joined the edge matrix and the golden net (`careful-40`, `verycareful-40`: the steady 40 km runner, careful and very careful); their flags went into the baseline, nothing else changed. What they show: the very careful runner's marathon plans peak lower with shorter long runs (16 weeks: 57.5 km and 20 km against 61 and 27.5 for normal), and some roads now fall short of the marathon and don't say so (`reachSilent`). And, from before this step: in short race plans the 2 : 1 rhythm alone peaks *higher* than 3 : 1 (half 8 weeks out: 48.5 km against 46), see Open.
- Step 9 (2026-12-13): the quality budget is the governor's and is judged in load. A session's reps count as threshold-equivalent km (`loadKm` in `guards.ts`): their minutes at threshold pace times `LOAD_WEIGHT` by intensity class, which is the load (rTSS) of a minute, the intensity factor squared (hard 1, controlled 0.96² ≈ 0.92; before, undertröskel counted as its km at its own pace, 0.96). The share of the week is set by the classes, not by the style's count (`qualityShareFor`): the first session 15 %, each further controlled one a step up (20 %, 25 %), a further hard one nothing. Fartlek's own mixes get the same shares as before, a Norwegian-style week of three controlled sessions gets 25 %, two hard sessions share 15 %. The style's sessions lost their `weight`: how much a session tires is the governor's call. The week's check (`evaluate`, the quality flag) judges the same load. The first step that changed plans for a normal runner, and only a little: undertröskel is 4 % cheaper, so two sessions fit from 55 km a week instead of 56 at 4:45/km, three from 75 instead of 77, and in the golden net only the 60 km runner and three scenarios changed, each by the threshold session climbing a rung a week earlier (3 × 8 → 3 × 10); no road of the edge matrix got a new flag.

## Step 10: Norsk tröskel (2026-12-14)

The second style, `STYLE_NORSK` in [`shared/style.ts`](../../apps/fartlek/src/shared/style.ts), chosen in Settings → Träningsstil. Named on its own and described as inspired by the Norwegian amateur model as publicly described, with a line that it is not affiliated with or endorsed by anyone.

| | Fartlek | Norsk tröskel |
|---|---|---|
| Quality | threshold first (hard), undertröskel from 5 run days, short undertröskel from 6 | only controlled sessions just under threshold: long reps, from 4 run days short reps, from 5 medium reps |
| Ladders | 3 × 8 → 4 × 10 at threshold | long 4 × 6 → 5 × 10, short 8 × 3 → 10 × 4, medium 4 × 5 → 3 × 12, all undertröskel |
| Lighter week | every fourth (3 : 1), 2 : 1 careful, 4 : 1 at a steady volume | by form: after two build weeks ending near the floor, or one under it, and after five build weeks at the latest (two for a careful runner) |
| Lighter week's session | 3 × 6 at threshold | 6 × 3 undertröskel |
| Long run | a faster finish now and then | all easy |
| Under 20 km | fartlek | fartlek |

The governor is the same: growth, spike rule, quality budget (three controlled sessions get 25 % of the week, by load), spacing, floor, profile.

What it took in the engine, all generic: quality sessions are routed by intensity class (`routed` in `distribute.ts`: hard ones become threshold sessions, controlled ones undertröskel, a third and more in `Shape.extra`), a controlled main session is fitted to the budget like the steps are, the lighter session has a class of its own (`lighterIntensity`), and a style with `rhythm.buildWeeks` 0 rests by form (`restByForm` and `FORM_REST` in `blockplan.ts`: the block is planned with build weeks only, then the week after the first sign is made lighter and the block planned again). "Skapa block" offers that rhythm as "Efter form", a block of four weeks.

**The first rungs fit the governor's floor.** The first ladders started at 5 × 6, 10 × 3 and 5 × 5 minutes. The governor always allows a first rung of 3 × 8 at threshold (24 minutes of threshold load) whatever the week's budget; 5 × 6 undertröskel is 28 minutes of threshold load, so every small week was over the budget (about 3 000 weeks in 3 000 stress-test blocks). The style was lowered (4 × 6, 8 × 3, 4 × 5, about 22 minutes), not the governor: in load the floor is the same for every style, and the ladders climb as the volume lets them. With the lower start the Norwegian roads in the edge matrix progress better than Fartlek's on the same runner: the 60 km runner's half-marathon roads lost every `flat` flag that the same runner has on Fartlek.

Two runners joined the edge matrix and the golden net (`norsk-40`, `norsk-60`: the steady 40 and 60 km runners on Norsk tröskel), and the stress test runs 500 blocks on each style. Fartlek's own plans are unchanged (golden net).

**Not yet:** race plans keep their fixed rhythm (3 : 1 counted back from the race) and Fartlek's race-specific blueprints, so a Norwegian runner's road to an A race still has marathon-pace sessions in its last eight weeks; Utveckling's quality card (`secondFromKm`, `thirdFromKm`) reads Fartlek's ladders; and a stricter profile on Norsk now and then carries a little more load over a block, because it rests earlier and builds again from there (the stress test's `profile.moreLoad`).

## Fartlek under 20 km a week (2026-12-13)

The owner: no threshold session in a week under 20 km, and in its place the session the app is named after. Decided:

- **A new session type, `fartlek`**: a run at any pace the runner likes, speeding up and easing off along the way. In `WORKOUT_TYPES` and `RUN_WORKOUT_TYPES`, so it can be planned by hand ("planera egna pass", with a line on what it is), copied, saved from a suggestion, shown with its own icon and in the calendar feed and the morning push. It has no steps, so it isn't sent to the watch as a structured workout.
- **Its load is a tempo run's** (the owner: tempo is what most people run when they head out at random): the whole session at 0.88 of threshold (`PLAN_IF.fartlek`), against 0.72 for an easy run and 0.9 for a whole threshold session with its warm-up.
- **The governor's rule**: no quality session in a build or lighter week under 20 km (`QUALITY_FROM_KM` in `guards.ts`); the ladders don't move in such a week. Taper, race and recovery weeks are small by design and keep their own sessions.
- **The style's answer**: `Style.quality.small`, Fartlek's is `"fartlek"`. The fartlek takes the quality session's day (furthest from the long run) and its size: the room beside the long run shared over the runs, or what the easy runs (each shorter than the long run) can't carry, at most 45 minutes at easy pace (`FARTLEK` in `distribute.ts`). Without it, a small lighter week couldn't hold its km.
- **Long runs in small weeks**: a lighter, taper or race week under 30 km now also holds its long run to half the week at most, and a small week's cap is rounded down.

This replaces part of the [onboarding](fartlek-onboarding.md) decision of 2026-12-11 that kept the threshold session in a beginner's first block: a beginner now gets a fartlek until the weeks reach 20 km, which still gives them something other than easy running. What it did: the beginners', the novice's and the comeback runner's plans changed in their weeks under 20 km (golden net regenerated); weeks over their target fell from 236 to 116 in 3 000 blocks, since a fartlek has no warm-up and cool-down to add. The edge matrix lost 10 flags and gained 6, all on the two beginners and on purpose: the never-run beginner's 16-week half and marathon now peak a little lower and say they fall short (`longLow`, `peakLow`), and the 10 km beginner's 12- and 16-week marathons got `taperUp` and `peakHigh` while losing `longLow` and `taperUp` on its longer roads.

## Stress test (2026-12-13)

Asked by the owner after step 9. Three parts:

- **A differential test of the refactor.** 3 000 made-up runners (random history: steady, erratic, a spike, a break, rising; 1–7 run days; paces or none; ladders; blocks of 1–6 weeks; a lighter first week or not), each block planned by the engine before the refactor and after step 8, with a normal profile: **all 3 000 plans identical**. Step 9 changed 145 of them (5 %), every one by more quality work fitting (58 got a second or third session a little earlier), no week's km changed but two.
- **A fuzz test of the governor's rules**, [`shared/stress.ts`](../../apps/fartlek/src/shared/stress.ts): the same kind of runners with a random profile, every rule checked on every week (well-formed sessions, one run a day, the week's target and cap, the spike rule and the long-run ceiling, hard next to hard, the quality budget, a lighter week lighter, the form floor, a plan the same twice, and a stricter profile never planning more load or a longer long run). 20 000 blocks in about a minute, none crashed. `stress.test.ts` runs 500 in `npm run check` as a ratchet on the known gaps; `npx tsx src/shared/stress.ts 20000` searches further.
- **The overload warning against the edge matrix**: whether a runner who follows the plan to the letter is ever warned.

What it found, and what came of it:

1. **Fixed: three quality sessions on three days in a row.** With the long run on the week's first day (a Monday long run), the placement only widened the smallest gap, which can't be more than one day around the week, and on the tie took the earliest days: Tue, Wed and Thu right after the long run. It now counts the hard days next to each other and takes as few as the days allow, and the day before the long run is found around the week. Before the refactor too.
2. **Fixed: two or three sessions on run days that can't keep them apart** (five days in a row, the long run in the middle). The governor's `canSpace` in `guards.ts` now lets a step of several sessions through only when the days space it (one controlled session may still be the day before an all-easy long run); else the week keeps fewer. Days next to each other fell from 769 weeks to 184 in 3 000 blocks, all of them 3-day runners whose days leave no gap even for one session. Neither fix changed a road of the golden net or a flag of the edge matrix.
3. **Fixed: the overload warning read the wrong day.** It judged each week's lowest day, but the floor is set on the form at a week's end, and plans dip deeper mid-week by design. It now reads the end of each week.
4. **Fixed: blocks that dug deeper block by block.** The weekends runner (away Friday–Sunday every fourth week) ended race-plan build weeks at −41 to −46 % against a floor of −40 %, and the Monday check-in would have warned it while it followed the plan. The cause was the form floor's slack for a tired start (`BLOCK.fit.slack`): a block that started with a rest week (the away week takes the lighter week's place) was still given 5 points under where it started, so each block, starting where the last ended, could go 5 points deeper. A block whose first week rests now gets the plain floor (`floorFor`). Its weeks now end at −40 % at the deepest; 14 `deep` flags left the edge matrix's baseline.
5. **Fixed: quality sized from km the run days can't hold.** The ladder sessions are now sized from what the run days hold when that is under 85 % of the week's km (`HOLD_SHORT` in `blockplan.ts`, measured by planning the week without its quality sessions); a key-sessions week away and the race phase's blueprints keep the week's own size. Weeks over the quality budget fell from 1 570 to about 515 of 3 000 blocks; the rest are weeks the days hold 85–100 % of.
6. **Fixed: long runs bigger than a small build week.** Under 30 km a build week's long run had no share at all; the governor's share now rises in a straight line from the run days' share at 30 km to half the week at 15 km (`LONG_DAY_SHARE.small`, half because the edge matrix calls a long run over half a week of 15 km or more odd). Lighter, taper and race weeks keep their own shares. And a small week's quality session gets the room the week leaves beside the long run, its warm-up and cool-down shortened first (`Shape.qualityMaxKm`). Weeks over their target fell from 341 to 236, nearly all under 15 km where a long run and a threshold session alone pass it.

   Together these changed beginners' and low-volume runners' plans a little (a threshold session a rung lower in a week the days can't fill, a long run half a km shorter), the weekends runner's race plans (form held at −40 %, peaks a km or two lower), one scenario (3 × 8 in a 49 km week whose four days hold 42) and no one at 40 km or more on four days or more. The edge matrix lost 18 flags (`deep` 14, `raceForm` 2, `longShare` 2) and gained none.
7. **Fixed with the owner's model (2026-12-13): three run days in a row.** The last hard days next to each other were all three run days in a row with the long run in the middle, where the threshold session went the day before the long run. The owner: never strike the threshold session for it (many run double threshold days), and make the run after a threshold session an active recovery ("7 km zone 2, 9 km threshold, 4 km zone 2"). Now, in `guards.ts`: when the run days leave no room beside the long run (`roomBesideLong`), a quality session goes the day *after* an all-easy long run (`mayFollowLong`, the governor's second exception, which the week's check reads too), and that long run gets no faster finish. On three run days or fewer, an easy run between a quality session and a key session the next day is an active recovery run (`RECOVERY_RUN`: at most 30 minutes at easy pace, marked `recovery` on the item, no strides; its other km go to the week's other easy runs). Days next to each other fell to none in 3 000 blocks; no road of the golden net or flag of the edge matrix changed. The recovery mark is not stored on a saved session yet, so the plan shows it as a short easy run.
8. **Open, small: a stricter profile is not always strictly less.** In 2–3 blocks of 3 000 a very careful plan carries a little more load than a careful one, or a long run 1 km longer.

Each step: golden net unchanged (until the careful levels in 8), edge baseline unchanged, `npm run check`.

## Open

- Whether the post-race and away rules are all governor, or whether a style may ask for its own return (sharpening before a B race is style today).
- Which knobs to show in the UI first, and whether they are per style or shared.
- Whether a style picks its own pace model, or every style uses Fartlek's.
- The profile levels' values, and which sessions the sensitive-joints flag strikes.
- The form trigger for a lighter week in a style without a rhythm: how deep, for how many weeks, and how it is shown.
- Why a 2 : 1 race plan peaks higher than a 3 : 1 one in short plans (it did before the profile too), and whether a careful profile should cap the peak at normal's.
- Whether the careful levels should also slow re-entry after a break, lower the long-run ceiling and space quality sessions 72 h, as first sketched.
- The careful runners' marathon roads that fall short without saying so (`reachSilent`): the reach warning should speak for them.
- From the stress test: small weeks whose key sessions alone pass the target (fewer since the fartlek), and a stricter profile that now and then plans a little more load.
- Whether an active recovery run should be shown and stored as one (a mark on the session), and whether more than three run days should get them too.
- Norsk tröskel in race plans: a rhythm by form counted back from the race, and race-specific sessions of its own.
- How a change of style in the middle of a block is handled: the rest of the block re-planned through the [one entry](fartlek-adaptive-engine.md), shown as a diff.
