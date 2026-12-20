---
title: Fartlek's road to a race: base until 8 weeks out, then a fixed 6 + 2 template, with B and C races fitted into the rhythm
summary: An A race in the window decides the plan without asking; outside it the runner is in base, which builds volume with rotating quality (VO2 included); build is named, with the threshold ladder and VO2 every other week, and a long run that can be spiced up (progressive, fast finish or hilly); the threshold ladder climbs in base and build and is held in the specific phase; the last 8 weeks are a fixed template (6 specific, 2 taper) planned out in full, a miss is dropped by priority, never moved; blocks are only brought in phase with the race at the template's start; a B race lands on a lighter week, a C race is a key session
type: decision
status: accepted
updated: 2026-12-20
---

# Fartlek's road to a race: base until 8 weeks out, then a fixed 6 + 2 template

Settled with the user on 2026-12-20 while looking at marathon blocks, as a spec for a build session. Not built. It changes parts of [Skapa block](fartlek-skapa-block.md), the [race plan skeleton](fartlek-race-plan-skeleton.md), the [race-specific phase](fartlek-race-specific-phase.md), [race blocks](fartlek-race-blocks.md) and the far rhythm in [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md); each of those pages points here where it changed.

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

The first week back is at 70 %, already decided in [sick mode](fartlek-sick-mode.md) and not built.

### 8. In phase only from 8 weeks out

- **Before the template, ordinary blocks**, 3:1 (2:1 for a careful runner), with no regard to the race's rhythm. `farRhythm` goes.
- **The block or two before the one that starts 10 weeks out** are stretched or shortened so the lighter weeks land 7 and 3 weeks out: 2:1, 3:1 or 4:1. **Never 1:1.**
- **Careful runners never get 4:1.**
- **When several splits land in phase** (4:1 + 4:1 or 3:1 + 2:1 + 2:1), the engine takes the one with the most build weeks that the form guard allows.
- Being in phase is settled once, at the template's start, so a missed week in base costs nothing but that week.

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

## Open

- **A careful runner's alignment block:** 1:1 and 4:1 are both out, so which lengths (2:1 and 3:1?) bring them in phase.
- **Recovery after the race:** ours is 4 weeks after a marathon and 2 after a half, against 10–14 and 3–7 days in common coaching advice. Not decided.
- The half's build length (3–5 today, 4–8 in common advice).
