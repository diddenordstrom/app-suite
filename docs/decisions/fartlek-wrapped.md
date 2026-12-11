---
title: Fartlek Wrapped: the year as one scrolling timeline
summary: A yearly look back built from data Fartlek already has, shown as one full-screen timeline where a route is drawn as you scroll and every swipe lands on the next card. Built behind a preview link; not released
type: decision
status: open
updated: 2026-12-11
---

# Fartlek Wrapped

Settled in a chat on 2026-12-11, after mocking the cards in two designs (separate story cards, then one scrolling timeline). The answer to the yearly look-backs other training apps run in December, built only on what Fartlek already stores.

## Decided

**One scrolling timeline, not separate cards.** A coral route winds from side to side through every card and is drawn as the runner scrolls; the dot at its tip is the runner, and the counter at the top runs from 0 to the year's distance, so the scroll reads as running through the year. Everything follows the scroll position, not time: scrolling back takes counts, bars and colours back. The ground glides between the cards' colours where they meet. The page always draws in the dark scheme.

**Every swipe lands on a card.** Cards snap (`scroll-snap-type: y mandatory`, `scroll-snap-stop: always`). A short swipe that the snap would bounce back goes on to the next card, or back to the one before at a card's top; a card taller than the screen scrolls inside itself first. With a wheel, a trackpad or the keys (arrows, Page Up/Down, space, Home, End; Escape closes) the page moves by its own eased scroll, about 0.5–0.9 s, one card per gesture: the browser's snap jumps almost at once on a computer, and in Firefox a trackpad fling could throw the page several cards at a time. A trackpad's coasting tail counts as part of the gesture that already moved. On a phone the card follows the finger and, on release, glides to the next card (or back) the same way instead of the browser's quick snap; a tap without a drag still reaches the buttons, and a card that overflows the screen by more than a quarter is stepped through first. A whole card takes about a second. Under reduced motion the step is instant.

**The cards, in order**, each left out when it has nothing to say:

1. Cover: the year.
2. The year in numbers and highlights: the distance as a road trip, distance, runs, time, longest run, biggest week, fitness then and now, threshold pace, calmest run.
3. Before and after Fartlek: split at the first planned block. Easy share, km per week and hard share on each side, with the weekly bars and the split marked. Shares, not hours, since the sides differ in length; only with four weeks of running on each side. The heading picks the change that held (calmer, more, both, or just "found a plan").
4. Time in zone and at threshold pace, the best threshold session, time at goal pace and above threshold.
5. Plan against done since the first block (from four planned runs).
6. The year converted: metres climbed against Kebnekaise, kcal in cinnamon buns (only with a weigh-in, from the existing distance-and-weight estimate), heartbeats (mean HR × time).
7. When you run: runs by start hour and weekday, earliest and latest start.
8. The weather, from the weather add-on (from five runs with weather): warmest and coldest run, runs below 5 °C. From five runs below zero the heading turns to "N runs below zero. Respect." With any run below zero, light snow falls over the card (CSS only, blown slightly left, taps pass through, none under reduced motion); from 15 such runs it is a blizzard.
9. The gym, from the gym log (from three sessions): tonnes lifted as cars, sessions per month.
10. Shoes, from 400 km: Fartlek stores no shoes, so the card asks "Same shoes all year?" against the 500–800 km a pair usually lasts, and points to adding shoes as gear in Garmin Connect.
11. The runner type: an adjective from the time spent (calm from 60 % easy, else threshold-hungry from 6 % at threshold pace) and a noun from when runs start (lunch, dawn or evening when 40 % start then), with the traits behind it.
12. Fartlek's own year in five steps: Fartlek starts, sessions to the watch (and your own), the gym, statistics for any period, and the start guide. A closing line under them says the closed beta is now, and that the runner is in it.
13. A share card: the type and four numbers. Sharing draws the card as a 1080×1350 picture (`client/wrappedimage.ts`, colours from the tokens) and sends it with the line "My Fartlek year 2026: 456 km, 64 runs." to the share sheet; where files can't be shared the picture is downloaded and the line copied.

**The road trip** compares the year's distance with rough road distances in Sweden (70 km to 1050 km): the longest road it covers ("from A to B", "and on a bit" past 15 %), or "almost" the next when that is at most 10 % further; under 70 km in marathons, from 2000 km as Sweden end to end, times over.

**Small touches**, all off under reduced motion: a runner at the route's tip whose legs swap as the page scrolls (so it runs while you scroll and stands when you stop); a cinnamon bun rolling down the mountain on the converted card; the heart beating at the year's mean heart rate while running; a sun and heat haze on the warmest run from 25 °C; snow over the weather card; one burst of confetti when a fully done plan's ring closes; a moon and stars, a sunrise or a lunch box beside the clock card's heading, after the runner's time of day; and the logo's hop when the share card lands.

**Only rules, no generated text.** Every heading is picked by a rule from the numbers, and a card that could only sound bad is left out.

**Where it lives.** `GET /api/wrapped?year=` ([`server/wrapped.ts`](../../apps/fartlek/src/server/wrapped.ts), built on the period statistics), the rules in [`shared/wrapped.ts`](../../apps/fartlek/src/shared/wrapped.ts), the page at `/wrapped` ([`pages/Wrapped.tsx`](../../apps/fartlek/src/client/pages/Wrapped.tsx)). Until it is released it is reached only by its address and a link in the admins' developer settings: no menu entry and no "what's new" entry.

## Passed over

- **Separate story cards tapped through**: the first mock. The timeline won because the drawn route ties the cards together.
- **A shoe countdown** ("new shoes in 32 days"): needs shoes per run, which Fartlek does not store. It comes back if gear from Garmin or intervals.icu is synced.
- **The same session over time, durability and VO2max / best-effort cards**: left out to keep the story short.
- **Pain, sleep and weight**: never shown in a look-back.

## Open

- When it shows: a card on Home from early December to mid-January, and whether to announce it in "what's new" (needs the owner's yes).
- Beta runners with only weeks of history: the calendar year, or "since you started".
- Shoes per run from Garmin or intervals.icu gear, for the countdown.
