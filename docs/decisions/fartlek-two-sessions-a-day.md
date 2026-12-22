---
title: Fartlek takes two sessions a day, stacked, with an optional time of day
summary: A day in the planner can hold two (or more) sessions stacked under each other; each session can say morning, lunch or afternoon, which orders the day and tells double sessions apart when runs come in; the day's km and load are summed; the engine doesn't plan them
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek takes two sessions a day

Self-coached runners do double threshold, a swim at lunch and a run in the evening, or gym and a run. The planner could already store several sessions on a date, but adding the second was hidden, nothing said which came first, and the matching guessed by size alone.

## Decided

- **Stacked rows, the planner looks as before.** A day with one session is unchanged. The second goes on its own row under the first, and every day in the week list has a quiet "+" to add one.
- **Time of day is morning, lunch or afternoon** (`Workout.slot`: `am`, `noon`, `pm`; `shared/slot.ts`), optional, never asked for. It orders the day in the plan, on Idag, in the morning push and over MCP. Sessions without one come last, in the order they were added.
- **The day is summed** when it has two sessions left to do: km, and load on wider screens. The session dialog says what else is on the day and what the session does to its load, before → after.
- **Matching uses it.** Size still decides which session a run fills. For two sessions of the same kind on one day, the start time then settles it (before 11 is morning, 11 to 14 lunch, later afternoon), as long as the sizes don't get more than 2 km worse. A manual link is never touched.
- **The morning's run doesn't close the afternoon's session.** With two of a kind planned today, the one still to do stays in today's load and forecast (`openToday`). With one of a kind, nothing changed.
- **Kept when a plan is edited**: copying, moving, "Föreslå veckan", re-planning and undo carry the time of day.

## Not done

- **The engine doesn't plan two hard sessions a day**, and never sets a time of day. Its own [doubles](fartlek-volume-doubles.md) stay a short easy run.
- **The watch and the calendar feed** don't get a time: the session is on its date as before.

## Passed over

- **Two fixed columns per day (morning and evening).** Most days hold one session, so half the page is empty, and names get cut on a phone.
- **An exact clock time, or five parts of the day.** More to fill in, for an order three choices already give.

## Three questions

[The test for every new feature](fartlek-roadmap.md#the-test-for-every-new-feature):

1. **It teaches**: the day's km and load are shown, and the dialog shows what a second session does to the day's load before it is saved.
2. **Ignoring it costs nothing**: the time of day is optional, a one-session day looks as before, and no session is moved or changed.
3. **It works for a runner who never touches it**: ordering, matching and load are as before without it.
