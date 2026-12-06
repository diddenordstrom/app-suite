---
title: Fartlek connections, FIT upload and data sources beyond Garmin
summary: Settings has one Connections section for Garmin, FIT upload and intervals.icu; how an uploaded FIT file becomes an activity and merges with Garmin's copy; what comes next (intervals.icu as a source, Strava, Apple Health)
type: decision
status: accepted
updated: 2026-12-06
---

# Fartlek connections and data sources

## Why

In December 2026 Garmin started answering the personal API's token exchange from some servers with an empty HTTP 500, for valid keys and for days at a time (see [no-502-behind-cloudflare](no-502-behind-cloudflare.md)). With Garmin as the only way in, no runs arrived at all. Ingestion already sat behind a `Provider` interface ([providers/types.ts](../../apps/fartlek/src/server/providers/types.ts)), so other ways in can be added without touching the analysis.

## Connections in Settings

Garmin, FIT upload and intervals.icu sit in one **Connections** section in Settings ("Kopplingar"), each as its own card. The old "Add-ons" section became this one. Links elsewhere still point at `#addon-<id>`.

## FIT upload

- One FIT file per request, sent as the raw body to `POST /api/activities/upload?file=<name>&name=<activity name>`. A raw FIT and the ZIP that Garmin Connect's "Export Original" gives are both accepted, up to 25 MB. The client sends several files one after another and shows a line per file.
- The session message gives the list row: the start, the local time (from the activity message's local timestamp, else the user's time zone), sport and sub-sport mapped to Garmin's type keys, totals and time in heart-rate zones. Laps and the stream are parsed as for a synced run, and the file is kept.
- **Ids.** An export from Garmin Connect keeps the activity id in its file name (`<id>_ACTIVITY.fit`, `<id>.zip`), so it gets `garmin:<id>`, and a later Garmin sync updates the same row. Any other file gets `fit:<start in seconds>`.
- **Duplicates.** An activity starting within two minutes of an existing one is the same activity. When the existing row lacks laps, the upload fills them in. Otherwise the upload answers "already there". When the Garmin sync is about to add an activity and a `fit:` upload starts at the same time, the upload is renamed to Garmin's id ([repo.ts](../../apps/fartlek/src/server/repo.ts) `renameActivity`), so notes, pain entries, races and splits follow it and nothing is counted twice.
- Off in the demo, like every other way data comes in from outside.

Passed over: multipart form upload (a raw body needs no parser and passes the CSRF check as it is); uploading wellness (a FIT activity file has none, so HRV, sleep and resting heart rate still need a provider).

## Next: intervals.icu as a source (planned)

intervals.icu gets its Garmin data through its own partner access, not the personal API key, so the token block does not reach it. The intervals.icu key Fartlek already stores for the watch push can read activities (with their original FIT files) and wellness. It becomes a second provider, picked in the Garmin card or its own card. Still to check against the API: whether an activity carries Garmin's activity id (needed to keep `garmin:<id>` and avoid copies), and which wellness fields come through (nightly HRV, resting heart rate and sleep score probably; Body Battery and Garmin's HRV baseline probably not).

## Later

- **Strava**: possible as a provider through OAuth (an app registered with Strava). Activities and streams are available, but it has no wellness data, and its API terms limit what a third-party app may do with the data.
- **Apple Health**: has no web API. Health data leaves the phone only through a native app (HealthKit) or a Shortcuts automation that posts to Fartlek. A Shortcut that posts workouts and nightly HRV and resting heart rate to an endpoint would fit the provider model, but nothing is planned.
