---
title: Fartlek: a sync opens the new run when the runner pressed sync
summary: After a sync the app opens the run only when the sync button was pressed and exactly one run came in; any other sync shows a dismissable "New run" banner instead
type: decision
status: accepted
updated: 2026-12-12
---

# A sync opens the new run

Raised on 2026-12-12 as polish: after a run, pressing sync and then hunting for the run in the list felt unfinished. This is the in-app half of what [the dropped post-run push](fartlek-post-run-push.md) was meant to give: the server still never asks the source on its own, so the moment a run is seen is when the runner syncs or visits.

## Decision

- **Button pressed, exactly one new run:** the app navigates to that run.
- **Anything else:** a banner above the page ("Nytt pass: …" or "N nya pass") with Open and dismiss. This covers the automatic sync on a visit (a runner who just opened the app is never moved off the page they are on), several runs at once (nothing single to open) and a sync that brought in no run (no banner).
- Only runs that came in new count; a run that merged into a manual log or a FIT upload (see [light mode](fartlek-light-mode.md)) is an update, not "new".
- The server's sync result carries `newRuns` (id and name) for this.
- No "what's new" entry: it is polish, agreed in the chat.
