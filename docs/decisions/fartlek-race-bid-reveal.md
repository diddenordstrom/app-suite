---
title: Fartlek race bid and the reveal after a sync
summary: The race bid as a number that moves after every run, and the sheet shown after a sync you press; what is built, what comes next, what was passed over
type: decision
status: accepted
updated: 2026-12-16
---

# Race bid and the reveal after a sync

Two ideas for making a finished run worth opening the app for, mocked on a canvas first and then built.

## Decided

- **The race bid** is the prediction for the next race (the next A race, else the next race of any priority), from [best efforts and race prediction](fartlek-best-efforts.md). Nothing new is modelled: the number is the one the race cards already show, made a first-class thing that is compared across a sync.
- **The reveal is tied to the sync button, not to a push.** A push on a finished run needs Garmin's developer programme, which the project does not have, and the sync is often pressed by hand anyway. So: press sync, and when it brought in runs, a sheet shows what they did to the bid (new time, change in seconds, the time before).
  - Phone: a bottom sheet. Desktop: a dialog in the middle. Either way it was asked for by the press, so it does not interrupt.
  - A visit's own automatic sync never opens it; that keeps the existing "new run" banner.
  - Nothing is shown when no run came in, when there is no race ahead, or when the target race changed during the sync.
- **Where the bid lives:** Framsteg first (decided 2026-12-16), not Idag. The card sits at the top of Utveckling's "Blir jag snabbare?" with the curve, and **its green change follows the range chosen there** (3 months, 6 months, a year, all), as far back as the weekly bid history goes (26 weeks), the same "since" line the other cards use. The reveal's "faster than before" is a different comparison (before and after one sync) and is worded as such. Later, maybe: a small Idag card with a fixed period, and a "this run changed" section on the run's own page so the reveal is not lost when the sheet is closed.

## Built

- **Reveal sheet** after a button-pressed sync (`server/reveal.ts`, `POST /sync` returns `reveal`; `client/reveal.tsx`): the bid and its change, personal bests over 1 km and up, a badge when the run is the longest in four weeks or more (or on record, from 10 km and five earlier runs), and fitness (CTL) when its rounded value moved.
- **Bid card** on Utveckling from `bid` in `/trends`, change following the range (`shared/bid.ts`). A switch between 5 km, 10 km, the half and the marathon, as in the mock; the next race is the one selected, and it gets a button of its own ("Lopp") only when its distance is none of the four. The card has the same info text as the other cards, naming the method per distance (critical speed, Riegel, the three marathon models) and saying Garmin's prediction is not used. The reveal sheet stays on the next race.
- **"This run changed"** on the run's own page, from `changes` in `GET /activities/:id`. It recomputes bests and the badge from stored efforts (`shared/runchanges.ts`), so it matches the sheet; the bid is left out there, since the history is weekly and says nothing about one run.

## Next

An Idag card with a fixed period, if Utveckling's card turns out not to be enough. A "form" row (TSB) was passed over for the sheet in favour of fitness, which moves slowly enough to be a fair "went up".

## Passed over

- Push notification on a finished run (needs the Garmin programme).
- A second popup after the existing "pass genomfört" sheet: the reveal should extend that one rather than stack on it.
- A modal on desktop for syncs the user did not start: there are none without push.
