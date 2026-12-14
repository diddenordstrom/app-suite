---
title: Fartlek closed beta: 10–30 runners, intervals.icu as the way in
summary: The next step is a closed beta of 10–30 self-coached runners over a full block, entering through intervals.icu rather than Garmin's personal API, with GitHub for feedback and no own forum
type: decision
status: accepted
updated: 2026-12-14
---

# Fartlek closed beta

Settled in a chat on 2026-12-09, after asking again how Fartlek stands against Runna, TrainingPeaks and intervals.icu ([research](../research/fartlek-vs-intervals-trainingpeaks.md), [roadmap](fartlek-roadmap.md)).

## Decision

- **A closed beta of 10–30 runners**, not an open launch. Aim for runners who coach themselves and will run a whole block (about 16 weeks to a marathon) with it, since that is the only test of whether the planning holds. Invites go out through the demo link; those who want in get an account.
- **intervals.icu is the recommended way in.** Garmin's personal API needs a key per user and has been refusing the server ([connections](fartlek-connectors.md)); intervals.icu takes a minute to connect, gets Garmin, Coros, Polar, Suunto and Wahoo data through its own partner access, and is in daily use as a source. Garmin direct and FIT upload stay as alternatives.
- **Alongside intervals.icu, not against it.** Fartlek is described as a coach for runners on top of intervals.icu (interpretation, plan and race planning), not a replacement for its analysis. If it is ever mentioned in the intervals.icu forum, it is as an app built on its API, after reading its API terms.
- **Feedback through GitHub** (issues or Discussions on the public repo) or a chat group; no forum of our own.
- **Before inviting outsiders:** the [privacy text, export and account deletion](fartlek-privacy.md) with `PRIVACY_CONTROLLER` set (done, set in Komodo by 2026-12-14), and moving from the home server to a VPS (the Komodo stack and backups move as they are; open, see below).
- **Sign-in stays Pocket ID** (passkeys only, no passwords stored). Beta runners get in through its signup tokens (invite links with an expiry and a use limit), so no account is made by hand; open signup is a later switch in the same setting. Signup tokens are switched on in Pocket ID (2026-12-14).
- **Hosting: a VPS, not Cloudflare Containers.** Their disk is ephemeral (a sleeping container starts again from the image), and Fartlek keeps everything in one SQLite file. Persistence there means mounting R2 through FUSE or moving to D1, both a rewrite of the storage for no gain. Cloudflare stays in front for DNS, TLS and the Garmin token relay Worker.

## Open

- **The VPS costs money, and the owner leans against paying for it** (2026-12-14). Whether a beta of 10–30 runners can stay on the home server (uptime, upload, backups off site), or what the cheapest VPS that holds the stack is, is not settled.

## Not yet

- An open launch. It waits on Garmin's Connect Developer Program (personal keys don't scale past friends), parallel morning syncs ([morning notification](fartlek-morning-push.md)) and how much support time there is.
