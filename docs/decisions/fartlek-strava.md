---
title: Fartlek: Strava as a source of runs for phone-only runners
summary: Why Strava became a source after being passed over twice (beta runners who only record with the Strava app); OAuth, add-only sync, no recovery data, MCP off while connected, its runs removed on disconnect; what Strava's app review still needs
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek: Strava as a source

## Why now

Strava was passed over twice ([connections](fartlek-connectors.md), [calendar feed](fartlek-calendar-feed.md)): runners with a watch already reach Fartlek through Garmin, intervals.icu or a FIT file. That reasoning left out one group, which the [onboarding](fartlek-onboarding.md) work turned up: runners who record only with the Strava phone app. They have no watch export, and intervals.icu can't help them because its API returns Strava-only activities nearly empty. Settled in a chat on 2026-12-11: Strava is built for **beta runners who use only the Strava app** ([beta](fartlek-beta.md)). For anyone with a watch, Garmin or intervals.icu stays the better way in.

## How it works

- **OAuth.** One Strava app per server (`STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`). Without them, or in the demo, there is no Strava row and no Strava choice in the start wizard. `GET /api/strava/connect` sends the browser to Strava with a one-time state (ten minutes, held in memory). `/api/strava/callback` swaps the code for tokens and starts the first sync. The session cookie is SameSite=Lax, so it comes along on Strava's redirect back. Scopes: `read,activity:read_all,profile:read_all`. Private runs and shoes need the last two; if the runner unticks them, Settings says so. The tokens are encrypted like the Garmin key ([schema](../../apps/fartlek/src/server/db/schema.ts) `strava_accounts`). The six-hour access token is renewed with the refresh token, and the new refresh token Strava hands back is stored.
- **Source order.** intervals.icu when its pull is on, else Strava when connected, else Garmin ([sync.ts](../../apps/fartlek/src/server/sync.ts) `source`). Connecting Strava is itself the choice: a runner who connects it means to use it. Garmin's row then says runs come from Strava.
- **Add-only, like intervals.icu.** Ids are `strava:<id>`. A Strava activity starting within two minutes of one already stored is skipped. A later Garmin sync takes such a row over, as it does a FIT upload.
- **Detail from JSON.** The API gives no original file, so laps come from `/activities/{id}/laps` and the ~5 s stream from `/streams`, bucketed like a FIT file ([providers/strava.ts](../../apps/fartlek/src/server/providers/strava.ts)). Strava's running cadence is per foot and is doubled. Laps have no trigger. Heart-rate zones are worked out from the stream with the runner's own zones. A run marked as a race in Strava (`workout_type` 1) is a race.
- **No recovery data.** Strava has no HRV, sleep or resting heart rate. `Provider.wellness` is optional, and a source without it leaves stored wellness alone instead of writing empty days. Readiness goes without those signals, as in [light mode](fartlek-light-mode.md).
- **Shoes** come from the athlete's profile (name, distance, retired). There is no model and no limit.
- **Requests.** 50 activities a page, then laps and streams per run (two calls). Strava allows about 100 calls per 15 minutes per app, so a first sync stays inside it at 25 details. Beyond the limit a sync answers with "try again in 15 minutes".

## Strava's terms, as built

- **No AI.** Strava's API agreement forbids passing its data to AI models. While Strava is connected, every MCP tool except `get_methodology` refuses ([mcp.ts](../../apps/fartlek/src/server/mcp.ts)). Hiding only the `strava:` rows was weighed and passed over: Home, stats and trends are built from the same runs, so the data would leak through the totals. Settings says this before and after connecting.
- **Data goes when access ends.** Disconnecting calls Strava's deauthorize, then removes every `strava:` activity with its laps, stream, splits, notes and Strava's shoes ([repo.ts](../../apps/fartlek/src/server/repo.ts) `deleteStravaData`). Pain entries, races and sessions stay, unlinked. The confirmation says so.
- **Shown only to the runner.** Fartlek has no sharing between users, so this already holds.

## Before outsiders can connect

A new Strava app can connect only one athlete (its owner) until Strava reviews it. The beta needs that review, and the review checks:

- **The official "Connect with Strava" button.** Settings has an orange stand-in in Strava's colour; the brand artwork from Strava's developer site has to replace it. The same goes for a proper "Powered by Strava" mark.
- **Webhooks for deauthorization.** A runner who revokes Fartlek on Strava's side is only noticed at the next sync, as a refused token. Strava expects an events subscription that deletes the data at once. Not built yet: it needs a public `/api/strava/webhook` and a one-time subscription call. The same subscription could also bring new runs without polling.
- **The paid developer tier** mentioned in earlier pages has not been checked against Strava's current developer terms.

## Open

- The webhook above, then the review application.
- Whether a Strava runner's first block should use Strava's history the way it uses a watch's. It should, since the activities are the same, but nobody has tried it on a real Strava-only account yet.
