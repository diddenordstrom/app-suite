---
title: Fartlek Wrapped: the year as one scrolling timeline
summary: A yearly look back built from data Fartlek already has, shown as one full-screen timeline where a route is drawn as you scroll and every swipe lands on the next card. Offered to everyone from a card on Home, 1 December to 15 January
type: decision
status: open
updated: 2026-12-18
---

# Fartlek Wrapped

Settled in a chat on 2026-12-11, after mocking the cards in two designs (separate story cards, then one scrolling timeline). The answer to the yearly look-backs other training apps run in December, built only on what Fartlek already stores.

## Decided

**One scrolling timeline, not separate cards.** A coral route winds from side to side through every card and is drawn as the runner scrolls; the dot at its tip is the runner, and the counter at the top runs from 0 to the year's distance, so the scroll reads as running through the year. Everything follows the scroll position, not time: scrolling back takes counts, bars and colours back. The ground glides between the cards' colours where they meet. The page always draws in the dark scheme.

**A lap while it loads, then the circle moves into the cover.** While the year is fetched, the cover's circle (two zone rings and the coral dot) stands larger in the middle of the screen with the year and "Ett varv till…" under it; its coral arc runs one steady lap a second and the rings breathe a little out of step. It runs at least one lap, so a quick answer doesn't flicker, and the data waits for the lap it came in to end, so the arc lands where it stands on the cover. Then the circle shrinks and moves to its place on the cover and the small year grows into the cover's big year (0.9 s) while the arc keeps spinning one more lap and slows to rest as it lands, so loading and landing are one movement, and the rest of the cover fades in after. The loader becomes the cover instead of being swapped for it. Replaced a 400 m track from above with a dot running laps: it looked good, but it had nothing to do with what came next. A small route drawn across the cover's rings was passed over earlier, because it looked too much like the timeline had already begun. Under reduced motion nothing moves and the cover comes as soon as the data does.

**Every swipe lands on a card.** Cards snap (`scroll-snap-type: y mandatory`, `scroll-snap-stop: always`). A short swipe that the snap would bounce back goes on to the next card, or back to the one before at a card's top; a card taller than the screen scrolls inside itself first. With a wheel, a trackpad or the keys (arrows, Page Up/Down, space, Home, End; Escape closes) the page moves by its own eased scroll, about 0.5–0.9 s, one card per gesture: the browser's snap jumps almost at once on a computer, and in Firefox a trackpad fling could throw the page several cards at a time. A trackpad's coasting tail counts as part of the gesture that already moved. On a phone the card follows the finger and, on release, glides to the next card (or back) the same way instead of the browser's quick snap; a tap without a drag still reaches the buttons, and a card that overflows the screen by more than a quarter is stepped through first. A whole card takes about a second. Under reduced motion the step is instant.

**The cards, in order**, each left out when it has nothing to say:

1. Cover: the year.
2. The year in numbers and highlights: the distance as a road trip, distance, runs, time, longest run, biggest week, fitness then and now, threshold pace, calmest run.
3. Before and after Fartlek: split at the first planned block. Easy share, km per week and hard share on each side, with the weekly bars and the split marked. Shares, not hours, since the sides differ in length; only with four weeks of running on each side. The heading picks the change that held (calmer, more, both, or just "found a plan").
4. Time in zone and at threshold pace, the best threshold session, time at goal pace and above threshold.
5. The year's fastest times (from two distances), from the [fastest time per distance](fartlek-best-efforts.md): 400 m to the marathon, only those run, 400 and 800 m only from second-by-second data. A "Personbästa" badge when the year's time beats every earlier run, and last year's best below the time wherever there is one ("2025: 25:10"), with the gain in green only when this year was faster, so a slower year reads as a plain fact; a grade-adjusted time below when it is at least 2 % faster (the hills cost time). The heading counts the personal bests, else the distances faster than last year.
6. Plan against done since the first block (from four planned runs).
7. Consistency (from ten runs), the classic of other apps' look-backs: the longest run of whole weeks with running, with one square per week of the year and the streak lit up; km per month with the best month; days with running and the most days in a row. The heading is "Inte en enda vecka utan löpning" when no whole week since the year's first run was empty, else the weeks in a row from four, else the best month. Weeks lead, not days: a day streak rewards running when resting would be wiser.
8. The year converted: metres climbed against Kebnekaise, kcal in cinnamon buns (only with a weigh-in, from the existing distance-and-weight estimate), heartbeats (mean HR × time).
9. When you run: runs by start hour and weekday, earliest and latest start.
10. The weather, from the weather add-on (from five runs with weather): warmest and coldest run, runs below 5 °C. From five runs below zero the heading turns to "N runs below zero. Respect." With any run below zero, light snow falls over the card (CSS only, blown slightly left, taps pass through, none under reduced motion); from 15 such runs it is a blizzard.
11. The gym, from the gym log (from three sessions): tonnes lifted as cars, sessions per month.
12. Shoes, from synced gear (see "Shoes" below). Without gear, from 400 km in the year, the card asks "Same shoes all year?" against the 500–800 km a pair usually lasts, and points to connecting Garmin or intervals.icu and adding the shoes as gear there.
13. The runner type: an adjective from the time spent (calm from 60 % easy, else threshold-hungry from 6 % at threshold pace) and a noun, the kind of runner, from twelve kinds: the comeback (8+ weeks without running followed by 8+ weeks of it, for a runner with 30+ km the year before), the metronome (8+ weeks in a row), the plan follower (90 % of 8+ planned sessions, weighted by how many), the record hunter (2+ personal bests), the long-run lover (30 % of the km in runs of 10+ km and at least 1.8 times the median), the hill runner (20+ m per km from 100 km), the weatherproof (25 % of runs under 5 °C), the weekend warrior (50 % of the km on Saturday and Sunday), the all-rounder (20+ gym sessions) and the lunch, dawn or evening runner (40 % of runs start then). Each kind that holds scores from 0 (just over its threshold) to 1 (as clear as it gets), the highest is the noun and the next two are shown as "You also matched", each with its number; ties go by the order above. With none the noun is the sporadic runner, or plain "runner" for someone with a plan followed less closely, so the card always has a number under it. The kinds only read facts Wrapped already has. A shoe-changer was left out: pairs are as they stand today, not a year's habit.
14. Fartlek's own year in six steps: Fartlek starts, sessions to the watch (and your own), the gym, statistics for any period, the start guide, and the design overhaul (Skymning, 15 Dec; added 2026-12-15). A closing line under them says the closed beta is now, and that the runner is in it.
15. A share card: the type and four numbers. Sharing draws the card as a 1080×1350 picture (`client/wrappedimage.ts`, colours from the tokens) and sends it with the line "My Fartlek year 2026: 456 km, 64 runs." to the share sheet; where files can't be shared the picture is downloaded and the line copied. Under it, "Spring igen från början" and "Klar, tillbaka till Fartlek", and a step on past the end of the last card (a swipe, the wheel or a key) leaves too, as the close button does, with "Svep vidare för att stänga" as the hint, so the end is never a dead end. The bar at the top (close, progress, km) clears the phone's status bar (`env(safe-area-inset-top)`): in the installed iOS app the page draws under it, and the close button was out of reach.

**The road trip** compares the year's distance with rough road distances in Sweden (70 km to 1050 km): the longest road it covers ("from A to B", "and on a bit" past 15 %), or "almost" the next when that is at most 10 % further; under 70 km in marathons, from 2000 km as Sweden end to end, times over.

**Small touches**, all off under reduced motion: a cinnamon bun on the mountain's peak in the converted card's climb tile: one place in the row of buns below stands empty, and once the card is in the bun wobbles, rolls down, hops the lower peak, falls off the tile and lands in that place (the one nearest under the mountain's foot). It goes by the clock, about 2.4 s, not the scroll, since a snapped swipe is over in a second, and again each time the card comes back. Without a weigh-in there is no row, so it rolls off along the tile's bottom instead; the heart beating at the year's mean heart rate while running; a sun and heat haze on the warmest run from 25 °C; snow over the weather card; one burst of confetti when a fully done plan's ring closes; a moon and stars, a sunrise or a lunch box beside the clock card's heading, after the runner's time of day; and the logo's hop when the share card lands.

**Shoes.** Each sync fetches the runner's shoes as gear from the active source and replaces the stored ones (table `shoes`, per user): Garmin Connect's gear service (`/gear-service/gear/filterGear` for the profile, then `/gear-service/gear/stats/{uuid}` for each active pair's distance) or intervals.icu's `/athlete/{id}/gear`. Running shoes only; retired pairs are stored but not counted. A failed gear call is logged and the sync goes on with the shoes already stored, so a source that refuses gear costs nothing. The demo runner gets made-up pairs from the demo provider; nothing is fetched in the demo. The card, only for the running year since gear is how it stands today:

- The 1–3 most used active pairs, each as km of its limit: the runner's own limit, else 700 km (marked as a standard limit). The most worn pair (largest share of its limit) is always among them.
- From 85 % of the limit the heading turns to "<pair> har gjort sitt."
- A countdown for the most worn pair, "I den här takten behöver du nya skor om N dagar", only when the pair has the runner's own limit and the pace is steady: running in at least five of the last six weeks, weekly km varying by at most half the mean (standard deviation over mean), and at least 0.5 km a day. The pace is all running, not the pair's own: runs only carry a pair when the runner picked one ([manual shoes](fartlek-manual-shoes.md)).

**Only rules, no generated text.** Every heading is picked by a rule from the numbers, and a card that could only sound bad is left out.

**Where it lives.** `GET /api/wrapped?year=` ([`server/wrapped.ts`](../../apps/fartlek/src/server/wrapped.ts), built on the period statistics), the rules in [`shared/wrapped.ts`](../../apps/fartlek/src/shared/wrapped.ts), the page at `/wrapped` ([`pages/Wrapped.tsx`](../../apps/fartlek/src/client/pages/Wrapped.tsx)). It is reached by its address and from Settings, as "Starta Fartlek Wrapped" beside the start guide and the tour (and the admins' developer settings link): no menu entry and no "what's new" entry.

**On Home, for everyone (2026-12-18).** A card at the top of Home, "Ditt löparår {year} är klart", with "Öppna Wrapped" and "Dölj", for every runner with data from 1 December to 15 January (`wrappedSeason` in `shared/wrapped.ts`, `client/wrappedcard.tsx`). In January it offers last year's look-back: the link carries `?year=`, which the page passes on to the API. "Dölj" hides it for that year on that device (local storage). Still no menu entry and no "what's new" entry.

## Passed over

- **Separate story cards tapped through**: the first mock. The timeline won because the drawn route ties the cards together.
- **Shoes per run**: the countdown uses the runner's overall pace instead of each pair's, since runs carry no gear. Good enough while one pair does most of the running.
- **A runner at the route's tip** whose legs swapped with the scroll: tried for a day, then back to the plain dot, which reads better at that size.
- **Kudos, segments and places**, the rest of other apps' look-backs: Fartlek has no social side and keeps no map of where the runs went.
- **The same session over time, durability and VO2max cards**: left out to keep the story short.
- **Pain, sleep and weight**: never shown in a look-back.

## Open

- Whether to announce it in "what's new" (needs the owner's yes). The card on Home was settled on 2026-12-18 (above).
- Beta runners with only weeks of history: the calendar year, or "since you started".
- ~~Whether Garmin's gear service answers a personal API key.~~ Answered 2026-12-13: it does not. The first call, `userprofile-service/socialProfile`, is 404 with a personal key (the sync logs `shoes failed: … socialProfile failed (HTTP 404)`), so no gear comes from Garmin. Shoes are entered by hand instead, see [manual shoes](fartlek-manual-shoes.md); the card reads those together with pairs a connection syncs.
- intervals.icu's gear fields (`type`, `distance`, `retired`, the reminder distance's unit) are taken from its API docs, not a live account; reminder distances below 10 000 are read as km.
