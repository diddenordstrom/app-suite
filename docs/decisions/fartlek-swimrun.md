---
title: Fartlek takes swimrun, and "Mina sporter" picks what is a choice
summary: The runner picks which sports they do and only those are choices in the plan; swimrun is a session and a race of run and swim legs, its load counted leg by leg, and a file from the watch becomes one activity with its stretches - the worked example, the rules and what no real file has proven
type: decision
status: accepted
updated: 2026-12-23
---

# Swimrun, and "Mina sporter"

Built on [triathlon](fartlek-triathlon.md) and released with it. No mocks: the views reuse triathlon's shapes.

## "Mina sporter"

The page "Fler sporter" is now "Mina sporter": running (always on), bike, swim, swimrun, triathlon.

| Choice | Gives | Needs |
|---|---|---|
| Bike | rides, FTP, a page for cycling | |
| Swim | swims, CSS, a page for swimming | |
| Swimrun | the session type and the race kind | swim |
| Triathlon | the race kind, and bricks | swim and bike |

- What isn't picked is no choice anywhere: session dialog, race form, templates, block goals, manual log.
- A choice turns on what it needs, and the row says so before the press. Turning one off also turns off what needs it, says which, and can be undone.
- Turning off removes nothing. What exists stays visible, editable and deletable.
- Nothing turns itself on. A swimrun in the history is mentioned on its row, no more.
- `settings.sports` holds the runner's choice (`SportChoice`). Code that needs a sport with its own threshold, zones and load formula asks `triSports()`, which gives bike and swim only. The server adds the needs on write and on read, so a non-empty list always holds bike or swim.

## A planned swimrun

A `cross` session with sport `swimrun`, an effort (easy, long, threshold, intervals) and optionally a `course`: parts of legs, each run or swim in metres, a part done any number of times. Typed as "5 varv: 2 km löpning + 400 m sim", or only the total run and swim. Legs can be left out altogether. Fartlek never suggests one, never replaces or moves one, and doesn't send it to the watch yet. It can be saved as a template.

A course has its own shape rather than [session steps](fartlek-session-builder.md): steps have rest only between repeats and one sport per session.

## A swimrun race

`races.kind = "swimrun"`, the course stored where a triathlon's legs are, with a result per leg when known. Goal and result for the whole. **No predicted time**, as for triathlon: the course and the water decide too much. A swimrun is no run race, so no prediction, race pace or catalogue reads it.

## Load

Each leg by its own sport's formula, then added up. Never the whole distance over the whole time.

| Leg | Counted as |
|---|---|
| Run | an ordinary run against running's threshold |
| Swim | as open water: heart rate against the swim's threshold first, else pace against CSS (cap 1.44) |
| Change over, standing still | nothing; its time is in the total |
| Legs can't be read | the whole session on heart rate, and the page says so |

Fitness takes run legs whole and swim legs at 0.7, as all swimming. A load from swim pace is marked as an estimate: pull buoy, paddles and shoes make it hard to compare with CSS. Planned: run legs at the effort's share of threshold pace, swim legs on CSS.

**Worked example** (made-up thresholds: running 240 s/km, CSS 100 s/100 m), also a test in `swimrun.test.ts`: 5 × (2 km run in 600 s + 400 m swim in 480 s).

- Run leg: 300 s/km against 240 gives IF 0.8. 600/3600 × 0.8² × 100 = 10.7 → **11**.
- Swim leg: 120 s/100 m against 100 gives IF 0.833. 480/3600 × 0.833³ × 100 = 7.7 → **8**.
- Running 55, swimming 40, load **95**. Fitness 55 + 0.7 × 40 = **83**.

## Rules

- Run legs' km count in the week's run km; the session is no run session. No bests, paces, threshold signal or predictions read it, from either kind of leg.
- The week puts the run part on the running row and the swim part on the swimming row, and counts one session.
- A swimrun is its own sport when matching: it never fills a planned swim or run. This holds whether or not swimrun is picked, so a runner with only swimming no longer sees a swimrun tick off a planned swim.
- It is a key session when long, threshold or intervals.
- With swimrun not picked, a done swimrun counts as before: other sport, on heart rate.

## From the watch

One activity with its stretches (`activities.segments`).

- A file is a swimrun when a session is marked `swim_run`, or it is at least four legs of running and open water in turns with no cycling. Three legs stay one activity per leg, and so does a triathlon.
- The stretches are the sessions when there are several, else the one session's laps. A lap or session that doesn't say running, swimming or change over, a time no session could have, or more than 500 stretches: no stretches, the heart-rate path.
- A multisport activity synced while swimrun is picked is read once; if its file is a swimrun it becomes one.
- When a source lists both the whole and its parts, the parts inside the whole's time are left out.

## Three questions

**"Mina sporter"**

1. **It teaches**: each row says what the choice brings and what it needs.
2. **Ignoring it costs nothing**: nothing turns itself on, and a runner who picks nothing sees one renamed row.
3. **It works for a runner who never touches it**: running needs no choice.

**The session and the race**

1. **It teaches**: the sums of run and swim, and the load from each, stand under the legs as they are typed.
2. **Ignoring it costs nothing**: legs, time, goal and results are all optional; nothing plans or changes a swimrun.
3. **It works without it**: it exists only for a runner who picked swimrun.

**A done swimrun's page**

1. **It teaches**: pace, heart rate and load per leg, the time spent changing over, and how the load splits.
2. **Ignoring it costs nothing**: unreadable legs are one plain sentence; nothing is red.
3. **It works untouched**: everything comes from the file.

## Not in this version

Week suggestions, predictions, sending to the watch, duathlon and aquathlon.

## Unverified

**No real swimrun file has been seen.** Every test file is made up. Assumed: that the watch writes either several sessions or one session with a lap per stretch; that each says `running`, `swimming` or `transition`; that `swim_run` marks the session; and that intervals.icu passes the same original file on. What to check on a first real one: that it arrives as one activity, that the stretches alternate as they were done, and that open-water distances are believable.

A runner who has stored bike and swim from before this change gets no triathlon choice until picking it.
