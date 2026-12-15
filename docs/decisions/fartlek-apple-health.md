---
title: Fartlek Apple Health import, from Health's export
summary: Workouts from Apple Health come in through the export ZIP, read on the device; each becomes a FIT file and goes through the FIT upload; why not a server-side service, and what a Shortcuts automation would add
type: decision
status: accepted
updated: 2026-12-15
---

# Apple Health import

## Why

A runner with an Apple Watch has no Garmin account, so none of Fartlek's sources reach their runs. Apple Health has no web API: health data leaves the phone only through an app on the phone (HealthKit), a Shortcuts automation, or the export ZIP the Health app makes by hand (Health → profile → "Export All Health Data"). No server or separate service can fetch it, so the work happens on the device. An own iOS app would need a Mac, Xcode and Apple's paid developer program, and a third-party exporter app costs money for every runner, so neither was taken. The export ZIP is free, has every workout with heart rate and GPS route, and is the shape a later Shortcuts automation can reuse.

## How it works

- **Read on the device.** Settings → Connections → "Apple Hälsa" takes the export ZIP and reads it in the browser ([shared/applehealth.ts](../../apps/fartlek/src/shared/applehealth.ts)). Only the workouts are sent, with their heart rate, route and splits; the rest of the health data stays on the phone. An export can be gigabytes, so it is never uploaded whole.
- **ZIP by random access.** [shared/zipread.ts](../../apps/fartlek/src/shared/zipread.ts) reads the central directory (ZIP64 too) and inflates one entry at a time from `File.slice`. The browser's own `DecompressionStream` does the inflating; fflate is the fallback, about ten times slower (roughly 100 MB of XML a second against 10–20 on a laptop).
- **One pass over `export.xml`.** Heart-rate samples come before the workouts in the file, so they are kept in typed arrays (a few bytes each) and matched to each workout's window at the end. Other samples are skipped without being copied. A workout's distance, energy and heart rate come from its `WorkoutStatistics` (the workout's own over one `WorkoutActivity`'s), or the older `totalDistance` attributes; elevation and indoor from its metadata.
- **Routes** come from the GPX file each workout's `WorkoutRoute` names in `workout-routes/`; the distance along it is stretched to Apple's own total.
- **Laps.** Lap events win when there are two or more; otherwise the segment events (Apple's splits). Overlapping ones are dropped. Without a route, laps have no distance, so a treadmill run is one lap.
- **Through the FIT upload.** `POST /api/activities/apple` takes `{ workouts: [...] }`, at most 25 a request ([appleimport.ts](../../apps/fartlek/src/server/appleimport.ts)). Each workout is written as a FIT activity file (records by the second, laps, session, local time) and goes through `importFit`. So it is matched, kept, analysed and given weather like any uploaded file, and a run Garmin also wrote to Apple Health is recognised as the same run (same start within two minutes) and not counted twice. HealthKit types map to FIT sports so the type keys are Garmin's (`running`, `treadmill_running`, `walking`, `strength_training`…).
- **How far back** is chosen before reading: the last 3 months, the last year (default) or everything.
- Off in the demo, like every other way data comes in from outside.

Passed over: parsing on the server (the upload would be the whole export); storing Apple's samples in their own tables instead of a FIT file (everything downstream already reads FIT); wellness from the export. Apple's HRV is SDNN, not Garmin's rMSSD, so it would not mean the same in readiness; resting heart rate and sleep could come later.

## Open: a Shortcuts automation

For new workouts without a fresh export, a personal automation on the phone could post the same JSON every morning. What it needs:

- A per-user secret for the endpoint, like the calendar feed's link, since Shortcuts has no session cookie.
- A shared shortcut that finds yesterday's workouts and, for each, the heart-rate samples in its window, and posts them.

Shortcuts gives no routes and no laps, so such a run has totals and heart rate but no pace curve. Worth building once someone uses the export import and wants it to keep itself up to date.
