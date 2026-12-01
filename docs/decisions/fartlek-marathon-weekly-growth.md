---
title: Fartlek lets an A marathon's build weeks grow faster, and plans a second marathon of the season as a short road
summary: In the build and specific weeks of an A marathon's plan a week may grow 17.5 % on the growth base (at most 30 % over two weeks, inside the km ramp); base weeks, halves and blocks outside a plan keep +10 %; the 30-day session rule and the form guard stay; the skeleton keeps the careful projection; a marathon soon after another gets three recovery weeks and no base (agreed, not built)
type: decision
status: accepted
updated: 2026-12-01
---

# Faster weekly growth in a marathon plan, and the second marathon of a season

Settled in a chat on 2026-12-01, going through what [form window](fartlek-form-window.md) had agreed and not built. It loosens one of the two "10 %" rules for the marathon only.

## The two 10 % rules

- **The week rule** (`COACH.weekGrowth`, 1.1): a build week may be at most 10 % (or 2.5 km at low volume) over the growth base, the week before or the mean of the three before when that is higher.
- **The session rule** (`NEXT.spike`): no single session more than 10 % over the longest run of the last 30 days. Single sessions far over that are what the injury study links to overuse ([key sessions first](fartlek-key-sessions-first.md)).

With a lighter week every third or fourth week, +10 % on the build weeks grows too slowly for a marathon: the 16-week sub-3 reference plan goes 63 → 100 km, the engine went 52 → 69.5 km for the same runner.

## Decided

1. **In the build and specific weeks of an A marathon's plan** (from `longShareFrom`, the start of the build phase), a build week may grow **17.5 %** on the growth base (`COACH.marathonGrowth`), never more than **30 %** over the growth base a week earlier (`COACH.marathonTwoWeeks`), and inside the km ramp (`COACH.rampCap`). That cap is also the week's aim, so the block climbs every build week instead of 10 % over the whole block. Code: `marathonWeekCap` in [nextweek.ts](../../apps/fartlek/src/shared/nextweek.ts), used by `volumes()` in [blockplan.ts](../../apps/fartlek/src/shared/blockplan.ts).
2. **Base weeks, half marathons and blocks outside a race plan keep +10 %.** The runner asked for the looser rule only where a marathon needs it.
3. **The session rule, the form guard and the runner's cap for the race stay.** In practice the form guard (−30 % of fitness) is what stops the growth now: the sub-3 runner reaches 74.5 km (69.5 before), the intermediate runner stays at about 49 km because every build week already sits at the floor.
4. **The skeleton keeps the careful projection.** The whole road has no form simulation, so with the looser rule it projected 45 → 101 km for the golden marathon; the blocks, which do simulate form, stop near 75. The skeleton stays at +10 % and understates a little rather than promising weeks the blocks won't plan.
5. **A taper is a share of the peak that is planned.** Found while building: when a block's build weeks were fitted down week by week, the taper week was still a share of the unfitted peak (a 73.5 km taper after a 77 km peak). `weeksFor` now passes the fitted km on, so the weeks after them grow from and taper from what is planned.

## The second marathon of a season (agreed, not built)

A runner may run two marathons a year, say one in May and one in August, about 12–14 weeks apart. Today the second gets four recovery weeks after the first, leaving 6–8 weeks, under the plan's 12-week minimum, so it warns "too little time" and offers a slower goal. That is wrong for a runner coming off a marathon fit.

- An A marathon within about 16 weeks after another A marathon is the **second marathon of the season**: no base phase and no too-little-time warning; the road goes back to the level before the first race, then specific weeks and the two-week taper.
- Its recovery after the first marathon is **three weeks** (about 20 / 55 / 80 % of the peak) instead of four (15 / 45 / 65 / 80 %). Four weeks is not four weeks of rest (easy running is back in week two), and it stays for a marathon with nothing close after it.

## Open

- Whether 17.5 % should be a range by volume (more room at 50 km than at 90).
- The reference plans to compare with wait until more plans have been collected ([form window](fartlek-form-window.md)).
