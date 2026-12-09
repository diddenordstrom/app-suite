---
title: Fartlek plan as a calendar subscription
summary: A secret iCalendar link per user that Apple, Google and Outlook calendars poll; planned sessions and races as all-day events; why this before Strava or Apple Health
type: decision
status: accepted
updated: 2026-12-09
---

# Fartlek plan as a calendar subscription

## Why this, and not more data sources

In December 2026 the next connection was weighed (see [fartlek-connectors](fartlek-connectors.md)):

- **Strava** brings no new runs (people who use it have a watch that already reaches Fartlek through Garmin or intervals.icu), no recovery data and no way to send workouts to the watch. It also has a paid developer tier and limits on passing data on. Not worth it.
- **Apple Health** only through a Shortcuts automation posting to Fartlek. Shortcuts gives a workout's totals but no laps or stream, so most of the analysis has nothing to work on, and Apple's HRV (SDNN) is not Garmin's (rMSSD). Only worth it if an Apple Watch runner asks; a FIT export app (HealthFit and the like) to the FIT upload or intervals.icu already works better.
- **A calendar feed** needs no outside service, is cheap to build and is used daily: the coming sessions show up next to everything else in the phone's calendar. Chosen.

Weather at the start of a run (Open-Meteo, no key) is the next candidate: it explains heavy days and could correct threshold and critical-speed readings in heat. Not built; the run's position would be used for the lookup and not stored.

## How it works

- Settings → Connections has a third group, "Planen i din kalender", with one row ([connections.tsx](../../apps/fartlek/src/client/connections.tsx) `CalendarFeedRow`). "Slå på" makes a link; the row then offers copy, an Apple Calendar link (`webcal:`), a Google Calendar link (`calendar.google.com/calendar/r?cid=`), "Ny länk" and "Stäng av".
- The feed is `GET /api/calendar/<token>/fartlek.ics`, outside sign-in: calendar apps can't log in, so the token is the key ([calendar.ts](../../apps/fartlek/src/server/calendar.ts)). 24 random bytes, looked up by SHA-256 and also kept encrypted so Settings can show the link again. A new link replaces the old one at once. Unknown tokens get 404.
- **Content.** Planned sessions (not skipped or dropped, no rest days) from 8 weeks back to a year ahead, and races. Each is an all-day event, so no time is invented. The title is type, amount and the steps' short form (`Tröskel 10 km (3×8 min tröskel)`); the description has the steps in full, the session's notes and a link to the plan. A race session on a race's day is left out, as the race has its own event. UIDs are stable per session and race, so a moved session moves in the calendar.
- **Done sessions stay, with a tick.** A past session the plan page counts as done or short gets `✓ ` in front of its title and what was run (`Gjort: 8,2 km · 45:00`) first in the description; a race with a result gets the tick and its time. Taking done sessions out was weighed and passed over: with the tick the calendar doubles as a training log, and a missed session staying unticked is information too.
- **Language** is the UI's when the link was made; a new link takes the current one. Units follow Settings.
- **Refresh** is up to the calendar: Apple about hourly, Google up to a day. The feed hints one hour (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`). The row shows when a calendar last fetched it.
- **Testing locally:** a calendar app can't subscribe to `http://localhost`; Apple Calendar answers "There was an error subscribing". Open the link in a browser to see the file, or test the subscription against the deployed HTTPS address.
- Off in the demo (Connections aren't shown there, and the API refuses).

Passed over: timed events (a session has no time of day in Fartlek); runs that match no planned session (the calendar follows the plan); a feed per block or race; pushing to Google Calendar through its API (OAuth and a Google app for something a subscription does).
