---
title: Fartlek race catalogue: classic races written by hand, picked in the wizard and on Races
summary: No open race calendar API exists (RaceID, Svensk Friidrott), so Fartlek ships a hand-written list of classic Nordic races with the dates their organisers have published; searching it fills name, distance and date
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek race catalogue

Asked for on 2026-12-11: new runners shouldn't have to type in the classic races.

## Decision

- **Written by hand, shipped with the app** ([racecatalog.ts](../../apps/fartlek/src/shared/racecatalog.ts)), like the gym's exercise catalogue. Each race has its name, city, distance, the organiser's site and its race days.
- **Only published dates.** A date goes in when the organiser (or a listing they confirmed) has published it. A race whose next date isn't out shows "usually in September" and comes without a date; the runner fills it in. Add the coming year's dates once a year, in the autumn when most are out.
- **Search, then edit**: a search box in the wizard's race step and in "Lägg till lopp" on Races. It ignores accents ("goteborg" finds Göteborg) and lists the soonest races when empty. A pick fills name, distance and date, which stay editable, with a note to check the date on the race's site and a link to it.

## Passed over

- **RaceID**: a consumer app with no public API. Scraping it would break with its site and is likely against its terms. A partner agreement can be asked for later if the hand-written list is too thin.
- **Svensk Friidrott**: no open calendar either, only a spec for reporting results and a club list.
- **Estimating dates from a rule** ("the third Saturday in May"): a wrong date would put the taper in the wrong week, so a missing date is better.

## Backlog

- **A race API of our own**, open to other apps that want it: the catalogue served as JSON. The hard part is keeping the dates current without RaceID or a federation feed; until that has an answer, it stays an idea.
