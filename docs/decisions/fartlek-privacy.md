---
title: Fartlek privacy: what is stored, export and account deletion
summary: Settings explains in plain words what Fartlek stores (health data under the GDPR), why and on what basis, and gives the runner export (a ZIP), deletion of training data and deletion of the whole account
type: decision
status: accepted
updated: 2026-12-14
---

# Fartlek privacy: what is stored, export and account deletion

Settled on 2026-12-09, ahead of a closed beta (planned in the private notes): once people outside the owner's circle connect a watch, Fartlek holds their health data and the GDPR applies in full.

## Decision

- **A "Din data och integritet" section** (collapsed, `#privacy`) at the top of the Data card in Settings, linked from the Connections intro. Four short paragraphs, written to inform rather than scare:
  - **What**: runs and recovery from Garmin, intervals.icu or a file (pace, heart rate, cadence, curves, sleep, HRV, resting HR, VO2max) and what the runner types in (plan, races, weight, pain notes). It names these as health data.
  - **Why and on what basis**: only to show the runner's training and plan; not sold, not used for ads, not shared; workouts go to intervals.icu only when turned on, and with the weather add-on on, each outdoor run's start point (rounded to about 1 km) and time go to Open-Meteo ([fartlek-weather](fartlek-weather.md)). The basis is consent (GDPR art. 9.2 a, explicit consent for health data), given by connecting a source or uploading a file.
  - **Where and for how long**: one database on the server, traffic through Cloudflare, keys encrypted; kept until deleted, nightly backups 14 days ([backup.sh](../../deploy/backup.sh)).
  - **Rights**: see, download, correct, delete; disconnecting withdraws consent for new data; complaints to IMY.
  - **Who is responsible**: the controller's name and contact from `PRIVACY_CONTROLLER`, a Komodo variable so the name stays out of the public repo. Without it (a self-hosted copy) the text says it is whoever runs the server.
- **Export**: `GET /api/data/export` gives a ZIP ([export.ts](../../apps/fartlek/src/server/export.ts)): `fartlek.json` with the account (name, email from sign-in), settings, connection status and every training table; `streams/<id>.json` with the curves; `fit/<id>.fit` with the kept original files. API keys and tokens are left out: they are secrets, not data about the runner, and the file must be safe to keep anywhere. This covers both the right of access and data portability.
- **Delete my account**: `DELETE /api/account` deletes the user row, and every table cascades from it (connections and keys included). Signing in again through the identity provider starts an empty account. "Ta bort min träningsdata" stays for a fresh start that keeps settings and connections.

## Open

- ~~Set `PRIVACY_CONTROLLER` in Komodo before inviting people outside friends.~~ Set (2026-12-14).

- The account at the identity provider (Pocket ID) is not removed by "Delete my account"; the owner removes it there on request.
- Garmin's own terms for apps using the personal API, and intervals.icu's API terms, should be read for anything they require of the privacy text.
