---
title: Fartlek plans around known absence: days marked in advance, converted to what each week can hold
summary: Holiday, travel and heavy work days are marked ahead as periods (no running, easy only, no long run); the engine turns the days into each week's capacity, makes a heavy week the lighter week, moves a long-run target off it, caps the week back after a long stop, and the Monday check-in leaves the days alone
type: decision
status: accepted
updated: 2026-12-04
---

# Fartlek's life calendar: absence marked in advance

The [adaptive engine](fartlek-adaptive-engine.md) said "known absence (holiday, travel) marked on weeks in advance so the plan is built around it", but nothing was built. Chosen on 2026-12-03 as one of the two things that make Fartlek a better base than a bought marathon plan: a bought plan breaks the first time the runner is away for a week. The other is [comparing scenarios](fartlek-scenarios.md), which takes absence as one of its inputs.


*2026-12-11: an away week that becomes the lighter week now also turns the rhythm's lighter week right before it into a build week (it only did the one right after), and the first week after a short break comes back to 70 %; see [real life in the matrix](fartlek-edge-life.md).*

## The model: what can be run, not why

A period is **from–to (days)** and **one kind**:

| Kind | Meaning on the days | Typical use |
|---|---|---|
| `off` — Ingen löpning | No run, gym or other sport on them. | Travel, a trip with no time |
| `easy` — Bara lugnt | Easy runs only: no long run, no quality session. Optionally at most `runs` runs a week on the period's days. | Holiday with a pair of shoes in the bag |
| `key` — Bara nyckelpass | The long run and one quality session, at least a day apart, no easy runs. | A busy week with time for two sessions |
| `nolong` — Inget långpass | Normal days, but the long run can't be on them. Quality stays. | A heavy work week, a weekend away |

A free-text **label** (semester, resa, jobb) is shown, never read by the engine: the engine needs capacity, not the reason. The reasons of the Monday check-in stay for what was not planned.

**Days, converted per week** (asked 2026-12-03: partial weeks like Thursday–Sunday are common, whole weeks only would be too coarse). Each plan week gets an `AwayWeek` from the periods that touch it ([`shared/away.ts`](../../apps/fartlek/src/shared/away.ts)):

- its run days: the normal ones minus `off` days, `easy` days held to `runs` a week, pro rata for the period's days in the week (the earliest kept);
- the long-run day: the normal one when allowed, else the nearest allowed run day in the week (later first, it is usually the weekend), else none;
- whether a quality session fits: at least two run days left that are not `easy`;
- **share**: (run days left + 1 if the long run fits) / (normal run days + 1). The long run counts double because it is about a third of the week;
- **heavy**: share under 0.8, or no long run. A five-day runner losing one easy day is not heavy (0.83); losing two days or the long run is.

## Key sessions only (added 2026-12-04)

Asked for by the user: "only key sessions, skip all zone 2 — is that even recommended?" For a week or two, yes: fitness is kept by intensity far better than by volume, so a short busy stretch is better spent on the long run and one quality session than on a little of everything. Longer, it costs: the easy volume is the aerobic base that carries a marathon and makes the long runs tolerable, and the same hard work on fewer days is where injuries come from.

- **A key-sessions week** is one with 4 or more `key` days (`AWAY.keyWeekDays`): run days are the long-run day (moved as for any absence) and one quality day as far from it as the week allows, never the day before or after it counted round the week's edge. Fewer `key` days only drop the easy runs on those days.
- **Not a lighter week** (not heavy): the work stays. The long run and the quality session are sized from the km the week would have had (`Volume.fullKm`), so the long-run ladder and the track go on; the week's km are what the two sessions come to (about `AWAY.keyShare`, 0.6, of the week). The weeks after measure from the week it would have been, and the 25 % quality cap reads that week too.
- **The road warns** (`awayKeyLong`) after more than two key-sessions weeks in a row (`AWAY.keyWarnWeeks`), or more than one in the race-specific phase (`keyWarnSpecific`); the dialog warns when a `key` period is longer than 14 days.
- Simulated (the sub-3 runner with weeks 6–7 as key sessions only): those weeks were a threshold session and a 27.5 and 30 km long run (41–42 km), the long-run ladder went on, and the road ended at 845 km with a 30 km longest run and race-day form +9.9, against 941.5 km, 32 km and +11.1 without.
- Passed over for now: **shorter runs** (a time cap per day) — maybe the better fit for a heavy work week, where the limit is time per day rather than sessions; next if asked.

## What the engine does

1. **A heavy week becomes the lighter week.** Only a build week turns: taper, race and recovery weeks keep their role. A lighter week right after a heavy week becomes a build week: the holiday is the recovery instead of costing a build week when the lighter week was due next, and never more than four build weeks follow in a row. Further back the lighter week stays, so a holiday early in a block can cost a build week. The rule only looks one week back, so it is the same in a block (by index), in the skeleton and in the marathon long-run track (by weeks to the race). A rule that moved the lighter week further was passed over: across a block border it gave five or six build weeks in a row.
2. **The week's km follow the share.** A heavy week that is the lighter week is `share` of the last week with nothing away (never more than a lighter week's share), so two weeks away in a row don't cut twice. Any other week is held to `share` of its own km. An `off` week is 0 km. The weeks after follow the engine's usual re-entry from the low weeks (fast after an empty week, by the ramp after a few low ones).
3. **A long-run target moves off a heavy week.** On the [marathon track](fartlek-marathon-long-run-plan.md) a target in a heavy week moves one week earlier, else one week later, else it is dropped and listed in the road's `trackShort` ("long run short" warning), the same path as a B race taking the weeks. The rungs before it count back past the heavy week as they do past a lighter week.
4. **A long stop caps the week back.** More than `RACE_PLAN.back.absorbDays` (7) `off` days in a row before a week cap it at `back.share` (70 %) of the anchor, as after an unplanned break, but known in advance so the skeleton shows it.
5. **Within the week** sessions go on the days left: the long run on the moved day, no long run or quality when the week has no room for them, a quality session that lands on an `easy` day swaps with an easy run on an allowed day. Gym and cross-training on `off` days are dropped.
6. **The Monday check-in** leaves sessions on `off` days out of the review, so a plan made before the trip was marked doesn't ask "Vad fick dig att missa?" about it.
7. **Taper or race week away:** the road warns (`awayTaper`). The race is never moved.

Marking a period doesn't re-plan blocks already made: their sessions stay until the block is re-planned (the UI will offer it, step 3 below). The skeleton and the next "Skapa block" read the periods at once.

## What the simulator showed

`sim/marathon-holiday.json` is the sub-3 runner of `sub3-marathon-16.json` with a week's trip without running (week 6), a two-week holiday with three easy runs a week (weeks 10–11, the start of the race-specific phase) and a weekend away (week 13). Against the same runner without absence: 659 km instead of 941.5, peak week 59 instead of 78.5 km, longest run 28.5 instead of 32 km, race-day form +6.6 instead of +11.1. The trip week became the lighter week and the week after it was back at 57 km; the holiday weeks were 21.5 km each, and the weeks after climbed by the ramp (40.5, 44.5, 57). A two-week holiday that late costs the marathon block a lot, which is exactly what [scenarios](fartlek-scenarios.md) should make visible before the runner books it.

## Build order

1. **Engine (built 2026-12-03):** `away_periods` table and `GET/POST/DELETE /api/away`, `AwayWeek` in `BlockSeed`, the skeleton and the track, the check-in filter, and `away` in the [simulator](fartlek-simulator.md)'s input (`sim/marathon-holiday.json`).
2. **Scenarios** use the same input: "what does the holiday in week 29 cost?" ([fartlek-scenarios.md](fartlek-scenarios.md)).
3. **UI:** periods in the [plan calendar](fartlek-plan-calendar.md). Built 2026-12-03: "Markera frånvaro…" in the page's and each week's ⋯ menu (from, to, kind, runs a week for `easy`, a label); away days are hatched with the period's label and kind on its first day in the row, which opens it to remove (no editing: remove and mark again); the road shows `awayTaper`. Left: a re-plan offer when a period touches a block already made.

## Open questions

- Should an `easy` period allow strides? Today it keeps them (they are part of easy runs).
- Altitude or heat on a trip: a kind of its own (easier paces), or out of scope?
