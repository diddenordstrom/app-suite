---
title: Fartlek privacy: what is stored, export and account deletion
summary: Settings explains in plain words what Fartlek stores (health data under the GDPR), why and on what basis, and gives the runner export (a ZIP), deletion of training data and deletion of the whole account
type: decision
status: accepted
updated: 2026-12-09
---

# Fartlek privacy: what is stored, export and account deletion

Settled on 2026-12-09, ahead of the [closed beta](fartlek-beta.md): once people outside the owner's circle connect a watch, Fartlek holds their health data and the GDPR applies in full.

## Decision

- **A "Din data och integritet" section** (collapsed, `#privacy`) at the top of the Data card in Settings, linked from the Connections intro. Four short paragraphs, written to inform rather than scare:
  - **What**: runs and recovery from Garmin, intervals.icu or a file (pace, heart rate, cadence, curves, sleep, HRV, resting HR, VO2max) and what the runner types in (plan, races, weight, pain notes). It names these as health data.
  - **Why and on what basis**: only to show the runner's training and plan; not sold, not used for ads, not shared; workouts go to intervals.icu only when turned on. The basis is consent (GDPR art. 9.2 a, explicit consent for health data), given by connecting a source or uploading a file.
  - **Where and for how long**: one database on the server, traffic through Cloudflare, keys encrypted; kept until deleted, nightly backups 14 days ([backup.sh](../../deploy/backup.sh)).
  - **Rights**: see, download, correct, delete; disconnecting withdraws consent for new data; questions to whoever runs the server; complaints to IMY.
- **Export**: `GET /api/data/export` gives a ZIP ([export.ts](../../apps/fartlek/src/server/export.ts)): `fartlek.json` with the account (name, email from sign-in), settings, connection status and every training table; `streams/<id>.json` with the curves; `fit/<id>.fit` with the kept original files. API keys and tokens are left out: they are secrets, not data about the runner, and the file must be safe to keep anywhere. This covers both the right of access and data portability.
- **Delete my account**: `DELETE /api/account` deletes the user row, and every table cascades from it (connections and keys included). Signing in again through the identity provider starts an empty account. "Ta bort min träningsdata" stays for a fresh start that keeps settings and connections.

## Open

- **Who the controller is.** The text says "whoever runs this Fartlek server", which fits a self-hosted copy but is thin for a hosted beta: the GDPR wants the controller's identity and a contact. Before inviting people outside friends, show a name or contact for the instance (an env setting would keep it out of the public repo).
- The account at the identity provider (Pocket ID) is not removed by "Delete my account"; the owner removes it there on request.
- Garmin's own terms for apps using the personal API, and intervals.icu's API terms, should be read for anything they require of the privacy text.
