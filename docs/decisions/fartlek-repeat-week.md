---
title: Fartlek copies last week as it was, as a build week or as a lighter one
summary: "Kopiera veckan" fills a week from the one before - rakt av, byggvecka (about +5 % on the easy and long sessions) or avlastningsvecka (about 70 %) - for running and triathlon alike; what each does, which week it starts from, and what was left out to keep it simple
type: decision
status: accepted
updated: 2026-12-23
---

# Fartlek copies last week as it was, as a build week or as a lighter one

Asked for by the user on 2026-12-23: many runners, and triathletes above all, train the same week over and over and only need to overload it a little. Copying that week and adding a bit is simpler than having the engine invent one. Mocked for a run week and an Ironman week, computer first (that is where weeks are planned; the phone is mostly for looking), and built the same day. The user's one condition: don't overcomplicate it.

It fits [triathlon](fartlek-triathlon.md) without breaking "Fartlek doesn't suggest triathlon weeks": the week is the runner's own, and nothing in it is invented. For running it stands beside [Föreslå veckan](fartlek-suggest-week.md), which is still what knows about phases and tapering.

## Decided

- **Three choices.** *Rakt av*, *Byggvecka*, *Avlastningsvecka*, each with the week's total on it. Rakt av is chosen from the start: a plan is not always what was done, and growing should be the runner's pick.
- **Build is about +5 %, per sport**, on easy and long sessions only. Hard sessions and gym stay, so amount and intensity don't rise together. 8 % was considered: three such weeks are +26 %, against +16 % at 5 %. No session grows by more than 10 % (or one step), and no run passes the 30-day cap.
- **Lighter is about 70 %**, the same as the engine's lighter week, so the word means one thing in the app. The user first said 10–20 %; after three build weeks that only goes back to where they began. Every session stays on its day: hard ones lose a rep at the same effort, the rest get shorter.
- **After a lighter week, build and lighter start from the latest build week**, not the light one, and the dialog says which. The same goes for a week with a race. Rakt av is always the week before.
- **A lighter week is known by its target's note**, which blocks already write and this does too. One the runner made lighter by hand isn't recognised.
- **Where:** a button on an empty week, else "Kopiera förra veckan hit" in the week's menu, until the week has started. The older copy (any week, several at a time, on top of what is there) stays as "Kopiera till andra veckor".
- **It replaces what is planned**, rides and swims included, and says how many sessions; undo puts back the sessions and the week's target. The week is refused if it changed after it was shown.
- **Editing is the plan's job.** The dialog shows before → after and has no steppers.

## Rules

- Amounts move in 0.5 km (0.5 mi for a runner in miles), 100 m and 5 min. The week's increase is shared out in whole steps, to the session furthest below its share.
- A session with steps changes in its easy part, so reps, strides and rests are kept. A race-phase session with fewer reps loses its place on the ladder.
- A swimrun is copied as it is in all three. Races and sessions the runner took away are never copied; skipped ones are, since the plan is what is repeated.
- A km target follows the copy when either week had one.

## Three questions

1. **It teaches.** Every session says what it was, the week says its percentage and what it is measured against, and a line says why the hard sessions stay or why the body still gets some speed.
2. **Ignoring it costs nothing.** Nothing is written until "Lägg in veckan", what it replaces is said first, and it can be undone.
3. **It works for a runner who never touches it.** It is a button on a week with nothing in it, and a row in a menu.

## Left out on purpose

- Suggesting which of the three fits (after three build weeks, a lighter one).
- Counting what was missed last week.
- Moving the increase to another sport or session before saving.
- Form at the end of the week in the dialog; the plan shows the week's word once it is in.
