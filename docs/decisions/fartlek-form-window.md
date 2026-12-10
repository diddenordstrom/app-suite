---
title: Fartlek keeps form in one build window, and lighter weeks recover to its top
summary: The build band is −10 % to −30 % of fitness everywhere (charts and guards); a lighter week ends back at −10 %, made lighter than 70 % when that doesn't get there; a block that starts within 5 points of −30 % starts lighter; plus what was agreed for the long-term marathon engine and not built yet
type: decision
status: accepted
updated: 2026-12-02
---

# Fartlek keeps form in one build window, and lighter weeks recover to its top

Settled in a chat on 2026-11-30, after comparing a 16-week sub-3 marathon plan from a magazine with what the [simulator](fartlek-simulator.md) makes for a runner who meets that plan's entry level. The aim behind it: Fartlek should build fitness safely over a whole year towards a marathon, not only the last 8–16 weeks, so the engine has to keep the runner in a progressive window all the time. It sharpens [form as a share of fitness](fartlek-form-relative.md).

## The model in short

- **Fitness** (CTL) is a 42-day average of daily load, **fatigue** (ATL) a 7-day one, **form** is fitness − fatigue, shown as a share of fitness.
- Negative form means training above your average, so fitness grows; zero means it stands still; positive means it falls a little while you freshen up.
- Fitness grows by roughly a sixth of the form gap a week: about 1.5 % a week at −10 %, 3 % at −20 %, 5 % at −30 %. A build that never goes below −10 % grows only about a fifth a year.

## Decided

1. **One build window, −10 % to −30 %.** `FORM.heavy` is −30 (was −25), and `COACH.floor` is `FORM.heavy`, so the charts' band, the labels and the engine's guard are the same numbers. The Idag score's form deduction now starts at −30 %.
2. **The shape of a 3:1 block:** build weeks get deeper (about −15, −20, −25 to −30 at their deepest day), and the **lighter week ends at −10 %**, the top of the window, not at 0. The runner stays in the window the whole time.
3. **A lighter week recovers, it isn't only "30 % less".** (Changed 2026-12-10: the floor is 60 %, and a week that can't get back even there keeps its 70 %; see [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md).) `TUNE.lighter.volume` (70 % of the week before) stays the starting point. When form the day after the lighter week is still under −10 %, the week is made lighter by bisection, down to `BLOCK.recover.minShare` (40 %) of the week before, until it gets there; it is never made heavier than 70 %. Shown in the block dialog as its own line ("En lättare vecka som återhämtar …"); the week dialog's back-off line shows the share actually taken.
4. **The floor reads the start the same way as everything else.** `floorFor` judged the start as a raw share of fitness while the rest of the engine uses `formPct` (fitness under 40 counts as 40), so a runner with a fitness of 30 got a floor of about −38 % instead of −30 %. Fixed.
5. **A tired start still starts lighter.** (Changed 2026-12-10 for race plans: there only past −35 %, since their build weeks may end at −40 %; see [lighter weeks and tolerance](fartlek-lighter-weeks-and-tolerance.md).) A week or block that starts within `NEXT.startRoom` (5 points) of the floor, under −25 %, starts with a lighter week: it has no room left to build. This is the old `formHeavy` threshold, kept on purpose when the band moved to −30. A block that starts deeper than −10 % for any other reason simply has less room before the floor, so it comes out smaller.

## Why

- The two "10 % rules" are not the same thing ([engine evidence](../research/fartlek-engine-evidence.md)). Weekly volume +10 % rests on little (Buist 2008, Nielsen 2014: only > 30 % over two weeks stood out). No session more than 10 % over the longest of 30 days rests on the strongest study the engine has (Frandsen 2025) and stays. Form is a fatigue model, not an injury model: tendons and bone recover slower than the 7-day fatigue, which is why the window has a floor and the lighter week must actually bring form back.
- −10 % rather than 0 at the end of a lighter week: the runner's call. Neither number has research behind it; −10 % keeps fitness rising through the lighter week too.

## What the simulator showed

- Made the simulator self-consistent first: every simulated run now takes the time that gives it the load the planner counted on, so simulated form is planned form. The numbers barely moved, so the earlier caveat that the simulator digs deeper than plans was not a pace mismatch. The table gained an `end` column (form the day after each week).
- A runner without gym (about 50 km a week, six days, marathon in 16 weeks): the 70 % lighter weeks already end at about −2 % to +2 %, so the new rule changes nothing there.
- A runner with one gym session a week sits at the floor every build week and gains almost no fitness in 16 weeks (CTL 34 → 37). The lighter weeks there came out at about 60 % to land at −10 %. Settled under [open](#open); with gym at a fixed load in both, the same runner reaches 46 in fitness, 51 km weeks and a 24.5 km long run.

## Agreed, not built yet

From the same chat, to build next and check on the simulator. Gone through again on 2026-12-01; what was built then is marked.

- **Reference plans in `apps/fartlek/sim/`** with their key numbers (peak week, long runs of 29 km or more, km at marathon pace, quality sessions a week), so every engine change can be compared with them. The first runners are in place ([`sub3-marathon-16.json`](../../apps/fartlek/sim/sub3-marathon-16.json), [`intermediate-marathon-12.json`](../../apps/fartlek/sim/intermediate-marathon-12.json)); the plan the first stands for: about 63 → 100 km a week, seven long runs of 29–35 km, 2–3 quality sessions a week, a three-week taper. *Later (2026-12-01): more plans have to be collected first.*
- **Both 10 % rules kept apart** (built 2026-12-01): weekly growth is looser in an A marathon's build and specific weeks; the 30-day session rule stays. See [marathon weekly growth](fartlek-marathon-weekly-growth.md).
- **The long-run ladder steps 10 %** (built 2026-12-01; was 8 %, `TUNE.long.stepShare`), and the long run's share of the week is not what holds it back; grow the week instead of letting the long run take more of it. The step now meets the spike rule, so the ladder climbs as fast as the 30-day rule allows.
- **A second threshold session, just under threshold** (6 × 1 km, 5 × 2 km, 3 × 3 km), when the runner has five or more run days. Variety by rep length, not by going faster. *Confirmed 2026-12-01; built 2026-12-02 as "undertröskel" in minutes with a ladder of its own, see [second threshold session](fartlek-second-threshold.md).*
- **A floor for easy runs** (built 2026-12-01): 30 minutes at easy pace (`NEXT.easyFloorMin`; 5 km without an easy pace). A day goes when its easy runs would be under it, as long as the days left can carry the rest; so a week merges two short runs into a medium-long one instead of many 3.5 km runs. The other sessions keep the 3 km minimum (`NEXT.easyMinKm`).
- **The peak week 4–5 weeks out**, and the week 3 weeks out at about 90 % of it; the taper stays two weeks (Bosquet 2007). *Confirmed 2026-12-01; built 2026-12-10, see [peak week](fartlek-peak-week.md).*

## Passed over

- **A full recovery week to 0 % every third block.** Offered as a checkpoint; the runner chose to stay in the window.
- **VO2max and track sessions.** The runner prefers threshold work (the "Norwegian" model); the amateur version of it is more threshold sessions, not faster ones. Anything else is planned by hand in the block editor.
- **Easy runs as a share of the week.** A share shrinks as run days grow, which is what makes the 3.5 km runs; a floor in minutes doesn't.

## Open

- ~~Gym only as fatigue makes a permanent form offset.~~ Settled the same day: gym has a fixed load (30 an hour) that counts the same in fitness and fatigue, as in TrainingPeaks; see [load from other sports](fartlek-load-other-sports.md).
- Whether −10 % at the end of the lighter week should move once real blocks have run on it.
