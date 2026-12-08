---
title: Pil, a manual dart scorer with shared statistics per group
summary: Spec for the darts app: groups joined by code instead of login, tap-the-board input, X01 and Cricket rules, every dart stored, statistics for both games; mock first
type: decision
status: accepted
updated: 2026-12-07
---

# Pil: manual dart scoring

Electronic dartboards that score by themselves cost a lot, and scoring apps are full of accounts, ads and online play. Pil does what those boards do for an ordinary bristle board: one phone at the board, the darts entered by hand, and statistics for the group that plays together. It replaces the pen and paper.

The app is called **Pil** (`apps/pil`, `ghcr.io/<owner>/pil`, `pil.didrik.dev`), after the Swedish word for dart, in line with the suite's Swedish names ([app-names.md](app-names.md)).

## Process

The design is settled in a clickable mock first. Nothing is built until the mock is signed off. The mock covers four phone screens: start (join or create a group), the group's home, a match (setup, bull throw, play, leg won) and statistics.

## Groups instead of login

- **No sign-in.** Everything belongs to a **group** ("gäng"). Creating one gives it a name and a 5-character join code; a QR code and a link carry the same code.
- **The code is the key.** Anyone with it can play, record matches and see the group's statistics. That is fine for a group of friends, but the code is not secret. Changing the code is a later addition.
- The phone remembers the groups it has joined, so the code is typed once. A phone can belong to several groups.
- **One phone is enough to play a match.** Other phones are only needed to look at the statistics.
- Data is on the server (SQLite, like the other apps), so it survives a new phone and is the same on every phone. Keeping everything in the browser, as Brygga does, was passed over because statistics would be lost with the browser data and seen on one phone only.

## Players

- Players are **saved profiles in the group**, so statistics follow a person across matches. Setup picks players from the group in throwing order; new members can be added.
- **Guests** play along without a profile and are left out of the statistics.

## Match setup

- **Game:** 501, 301 or Cricket.
- **Out rule (X01):** single out (any dart reaching exactly zero), double out (last dart a double or the bull) or master out (a double, a treble or the bull).
- **Legs:** first to 1, 2, 3 or 5. The starting player rotates each leg.
- **Who starts:** the list's order, random, or a bull throw: each player throws one dart at the bull and the scorer taps the players closest first; the last one is filled in.

## Solo against your ghost

A player alone in 301/501 can play against their **ghost**: an opponent that throws like the player's own recent form, so practice has something to beat.

- Choices in setup when one saved player is picked: "Bara jag" (alone, darts per leg only), "Mot spöket" (the player's average and checkout rate over the last 30 days) or "Spöket i toppform" (their best month).
- The ghost plays a whole turn at once right after the player's turn: a score drawn around the average and, when a finish is on, a checkout with the player's chance at that range. Its turns are seeded by the turn's place in the match, so undo replays the same ghost turns.
- It shows as a player card with a dashed border ("Kastar på 54,9") and in the previous-turn line ("Förra: Spöket 53", or the route it went out on).
- Ghost matches are training and left out of every statistic. A match alone is practice too: it counts in averages but is neither a win nor a loss. The ghost's darts are not stored; every replay (client, stats, server) regenerates them from the match id and turn number.
- Guests have no statistics and so no ghost. Cricket has no ghost yet.

## Entering darts

Two input modes, switchable during a match:

- **Board (default):** a drawn dartboard. Tap where the dart sits, drag to correct, release to record. One touch per dart, so a turn is three quick taps after walking up to the board. While pressing, the segment under the finger lights up and a large label shows it ("T20 · 60"). A tap outside the double ring is a miss; there is also a Miss button for darts off the board.
  - **The board is not to scale.** On a real board the treble and double rings are 8 mm wide; at phone size that is about 1.5 mm, far too thin for a finger. Pil's rings are 3 to 4 times wider than real so they can be hit, and the board still reads as a dartboard.
  - The darts of the current turn are marked 1, 2, 3 on the board.
- **Keys:** Double and Treble toggles plus 1–20, 25, Bull and Miss. A single is one tap, a double or treble two. The toggle resets after each dart. In Cricket only 15–20 are shown.

**Every dart is stored** (segment, multiplier and, from the board, the tap position), not just turn totals. All statistics derive from the darts, including ones not thought of yet.

## Turn flow

- A turn ends by itself after three darts or on a bust. "Byt spelare" ends a turn early.
- **Undo** removes the last dart, across turn boundaries and also right after a leg is won.
- **X01 bust:** below zero, exactly 1 left with double or master out, or reaching zero with a dart the out rule does not allow. The turn's score is reverted.
- **Checkout suggestion:** with a finish possible in the darts left, the shortest route is shown, preferring treble 20 and common doubles (170 → T20 T20 Bull).
- **Cricket:** 15–20 and the bull, three marks to close each (a double counts two, the inner bull two marks of 25). Marks on a number you have closed score its value while any opponent has it open. You win with everything closed and at least as many points as everyone else.

## Match screen

- X01 shows a card per player: remaining score, 3-dart average, legs won. The current player's card is highlighted, and with three or more players the row scrolls so the current player stays centred.
- Cricket shows a table of marks (/, X, ⊗) per number and player, plus points; numbers closed by everyone are struck through, and the board dims numbers that do not count.
- Under the scoreboard: the turn's three darts, its total, the previous turn ("Förra: … 60 (T20, 20, 20)" or bust) and the checkout suggestion.
- A won leg opens a sheet with legs, average (or MPR) and best turn per player, then Nästa leg, or Revansch and Till gänget when the match is over. A finished match is saved to the group.

## Statistics

Per player, for a chosen period (30 days, 90 days, all) and game (301/501 or Cricket, a switch on the page). The two games are kept apart because their numbers do not compare.

**301 / 501:**

- 3-dart average, and the average of the first nine darts.
- Wins and losses.
- Darts per won leg (average and best leg).
- Checkout percentage (doubles hit over attempts) and highest checkout.
- Number of 180s, 140+ and 100+.
- Favourite double and its hit rate.
- A line chart of average per match over time.

**Cricket:**

- Marks per round (MPR): marks on 15–20 and the bull per round of three darts (a treble is three marks, the inner bull two). Also the MPR of the first three rounds.
- Wins and losses.
- Rounds per won leg (average and best leg).
- Points per leg, scored on numbers the player closed first.
- Rounds with 5, 7 and 9 marks.
- Favourite number (most marks) and its share of all marks.
- A line chart of MPR per match over time.

**Both:** the chart has the group's figure for the same game and period as a dashed reference line, a trend against the first half of the period, and tapping shows that match. Below it come head to head against each opponent and the player's latest matches in that game.

The group's home shows a top list (average over 30 days, wins–losses) and the latest matches.

## Getting better (tips)

A "Bli bättre" page, reached from the group's home, with two kinds of content.

**Technique, drawn.** Short looping line drawings (thin strokes, no fills) that show how, step by step, with the current step highlighted in a list beside them. First the grip: two, three (default, the most common) or four fingers, with the thumb under the centre of gravity and a light hold. Stance and the throw (elbow still, forearm back, release, follow through) come next.

- They are **animated SVG** in the app's own components, not GIFs or video: sharp at any size, a few kilobytes, drawn in the text colour so light and dark both work, and still under "reduce motion". Lottie was passed over because it needs an animation tool.
- The style is a line icon: one continuous outline per part of the hand (back and index, thumb, middle finger), with knuckle creases and nails, drawn on stroke by stroke; contact points and the dart's centre of gravity in the signature colour. Thick outlined capsules for fingers were tried and read as sausages.
- The throw, from the side: aim (eye, dart and target in line, elbow still), take the forearm back, release on the way up, and **follow through** until the hand points at the target. Stopping the arm at the release pushes the dart and widens the spread; that is the main lesson of the drawing.

**Patterns from your own darts.** Because every dart is stored, the app can tell a player what they do, not just how they score. Each tip is a short card with the numbers behind it and one thing to try:

- **Spread around the target.** With more than 170 left nearly everyone aims at treble 20, so darts thrown then show a left or right pull (for example 1 taking 27 % against 5's 18 %). Aim is otherwise unknown; on checkout darts the suggested route gives it.
- **Doubles:** hit rate per double, and which leave to set up ("leave 32 rather than 40").
- **Dart by dart:** a weaker third dart, a slower start in the first rounds, and so on.

Tips need enough darts behind them and show the period they are based on.

## Look

Skymning like the rest of the suite, with a brass-gold signature (the colour of a dart barrel), Nunito, light and dark. The board itself keeps a dartboard's colours in both modes.

## Open questions

- Whether to add a demo mode with a made-up group, like the other apps with data.
- Changing or revoking a group's code.
- A ghost for Cricket (throwing at the player's MPR), and whether ghost matches count in the statistics or show apart as practice.
