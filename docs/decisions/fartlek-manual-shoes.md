---
title: Fartlek shoes are entered by hand and picked per run
summary: Garmin's personal API gives no gear, so shoes live under Inställningar → Utrustning → Skor, a run gets its pair by picking one or by a default pair, and a pair's km are the km it was given plus the runs from that day on
type: decision
status: superseded
updated: 2026-12-23
---

# Shoes entered by hand

Superseded 2026-12-23 by [equipment for every sport](fartlek-equipment.md): shoes work the same, beside goggles, bikes and things the runner names. The reasons below (why by hand, how km are counted) still hold.

## Why

[Wrapped](fartlek-wrapped.md) was built to read shoes from the source's gear. Checked against a live Garmin key on 2026-12-13: the first gear call, `userprofile-service/socialProfile`, is 404 with a personal API key (the same service is 404 for race predictions, see [best efforts](fartlek-best-efforts.md)). The gear service is part of Garmin Connect's web client, not of the personal API, so Garmin gives no shoes at all, and the activities the API returns carry no gear id either. intervals.icu's gear call is in the code but untested against a live account.

## Decided

- **Where.** Inställningar has an **Utrustning** card with a **Skor** part (room for other gear later). Each pair has a name, an optional make and model, the km it has, an optional "replace at" limit, a default flag and a retired flag.
- **Km.** A pair is added with the km it had *before today* ("Km hittills"). From that day on, runs picked for the pair (dated on or after the day it was added) are added to it, so km from before are never counted twice and picking the pair on an older run changes nothing. Editing shows the total; typing another total adjusts the starting km so the sum comes out as typed. The day the counting starts stays.
- **Not knowing the km.** When adding a pair, "Första användningsdag" and **Uppskatta km** add up the runner's runs from that day up to yesterday (today's come on top of the pair anyway) and put the sum in the km field, saying how many runs it is from, that it should be lowered if other pairs were used too, and that it is a floor when Fartlek's oldest run is later than the day given. It is a suggestion the runner can change; nothing is linked to the pair by it. `GET /api/shoes/estimate?from=`.
- **Several pairs, one default.** Any number of pairs (at most 30); setting one as default takes it from the other, the form says which, and each row has a **Standard** switch: turning one on turns the others off, turning it off leaves no default. A run can always be given another pair (or none) on its page.
- **Picking.** A run's pair is a chip under its title, next to the date and type (and the race badge), since the pair is a fact about the run like they are: shoe icon, the pair's name and its km, opening the phone's own picker. Without a pair it reads "Vilka skor?" in a dashed outline; with no pairs at all it is a quiet "Skor" chip that links to the settings. The choices are the runner's own pairs that are not retired, plus the run's own pair if it has been retired since, so an old run still shows what it was run in. The pair marked **default** (at most one, never a retired pair) is given to every new run that comes in by sync, FIT upload or manual log, so picking is the exception. A run that is merged into a synced copy keeps its pair.
- **Sync leaves manual pairs alone.** The sync still replaces the pairs a source gave (intervals.icu), by source; `manual` rows are never touched. Those synced pairs are listed read-only and cannot be picked on runs.
- **Wrapped** reads manual and synced pairs together (km of a manual pair = what it was given plus its runs), so the countdown and "har gjort sitt" work for a Garmin runner too.
- Where it lives: table `shoes` (`source = "manual"`, `first_used` = the day counting starts, `is_default`) and `activity_shoes` (run to pair, kept apart from `activities` so a re-sync never touches it). API: `/api/shoes`, `PUT /api/activities/:id/shoe`.

## Passed over

- **Reading shoes from Garmin by guessing other gear endpoints.** Each guess is a request with the personal key, which Garmin has already flagged from the server ([connections](fartlek-connectors.md)).
- **Resetting the counting day when the km are edited**: it would count the runs of that day twice. Adjusting the starting km does not.
- **A pair per run chosen from the runs' names or types.** Not a signal Fartlek can read.

## Open

- Whether intervals.icu's gear answers a personal key and carries a gear id per run; if so a pair could be linked without picking.
- Shoes on the activity card as a PB-style fact ("run in the Racer") and per-pair pace/cadence are possible now that runs carry a pair; not built.
