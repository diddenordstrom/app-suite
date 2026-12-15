---
title: Fartlek Apple Health import, from Health's export
summary: Workouts from Apple Health come in through the export ZIP, read on the device, and daily through a Shortcuts automation posting to a secret link; each becomes a FIT file and goes through the FIT upload; why not a server-side service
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

- **Resting heart rate and sleep** come with the export too (`POST /api/wellness/apple`): resting heart rate as the day's mean, time asleep as the night's asleep spans (core, deep, REM, unspecified; not in bed or awake) merged across sources, so the watch and another app writing the same night don't count twice, and counted for the day the span ended. They only fill in: a resting heart rate a synced source stored stays, and the rows are marked not fetched (`fetchedAt` 0) so a Garmin or intervals.icu sync still fetches those days.
- **Sleep is shown, not scored.** Apple has no sleep score, and readiness's sleep signal slides on Garmin's 0–100 score. A night with only Apple's time asleep shows it in the sleep row ("Sov 7 h 20 min…") and takes nothing off. HRV (SDNN, not Garmin's rMSSD) is not taken.

Passed over: parsing on the server (the upload would be the whole export); storing Apple's samples in their own tables instead of a FIT file (everything downstream already reads FIT); making up a sleep score from Apple's time asleep inside the readiness rules.

## A Shortcuts automation for new workouts

The export is by hand, so new workouts come through a personal automation on the phone that runs each morning and posts the last two days' workouts ([applepush.ts](../../apps/fartlek/src/server/applepush.ts)). Settings → Connections → "Apple Hälsa, varje dag" makes the link and lists the shortcut's steps.

- **A secret link is the key** (`POST /api/apple/<token>/workouts`), kept like the calendar feed's: looked up by its SHA-256, stored encrypted so Settings can show it again, a new link stops the old one. No session or origin is needed; the body is JSON, which the CSRF check lets through.
- **Plain fields, read leniently.** A shortcut builds JSON from text fields far more easily than from nested lists, so one workout comes as `start`, `end`, `type`, `duration`, `distance`, `hr` (and optionally `hr_times`). Dates in ISO 8601, RFC 2822 or the export's format, or epoch seconds (then the runner's time zone). Numbers with a decimal comma and a unit ("6,02 km", "30 min"); a bare distance under 300 is km, a bare duration is minutes unless that is longer than the workout. The type is Shortcuts' own name in Swedish or English, matched by keyword ("Utomhuslöpning" → running, "inomhus"/"löpband" → indoor). Heart rate is one value a line, spread evenly over the workout unless times come with it. `{ workouts: [...] }` in the export's shape is taken too.
- **The same import.** The fields become the export's workout shape and go through the same FIT path, so a run already there (from the export, Garmin or a file) is found and not added twice. Running every morning over two days is therefore safe.
- **The last request is kept** (body, up to 20 kB, and result) and shown in Settings, so what a phone really sends can be checked without server logs. Shortcuts' field names and formats differ between iOS versions and languages; this is how they get pinned down.
- Off in the demo.

What it can't do: Shortcuts gives no routes and no laps, so such a run has totals and heart rate but no pace curve, and its heart rate is placed evenly in time.

## The export fills in what Shortcuts sent

So a daily shortcut and an export now and then work together: the FIT files Fartlek writes say where they came from (the file id's product under the "development" manufacturer: 1 the export, 2 Shortcuts; `FIT_PRODUCT` in [fitimport.ts](../../apps/fartlek/src/server/fitimport.ts)). When the export's copy of a workout meets one that came from Shortcuts, it replaces the numbers and the detail on the same row (status `upgraded`), so notes, shoes and pain entries stay. Nothing else is overwritten: Garmin's own files, uploads and the export's earlier copies are "already there".

## Open

- **An own sleep score**, worked out the same way from any source's time asleep (and stages where there are any), so readiness doesn't depend on Garmin's score. The export keeps raw seconds asleep (`wellness.sleep_s`) for that; Garmin gives time asleep too.
