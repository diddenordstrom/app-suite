# Planning a Fartlek feature

Applies whenever a new Fartlek page, feature or flow is planned, mocked (design canvases included), built or reviewed. Every feature must pass the three questions in [the roadmap](../../docs/decisions/fartlek-roadmap.md#the-test-for-every-new-feature):

1. **It teaches, it doesn't just decide.** The runner knows more afterwards: why, and the number behind it.
2. **Ignoring it costs nothing.** No red, nothing that breaks, no nagging; a way to say no ("Behåll som det är", "Det är inget") is always there.
3. **The app works as well for a runner who never touches it.** Extra input sharpens suggestions; it is never required.

## In a mocking session

- **Before the first mock**, answer the three questions in one line each, in the chat and as a sticky note beside the mocks on the canvas. If one fails, change the idea before drawing it.
- **On every screen**, show what the runner learns (the reason or the number), the way to say no, and that nothing is required.
- **Before building**, go through the questions again against the finished mocks and say in the chat which ones the mocks pass and which they don't.
- **After building**, check against the questions again before shipping, ideally with a UX review of the built screens.

## What fails question 2

Anything that changes or replaces sessions the runner already has (in this week or later weeks) fails unless it shows before → after first and can be undone. A per-session keep toggle that copied sessions over later weeks was built and removed for this reason (see [the block planner](../../docs/decisions/fartlek-block-planner.md)).

## Write it down

The decision page for the feature gets a short "Three questions" section with the answers, so a later session can see how it passed.
