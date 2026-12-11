---
title: Fartlek's notification after a run: a few words against the plan, opening the run
summary: When a run comes in from the watch, a push says how it went against the plan ("Lugnt 8.1 km på 44:33, enligt plan") and opens the run; the server looks at the source's newest runs every 20 minutes in the day, since Fartlek otherwise syncs only on a visit
type: decision
status: accepted
updated: 2026-12-11
---

# Notification after a run

Asked for on 2026-12-11, after seeing Runna's "Keep it up! Workout completed" on the lock screen: a small, friendly push when a run is done, held against the plan, that opens the run when tapped. It is item 2 of "Next" in [onboarding](fartlek-onboarding.md), the watch half. Built on the shared [Web Push](web-push.md), next to the [morning notification](fartlek-morning-push.md).

## Decision

- **What it says**, by how the run matched the week's plan ([compliance](../../apps/fartlek/src/shared/compliance.ts)):
  - a planned session done: a title by type ("🔥 Starkt jobbat!" for threshold and intervals, "💪 Långpasset är klart!", "🏁 Grattis till loppet!", "👏 Bra pass!") and "Tröskel 10.2 km på 52:10, enligt plan.", or "3 av 3 drag i fart." for a session with steps;
  - under 90 % of the planned distance: "👍 Bra kämpat!", "Lugnt 5.1 av 8 km. Varje pass räknas.";
  - a run nothing planned took: "⚡ Bonuspass!", "6.2 km på 34:00, utöver planen.";
  - no plan that week: "👏 Bra pass!" with distance and time.
  No first name in the title: friendly without it. Tapping opens the activity. Pure parts in `shared/postrun.ts`, text in `server/postrun.ts`.
- **How the run is found.** Fartlek syncs only on a visit (and once a morning), so a run synced on a visit would come with the runner already in the app. For runners with a device subscribed and a source connected (Garmin or intervals.icu), the server asks the source for its newest runs (one request, the first page) **every 20 minutes between 05:00 and 23:00** local time. A run that started in the last 8 hours and isn't stored starts a full sync, so laps are in for the rep count, and the newest such run goes out. A run already stored (from a visit) sends nothing, and neither does an upload of an old run. A failed sync tries again at the next look.
- **On by default** for anyone who allowed notifications; a switch under Settings → Notiser turns it off, with "Skicka för senaste passet" to see what it says. Off in the demo.
- **No watch, no notification.** A runner who logs by hand is already in the app.

## Passed over

- **A notification only from syncs on a visit**: the runner would already be looking at the run.
- **Webhooks from the source**: Garmin's push needs the Connect Developer Program and intervals.icu's needs an OAuth app; with personal keys polling is the only way.
- **Strava as a source** and **easy runs only for a beginner's first weeks** (both raised in the same chat): dropped. Strava's single-athlete limit makes it a source for one runner, and easy runs only would bore a new runner; see [onboarding](fartlek-onboarding.md).

## Open

- **Load on Garmin**: about 54 requests a day per runner. Fine for friends; with a few hundred runners the same scale question as the morning notification ([roadmap](fartlek-roadmap.md)).
- **Without a watch** an evening "Sprang du i dag?" and the feel question after the run ("lätt / lagom / tungt") are still to build ([onboarding](fartlek-onboarding.md) items 1 and 2).
