---
title: Fartlek equipment for every sport, with parts on a bike
summary: Shoes, goggles, bikes and things the runner names are added by hand, each counted in what wears it (km, hours or sessions); defaults are per sport, a session can have several things, and a chain or tyres sit on a bike and follow it
type: decision
status: accepted
updated: 2026-12-23
---

# Equipment for every sport

Builds on [shoes entered by hand](fartlek-manual-shoes.md), which explains why nothing comes from Garmin and how the starting amount works. Asked for when [triathlon](fartlek-triathlon.md) and [swimrun](fartlek-swimrun.md) were in. Mocked on a design canvas first, and signed off after one change (parts).

## Decided

- **Four kinds.** Shoes and bikes count km. Goggles count hours in the water: chlorine, sun and time wear the seal and the anti-fog, not the metres. "Annat" is free text, in km, hours or sessions as the runner picks, with a line on what each suits. A kind is offered only when a sport it belongs to is on in "Mina sporter"; a runner with running only sees shoes and "Annat".
- **Parts.** Something under "Annat" can sit on a bike. It then has no default and no chip: it comes along on every session with that bike, from the day it was put on. This is what keeps three bikes' chains apart. "Byt till en ny" retires the worn part with what it has done and starts a new one at 0 on the same bike. A part moved to another bike follows that one from then on and keeps its total. Deleting a bike leaves its parts as things of their own.
- **Default per sport**, not one default pair: one pair for running, another for swimrun. There is one of each kind but "Annat" per sport, so a new default takes the sport from the old one, and the form says so first.
- **Several things on a session**, one of each kind but "Annat". A chip each, and one to add more. A run without shoes still asks "Vilka skor?".
- **A swimrun is split.** Shoes get the legs on foot, goggles the legs in the water, everything else the whole. Without readable legs, shoes take the whole distance (it is mostly run) and goggles nothing, which the page says rather than guessing.
- **"Så räknas passet på utrustningen"** is a folded card on the session: what it put on each thing, parts included, or why it put nothing. It is left out for a run in one pair of shoes, where it says nothing new, unless the run is older than the number the pair was given.
- **Off means off.** A session of a sport that isn't on shows no equipment and gets no defaults. What was added stays.

## Three questions

1. **It teaches:** each kind says what wears it, and the session shows what it added.
2. **Ignoring it costs nothing:** the limit is optional, passing it changes no colour and sends nothing, and a thing can always be taken off a session.
3. **It works untouched:** with no equipment added there is one quiet chip that links to the settings, as before.

## How it is stored

The tables keep their first names, `shoes` and `activity_shoes`. `distance_m` and `limit_m` hold metres, seconds or sessions as `unit` says. A part gets rows of its own in `activity_shoes`, with the bike in `via`, rather than being worked out from the bike's sessions: otherwise replacing or moving a chain would rewrite its past. The rules are in [`shared/gear.ts`](../../apps/fartlek/src/shared/gear.ts) and [`server/gear.ts`](../../apps/fartlek/src/server/gear.ts). API: `/api/gear`, `PUT /api/activities/:id/gear`.

## Passed over

- **The "Standard" switch on each row**: a default is now per sport, so it is set in the form.
- **Suggested limits for goggles, chains and tyres.** They vary too much to give a number; only shoes have a usual range.
- **Parts on other things than bikes.** Nothing else asked for it.

## Open

- A default is given when a session comes in. One typed as another sport afterwards keeps what it got.
