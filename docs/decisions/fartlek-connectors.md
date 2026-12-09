---
title: Fartlek connections, FIT upload and data sources beyond Garmin
summary: Settings has one Connections section, one row per service in two groups (runs in, workouts out); how an uploaded FIT file becomes an activity and merges with Garmin's copy; intervals.icu as a stand-in source for Garmin; Strava and Apple Health later
type: decision
status: accepted
updated: 2026-12-09
---

# Fartlek connections and data sources

## Why

In December 2026 Garmin started answering the personal API's token exchange from some servers with an empty HTTP 500, for valid keys and for days at a time (see [no-502-behind-cloudflare](no-502-behind-cloudflare.md)). With Garmin as the only way in, no runs arrived at all. Ingestion already sat behind a `Provider` interface ([providers/types.ts](../../apps/fartlek/src/server/providers/types.ts)), so other ways in can be added without touching the analysis.

## What Garmin's 500 turned out to be

Tested from the server and from another network in December 2026: a made-up key gets 401 from both, and the real key gets a token from the other network but an empty 500 from the server. So the server's address isn't blocked as such, and neither is the key: Garmin has flagged that key from that address. A browser User-Agent and IPv4 vs IPv6 made no difference.

A token lasts a day, so a working key needs one token request a day. While the exchange failed, Fartlek asked again on every visit (hourly), every "Synka nu" and every 15 minutes for two hours each morning, which likely kept the flag alive. Now ([garmin.ts](../../apps/fartlek/src/server/providers/garmin.ts) `TOKEN_BACKOFF`):

- After a 5xx on the token request, no new request for 24 hours, "Synka nu" included: at most one try a day. The Garmin card says when the next try is.
- A wrong key (401/403) starts no back-off, and saving a new key clears it.
- The morning notification goes out at once when the sync fails, instead of waiting two hours for a night that won't come.

A new key got the same 500 from the server, but a token fetched from another network worked from the server for the data calls. So only the token request needs another address, once a day. `GARMIN_TOKEN_URL` sends it through a relay instead: a Cloudflare Worker ([deploy/garmin-token-relay](../../deploy/garmin-token-relay/README.md)) that only calls Garmin's token endpoint and only for a caller with `GARMIN_RELAY_SECRET`. The data calls still go straight from the server. Any relay that forwards the same request works, for example one on a computer on another home network. intervals.icu stays the source until Garmin works again.

### The relay in practice (December 2026)

Garmin took tokens through the Worker for a few days, then a 5xx set the 24-hour back-off; the next day the same request through the Worker got a token again. Reports elsewhere describe the same empty 500 from datacentre and VPN addresses since early December, sometimes clearing after a few days, never confirmed by Garmin. A Worker has no fixed outgoing address (Cloudflare's shared pool; fixed egress is an Enterprise feature), so one refusal says little about the next try. So:

- Through the relay the back-off is 3 hours (`TOKEN_BACKOFF.relayMs`); straight from the server it stays 24.
- Every token request logs one line (`garmin token: HTTP 500 via relay (egress …, colo …)`). The Worker reports its outgoing address (from an echo service, a separate request, so not necessarily the exact one Garmin saw) and data centre in `x-relay-egress-ip` and `x-relay-colo`. The logs show whether refusals follow particular addresses.
- If the Worker keeps getting refused, the next step is a relay on a home connection, which the reports say works.

## Connections in Settings

Settings has one **Connections** section ("Kopplingar") in two groups: **runs and recovery in** (Garmin, intervals.icu as a stand-in, FIT file) and **workouts to the watch** (intervals.icu). intervals.icu shows up in both because it does both jobs, so it is clear that one service can be the backup source and also send workouts.

Every connection is the same row ([connectionrow.tsx](../../apps/fartlek/src/client/connectionrow.tsx)): an icon tile, the name with a status badge, one line on how it is doing, the action used most (Synka nu, Välj filer, Skicka nu, Använd som källa) and a chevron that opens the rest (replace key, disconnect, longer explanations). The service that runs come from right now carries a **källa** badge in the signature colour; that replaced the checkbox inside the intervals.icu card. When Garmin refuses the server it shows **nekas** and when it will try again. A sync result or an error shows under the row whether it is open or not. Garmin starts open when it isn't connected, so the first-login tour finds the key form.

Passed over: real logos for Garmin, intervals.icu, Strava and Apple Health. Each brand has its own usage rules (Strava requires its own "Connect with Strava" button, Apple allows the Health icon only in HealthKit apps), so line icons for now. Links elsewhere still point at `#addon-<id>`.

## FIT upload

- One FIT file per request, sent as the raw body to `POST /api/activities/upload?file=<name>&name=<activity name>`. A raw FIT and the ZIP that Garmin Connect's "Export Original" gives are both accepted, up to 25 MB. The client sends several files one after another and shows a line per file.
- The session message gives the list row: the start, the local time (from the activity message's local timestamp, else the user's time zone), sport and sub-sport mapped to Garmin's type keys, totals and time in heart-rate zones. Laps and the stream are parsed as for a synced run, and the file is kept.
- **Ids.** An export from Garmin Connect keeps the activity id in its file name (`<id>_ACTIVITY.fit`, `<id>.zip`), so it gets `garmin:<id>`, and a later Garmin sync updates the same row. Any other file gets `fit:<start in seconds>`.
- **Duplicates.** An activity starting within two minutes of an existing one is the same activity. When the existing row lacks laps, the upload fills them in. Otherwise the upload answers "already there". When the Garmin sync is about to add an activity and a `fit:` upload starts at the same time, the upload is renamed to Garmin's id ([repo.ts](../../apps/fartlek/src/server/repo.ts) `renameActivity`), so notes, pain entries, races and splits follow it and nothing is counted twice.
- Off in the demo, like every other way data comes in from outside.

Passed over: multipart form upload (a raw body needs no parser and passes the CSRF check as it is); uploading wellness (a FIT activity file has none, so HRV, sleep and resting heart rate still need a provider).

## intervals.icu as a source

intervals.icu gets its Garmin data through its own partner access, not the personal API key, so the token block does not reach it. The intervals.icu card has a switch, "Hämta pass och återhämtning från intervals.icu i stället för Garmin", that uses the key already stored for the watch push ([providers/intervalsicu.ts](../../apps/fartlek/src/server/providers/intervalsicu.ts)).

- **One source at a time.** When the switch is on, the sync (button, visit, morning notification) uses intervals.icu; when it is off, Garmin again. Garmin stays connected meanwhile. Each source keeps its own last sync and error.
- **Add-only.** intervals.icu never changes activities already stored, so switching source does not rewrite Garmin's history with intervals.icu's slightly different numbers (moving time, distance). Zones are not taken from it either: its zones are its own, not the watch's.
- **Ids.** An activity that came from Garmin Connect carries Garmin's activity id as `external_id` and gets `garmin:<id>`, the same id the Garmin sync uses. Others get `icu:<id>`. One that starts within two minutes of a stored activity is the same one: a `garmin:` id takes over an upload or an `icu:` row, and an `icu:` one is skipped.
- **Pages.** intervals.icu lists by date, so a page is a 28-day window, newest first. The sync stops at the first window with nothing new. A first pull after a break of more than four weeks therefore stops at the break; a FIT upload or a later Garmin sync fills in the rest.
- **Detail.** The original file (`/activity/{id}/file`, plain, gzipped or zipped) is parsed like Garmin's download. A run whose detail comes in a later sync is found again by listing its date.
- **Wellness.** Nightly HRV (`hrv`), resting heart rate (`restingHR`), sleep score (`sleepScore`) and VO2max (`vo2max`). The weekly HRV is the mean of the last seven nights. Body Battery and Garmin's HRV baseline do not come through, so those parts of readiness are missing while intervals.icu is the source.

**Not yet tried against a real account** (built from the API docs). To check on the first real pull: that Garmin activities really carry Garmin's id in `external_id` with a `source` containing "GARMIN" (otherwise every run comes in as `icu:` and is merged only by start time), that `/activity/{id}/file` gives the original FIT, that `moving_time` matches Garmin's duration closely enough, and the wellness field names.

## Later

- **Strava**: possible as a provider through OAuth (an app registered with Strava). Activities and streams are available, but it has no wellness data, and its API terms limit what a third-party app may do with the data.
- **Apple Health**: has no web API. Health data leaves the phone only through a native app (HealthKit) or a Shortcuts automation that posts to Fartlek. A Shortcut that posts workouts and nightly HRV and resting heart rate to an endpoint would fit the provider model, but nothing is planned: Shortcuts gives totals but no laps or stream. Weighed again in December 2026 against a calendar feed, which was built instead; see [fartlek-calendar-feed](fartlek-calendar-feed.md).
