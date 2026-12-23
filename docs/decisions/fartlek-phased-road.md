---
title: Fartlek's road to a race: base until 8 weeks out, then a fixed 6 + 2 template, with B and C races fitted into the rhythm
summary: An A race in the window decides the plan without asking; outside it the runner is in base, which builds volume with rotating quality (VO2 included); build is named, with the threshold ladder and VO2 every other week, and a long run that can be spiced up (progressive, fast finish or hilly); the threshold ladder climbs in base and build and is held in the specific phase; the last 8 weeks are a fixed template (6 specific, 2 taper) planned out in full, a miss is dropped by priority, never moved; blocks are only brought in phase with the race at the template's start; a B race lands on a lighter week, a C race is a key session
type: decision
status: accepted
updated: 2026-12-20
---

# Fartlek's road to a race: base until 8 weeks out, then a fixed 6 + 2 template

Settled with the user on 2026-12-20 while looking at marathon blocks, as a spec for a build session. Built the same day, step by step (the "Built" lines below say what each step did and what is still left). It changes parts of [Skapa block](fartlek-skapa-block.md), the [race plan skeleton](fartlek-race-plan-skeleton.md), the [race-specific phase](fartlek-race-specific-phase.md), [race blocks](fartlek-race-blocks.md) and the far rhythm in [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md); each of those pages points here where it changed.

## Why

- **"Vad tränar du mot?" asked something the plan already knows.** With an A race ahead, Skapa block still offered "become a better runner" (`goal=none`), which writes no race plan, so a runner could train away from their own race by one tap.
- **Being in phase was enforced months early.** `farRhythm` puts the lighter weeks in the A race's rhythm from the first block, however far away the race is. A half five months out planned in December got a 1:1 block to land in phase, and every missed week later would cost another short block. Each short block is build weeks lost.
- **Base and build are the same thing in the code.** They differ only by name; the quality is the threshold ladder (plus VO2 in a race plan's build weeks), so base has no variety and the ladder runs out on a long road.
- **A miss in the specific phase shifted the template.** "Progression follows what was done" repeated the step the next week, so the phase slid behind the calendar and landed lower.

## Decided

### 1. The race decides the plan

- An **A race inside the plan window** (marathon 40 weeks, half 20) means the plan is counted back from it. Skapa block no longer asks "Vad tränar du mot?"; it says what the block is ("Mot <loppet> · vecka 8 av 24 · Bas").
- **No A race in the window: base.**
- **A way to say no stays,** under Justera: a plain block that ignores the race, as `goal=none` does today. It is never the default.

### 2. Phases, counted back from the race

| | Marathon | Half |
|---|---|---|
| Taper | 2 weeks (taper week + race week); 3 weeks passed over for now | 2 weeks |
| Specific | 6 weeks | 6 weeks |
| Build | 6–8 weeks (as today) | as today (3–5) |
| Base | the rest | the rest |

Taper and specific together are **always 8 weeks**, the weeks the race-specific phase already covers, so the template and the skeleton agree. In today's rhythm ([peak week](fartlek-peak-week.md)) the lighter weeks fall 3, 7, 11 … weeks out and the taper is 0:2, so the 8 weeks are the end of a 3:1 block (8 weeks out build, 7 lighter), the form-peak 3:1 (6–3) and the taper (2–1); the template is planned as one piece across that block line. This closes the open item where the skeleton's specific phase (4–6) and `RACE_PHASE.weeks` (8) differed. One length for both distances was chosen because it is the simplest; the half goes from 2–4 specific weeks to 6. A plan started under 8 weeks out uses the template's last rows, as the phase does today.

### 3. Base: volume first, quality rotates

- The aim of base is **building volume**, with a few faster sessions.
- **Quality rotates** between threshold, tempo, fartlek, hill repeats and VO2max intervals instead of only the threshold ladder. VO2 comes in a smaller dose, about once a block. A runner with no A race is in base for good, so without VO2 in the rotation they would run threshold forever (today a runner outside a race plan never gets VO2).
- **Build has its own content** (the general build left as todo in [race-specific phase](fartlek-race-specific-phase.md)): the threshold ladder climbs, VO2max intervals come every other week, and the long run grows (the marathon's 40 % share and the long-run track, as today). The plan says when build starts ("Nu börjar uppbyggnaden: snabbare pass och längre långpass").
- **Spice up the long run.** The long run is easy by default. Every other build week in base and build, Idag or the plan offers to spice it up, as a choice: *Progressivt* (the last third stepping down towards marathon pace), *Snabb avslutning* (the last 2–4 km at marathon pace), *Kuperat* or *Behåll lugnt*. Each choice says in one line what it builds.
- **Hills for everyone.** "Kuperat" is always offered and hill repeats are planned for every runner: a runner without hills nearby can drive to one. Hill repeats can be swapped for fartlek or a treadmill on an incline, and the session says what the hills were for.

### 4. The threshold ladder

- **Climbs in base and build.** In base it is one of the rotating sessions, so it climbs more slowly there; in build it is the main session.
- **VO2max intervals every other week follow the build phase**, not the weeks to the race (20–9 out in [VO2 intervals](fartlek-vo2-intervals.md)), so the change of character has one boundary the plan can name.
- **Held in the specific phase:** the top rung reached, every other week, as maintenance. It never climbs there, and it is no longer removed under 60 km a week. It is third in the priority list (6), so a week that can't hold it drops it first among the key sessions.

### 5. The specific phase is a fixed template

- Every week has its sessions (`PHASE_SCHEDULE`), and **the whole phase is planned out when it starts**, both blocks, so the runner sees week 1 to 8 at once.
- **The calendar holds.** A missed session is not moved, not made up and not repeated the next week; the next week follows the template. This replaces "a missed key session means next week takes the same step again".
- **The template chooses the session; the runner's numbers size it** (blueprints scaled to the week, the long run and MP, as today). Fixed km sessions stay passed over.

### 6. What goes first when something has to go

When a week shrinks (illness, travel, fewer run days) or a session is missed, the least important goes first, never moved or stacked:

1. The long run (with its MP part)
2. The MP session
3. Threshold maintenance
4. Easy runs
5. Strides and the shakeout

The plan says why ("Långpasset går före, det är fasens viktigaste pass").

### 7. Back after a pause

The first week back is at 70 %, offered on Idag since 2026-12-23, see [sick mode](fartlek-sick-mode.md).

### 8. In phase only from 8 weeks out

- **Before the template, ordinary blocks**, 3:1 (2:1 for a careful runner), with no regard to the race's rhythm. `farRhythm` goes.
- **The block or two before the one that starts 10 weeks out** are stretched or shortened so the lighter weeks land 7 and 3 weeks out: 2:1, 3:1 or 4:1. **Never 1:1.** A plan started 8 weeks out still opens with the last two weeks of the block into the template (a build week and the lighter week 7 out); that is the template's own start, not a block that brings the runner in phase.
- **Careful runners never get 4:1.**
- **When several splits land in phase** (4:1 + 4:1 or 3:1 + 2:1 + 2:1), the engine takes the one with the most build weeks that the form guard allows.
- Being in phase is settled once, at the template's start, so a missed week in base costs nothing but that week.
- **Settled while building step 1** (2026-12-20): a careful runner gets the same template as everyone (3:1 into it and the 3:1 form peak, lighter weeks 7 and 3 weeks out) and is brought in phase with 2:1 and 3:1 blocks. "The form guard allows" 4:1 when "Skapa block" offers the runner 4:1 (`rhythmsFor`: a normal profile at a steady 40 km+). Weeks no split can use (1 or 2, or 5 without 4:1) are build weeks that build on into the block after them, never a block of their own. The 1:1 rhythm is gone from "Skapa block" and the simulator too.
- **Built (step 7, 2026-12-20):** a B race with no A plan around it gets blocks fitted to it like those before the template (`beforeTemplate`), and its race week is the last block's lighter week, with its mini-taper and no taper week before it (`raceRoles`). Inside the template a B race takes that week's session: the long run for a race of 15 km or more, else the race-pace session (`B_LONG_KM`, `shared/distribute.ts`); no threshold maintenance that week. A C race is the week's key session (`asKeySession`, `shared/blockplan.ts`): it takes the race day and the first quality session; no taper, no recovery, the roles don't move. Its recovery after a B race was already counted inside the next block (`recoveryRoles` over the block's own weeks). Fitting an A plan's base blocks around a B race is built (below).
- **Built (lighter week never above the build week, 2026-12-20):** a lighter week's target is capped at the build week before it as planned (its items, `weekKm`), and a taper week's at the lighter week before it (`weeksFor`, `shared/blockplan.ts`), so a build week that can't reach its target no longer leaves the weeks after it above it. The edge flags `lighterUp` (nine high-80 half roads) and `taperUp` (seven beginner marathon roads) are gone from the baseline; the stress test's known Norsk `profile.moreLoad` gap goes from 9 to 12 cases (each under one point of fitness).
- **Built (B race in an A plan, step 7, 2026-12-20):** a B race before the block that starts 10 weeks out cuts the weeks before the template in two (`raceChunks(…, bWips)`, `shared/blockplan.ts`): the blocks up to it are fitted like those before the template (`beforeTemplate`: 2:1, 3:1, 4:1 when offered, careful never 4:1, never 1:1), so its week is the last block's lighter week (a race week with its mini-taper), and the weeks after it are fitted again to land the lighter weeks 7 and 3 weeks out. Its recovery counts inside the next block. Skapa block (`racePlanFor` with `otherRacesOf`, `server/raceplan.ts`) and the skeleton (`projectSkeleton`) both fit it. A B race 1 or 2 weeks from the start or the B race before it (no block can end on it without 1:1) and a B race inside the last 10 weeks move nothing: its week is a race week where it falls, as before.
- **Built (why a session went, step 4, 2026-12-20):** a week that dropped a key session by the priority list says so in one plain line, never red, nothing to answer (`PlannedWeek.went`, `Went` in `shared/nextweek.ts`; `WentLine` in the block editor's week head and in Föreslå veckan's why). A race-phase week that would hold threshold maintenance but has under `NEXT.secondMinDays` run days: "Tröskelpasset går den här veckan: 3 löpdagar rymmer inte ett tredje nyckelpass. Långpasset och loppfartspasset går före, de är fasens viktigaste pass." A week away that lost its quality session, its long run or both says which and that the long run comes first ("…det är fasens/veckans viktigaste pass"). A week off with nothing planned says nothing.
- **Built (hills on a treadmill, 2026-12-20):** "Löpband i lutning" is a real choice beside "Byt till fartlek" and "Behåll tröskel", as in the mock: the same reps, focus still "hills", the session says it is run on a treadmill at a 6–8 % incline (`BASE_ROTATION.hills.incline`) and offers "Backe ute" to go back. Kept in a new `workouts.treadmill` column, so the plan and Idag say it too.
- **Built (step 6 on Idag, 2026-12-20):** Idag offers to spice the week's planned easy long run on an offer week, as mocked: "Krydda långpasset?" with the four choices as radio rows, each with its line, the run's day and km and marathon pace (`tempoPace`), "Behåll lugnt" (or the choice already saved) preselected. "Spara" writes the chosen steps and the choice to the workout (`POST /workouts/:id/spice`, `server/spice.ts`); the km stay. Not in a lighter week, the race phase, a race week, a long run with other steps or under `SPICE.fromKm`. Keeping "Behåll lugnt" writes nothing; once saved the card is not shown again for that run (in this browser).
- **Built (step 6, 2026-12-20):** every other build week in base and build (by the calendar, never in the race phase, a lighter week, a long run that already has a faster finish, or under 14 km) the long run comes with offers (`SPICE`, `spiceSteps` in `shared/nextweek.ts`): Progressivt (the last third in three steps, 30 and 15 s/km over marathon pace, then at it), Snabb avslutning (the last 2–4 km, 12 % of the run, at marathon pace), Kuperat (a hilly route, no steps) and Behåll lugnt, the default; each says what it builds in one line, and the choice is kept in `workouts.focus`. The offer is in the plan (the block editor and Föreslå veckan) and on Idag (below).
- **Built (step 5, 2026-12-20):** VO2 follows the build phase: every other week (even weeks out) from the plan's first build week (`BlockSeed.buildFrom`, marathon and half) to the race phase. A base week of Fartlek's style from 35 km rotates its main session by the calendar (`BASE_ROTATION`, `shared/nextweek.ts`): threshold, tempo, fartlek, hill repeats, VO2max, so VO2 comes about once a block; outside an A race plan the runner is in base for good. The ladder climbs only in its own weeks; the others are sized from the rung they replace, with "Behåll tröskel" to put it back. Tempo is one stretch 15 s/km over threshold pace (20–35 min); fartlek 6–10 × 2 min at threshold − 5 s with 1 min easy; hill repeats 6–10 × 1 min hard uphill (zone 4), jog down. Hill repeats offer "Byt till fartlek" and "Löpband i lutning" (below). The session's kind is saved in a new `workouts.focus` column (hills as intervals, fartlek as fartlek, tempo as threshold), so the plan can say what each builds. The block editor names the first build week ("Nu börjar uppbyggnaden"). The rotation is switched on by the app (`BlockSeed.rotate`); the engine's own tests plan the ladder alone. A week with two quality sessions rotates only its first.
- **Built (step 4, 2026-12-20):** once a race plan's first block reaches into the last 8 weeks, every block to the race is planned together (up to 12 weeks: the block into the template with its odd weeks, then the template). Each blueprint's step follows the calendar from the phase's first week (`calendarStep`, `shared/blueprints.ts`), so a missed session is dropped and never repeated. The threshold ladder is held at the top rung reached every other phase week (8, 6 and 4 weeks out) at any volume, when the run days hold a third key session (`holdMain`, `shared/distribute.ts`); it never climbs in the phase. What goes first in a shrunk week already follows the list: away weeks keep the long run, then the quality session, and drop easy runs first (`awayWeek`); threshold maintenance needs `NEXT.secondMinDays` run days, so a short week drops it before the long run and the race-pace session; strides and the shakeout come last. The line that says why a session went is built (below). A whole planned road that falls short of the race now says so even where the rough week count would have been enough (`reachOf`, `planned`). An 80 km half runner's build week 4 weeks out can't reach its target (easy runs are capped and the held 3×8 is shorter than the climbing ladder was); the lighter week before the taper that landed above it is fixed (below).
- **Built (step 2, 2026-12-20):** with an A race in its plan window, Skapa block opens on what the block is instead of "Vad tränar du mot?": the race, the week of the plan, the phase with the road as bands and why, and the block's weeks (`toward` from `GET /plan/block-suggest`, `TowardStep` in `client/suggestblock.tsx`). Justera holds "Mot <loppet>" and "Ett vanligt block utan loppet" (`goal=none`). Mocked on the canvas "Fartlek – vägen till loppet (steg 2, 5, 6)"; the built screens pass the three questions as the mocks did. A block before the template is named by its phase (Bas, Uppbyggnad).
- **Built (step 3, 2026-12-20):** `RACE_PLAN.phases` (`shared/raceplan.ts`) has specific 6 for both distances; with the 2-week taper that is the 8-week template, the same weeks as `RACE_PHASE.weeks`. Build and base as before; too few weeks shorten base, then build.
- **Built (step 1, 2026-12-20):** `farRhythm` and the 1:1 path are gone; `raceChunks` and `beforeTemplate` (`shared/blockplan.ts`) plan the template's lead block, form peak and taper the same for everyone and fit only the blocks before them. Ordinary blocks are counted from the start week, not from the race.

### 9. A B race lands on a lighter week

- The block around a B race is stretched or shortened the same way, so **the race week is the lighter week** (the "1" of 3:1). No extra taper week before it; the race week keeps its mini-taper ([race blocks](fartlek-race-blocks.md)).
- Its recovery ([post-race recovery](fartlek-post-race-recovery.md), B rows) counts inside the next block instead of being added in front of it.
- **Inside the 8-week template** the B race takes the place of that week's template session, usually the MP session or the long run, so it counts as training.

### 10. A C race is a key session

It takes the place of the week's quality session. No taper, no recovery, the blocks don't move.

## Three questions

1. **It teaches:** Skapa block says which phase and week the runner is in and why; each spiced long run and each dropped session says what it builds or why it went.
2. **Ignoring it costs nothing:** the plan follows the race without a question; "Behåll lugnt" and Justera's plain block are always there, and a missed session is dropped without red, catch-up or a shifted template.
3. **Works without input:** the race and the phase are read from what the app has; the long-run choice is an offer, never needed, and a hill session can be swapped without saying why.

## Passed over

- **A 3-week marathon taper** (books say 2–3 weeks). The taper stays 2 weeks for now; it can be tried on the simulator later ([race plan skeleton](fartlek-race-plan-skeleton.md)).
- **Asking which goal to train for when an A race is ahead.** The answer is almost always the race; the rare no goes under Justera.
- **Keeping blocks in the race's rhythm from the start** (`farRhythm`). It cost a short block up front and another after every miss.
- **The threshold ladder in the specific phase.** Six weeks give it three or four sessions, half the ladder, and the phase is for marathon pace.
- **Repeating a missed step** in the specific phase. The race date is fixed, so a template that slides lands short.
- **Merging build into base** (base, then specific, then taper). What the runner runs would barely change, since VO2 and the long-run track are already timed from the race, but the sessions would change character with nothing in the plan saying why. A named build phase teaches.
- **No VO2 in base.** A runner without an A race would never get it.
- **Offering hills only to runners whose runs are hilly** (read from elevation). Anyone can get to a hill, so it is always offered.

## Build plan

Drafted 2026-12-20 from the code at that date. One step per branch and PR, in this order; paths are relative to `apps/fartlek/src`. Every step that moves a plan runs `npm run check`, `npm run edge -w apps/fartlek` and `npm run scenarios -w apps/fartlek`, and updates `server/edge-baseline.json` and the golden net (`server/golden*`) in the same commit, saying in the PR which roads changed and why. Steps 2, 5 and 6 change screens: mock them first and answer the three questions before building ([`.claude/rules/fartlek-features.md`](../../.claude/rules/fartlek-features.md)).

1. **In phase near the race only (8).** Remove `farRhythm` (`server/routes/blockplan.ts`) and the 1:1 path beside it, so blocks before the plan keep the runner's own rhythm. Inside the plan the same holds: `raceChunks` (`shared/blockplan.ts`) counts the 3:1 peak and the 0:2 taper back from the race, then lets the block or two before the one starting 10 weeks out take 2:1, 3:1 or 4:1 (careful: never 4:1, never 1:1 for anyone), choosing the split with the most build weeks the form guard allows. Fixes the 1:1 block a half five months out got. Test: a half 21 weeks out and a marathon 20 weeks out get no 1:1 block, and a missed week in base changes no lighter week before the alignment block.
2. **Skapa block follows the A race (1).** With an A race in the plan window (`planRaceFor` / `farRaceFor`, `server/raceplan.ts`) the goal step (`be.goal.*` in `client/i18n/blockplan.ts`, `client/suggestblock.tsx`) is skipped and the suggestion says race, week and phase; the plain block (`goal=none`) moves under Justera.
3. **Phase lengths (2).** Taper and specific are 2 + 6 for both distances in `RACE_PLAN.phases` (`shared/raceplan.ts`), so the skeleton's `specific` and `RACE_PHASE.weeks` (`shared/racephase.ts`) agree; build and base as today.
4. **The specific phase as a fixed template (5, 6, 4).** Plan all 8 weeks when the phase starts. The blueprint step follows the calendar (`PHASE_SCHEDULE` row by weeks to the race, `shared/blueprints.ts`), not what was done, so a missed session is dropped and never repeated. A shrunk week (absence, pause) drops by the priority list: long run, MP session, threshold maintenance, easy runs, strides and shakeout. Threshold maintenance at the top rung every other phase week, also under 60 km (today `third` in `shared/distribute.ts` needs 60 km).
5. **Build and base get their own content (3, 4).** VO2 follows the build phase instead of `VO2.fromWip`/`toWip` (`shared/nextweek.ts`, `vo2Rung` in `shared/distribute.ts`). Base rotates threshold, tempo, fartlek, hill repeats and VO2 (about once a block), outside a race plan too; tempo and hill repeats need session shapes of their own, and hill repeats a swap to fartlek or a treadmill on an incline. The plan names the start of build.
6. **Spice the long run (3).** Every other build week in base and build an offer on Idag or in the plan: Progressivt, Snabb avslutning, Kuperat, Behåll lugnt, each with its one line.
7. **B and C races (9, 10).** A B race's block is stretched or shortened so the race week is its lighter week (`raceRoles`, `shared/blockplan.ts`), its recovery counted inside the next block; inside the template it takes that week's template session. A C race takes the week's quality session and moves nothing.

The first week back at 70 % (7) belongs to [sick mode](fartlek-sick-mode.md) and is built from there.

## Open

- **Recovery after the race:** ours is 4 weeks after a marathon and 2 after a half, against 10–14 and 3–7 days in common coaching advice. Not decided.
- The half's build length (3–5 today, 4–8 in common advice).
