---
title: Pil, a manual dart scorer with shared statistics per group
summary: Decisions behind the darts app: groups joined by code instead of login, tap-the-board input, X01 and Cricket rules, every dart stored and replayed, statistics for both games, training, ghost and tips
type: decision
status: accepted
updated: 2026-12-08
---

# Pil: manual dart scoring

Electronic dartboards that score by themselves cost a lot, and scoring apps are full of accounts, ads and online play. Pil does what those boards do for an ordinary bristle board: one phone at the board, the darts entered by hand, and statistics for the group that plays together. It replaces the pen and paper.

The app is called **Pil** (`apps/pil`, `ghcr.io/<owner>/pil`, `pil.didrik.dev`), after the Swedish word for dart, in line with the suite's Swedish names ([app-names.md](app-names.md)).

## Process

The design was settled in a clickable mock first, and the app was built from it. The mock covered four phone screens: start (join or create a group), the group's home, a match (setup, bull throw, play, leg won) and statistics. Training, the ghost and the tips came later; see the sections below.

## Groups instead of login

- **No sign-in for playing.** Everything belongs to a **group** ("gäng"). Creating one gives it a name and a 5-character join code; a QR code and a link carry the same code.
- **The code is the key.** Anyone with it can play, record matches and see the group's statistics. That is fine for a group of friends, but the code is not secret. Changing the code is a later addition.
- **Only admins sign in.** Creating a group needs an account: the standard sign-in of the suite, with admins being the members of the Pocket ID group `admin` (`ADMIN_GROUP`), the same mechanism as Fartlek; groups are read at sign-in. This stops strangers from filling the database with groups. Joining, playing and changing a group's code stay open to anyone with the code. Admins get an overview of all groups (members, matches, last activity) and can rename a group, give it a new code or delete it with everything in it. In the demo the demo user is an admin of the visitor's own throwaway database.
- The phone remembers the groups it has joined, so the code is typed once. A phone can belong to several groups.
- **One phone is enough to play a match**, and more can join it: see "Several phones on one match".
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

A player alone can play against their **ghost**: an opponent that throws like the player's own recent form, so practice has something to beat.

- Choices in setup when one saved player is picked: "Bara jag" (alone, darts per leg only), "Mot spöket" (the player's average and checkout rate over the last 30 days) or "Spöket i toppform" (their best month).
- The ghost plays a whole turn at once right after the player's turn: a score drawn around the average and, when a finish is on, a checkout with the player's chance at that range. Its turns are seeded by the turn's place in the match, so undo replays the same ghost turns.
- It shows as a player card with a dashed border ("Kastar på 54,9") and in the previous-turn line ("Förra: Spöket 53", or the route it went out on).
- Ghost matches are training and left out of every statistic. A match alone is practice too: it counts in averages but is neither a win nor a loss. The ghost's darts are not stored; every replay (client, stats, server) regenerates them from the match id and the ghost's turn index.
- Guests have no statistics and so no ghost.
- **Cricket:** the same choices, with the player's MPR over the last 30 days or their best month (at least 3 finished Cricket matches). The ghost throws three darts one at a time: at a number it has closed and the opponent has open while it is behind or level on points, otherwise at the highest number it has not closed (20 to 15, then the bull), with everything closed at whatever scores. A dart hits with chance (MPR / 3) / 1.45, clamped to 5-95 % (1.45 is the mean marks of a hit): single 70 %, double 15 %, treble 15 % (bull: outer 80 %, inner 20 %). A miss lands as a single on a neighbouring board number, so it sometimes still marks another target; a missed bull lands on a random number. It stops when a dart wins the leg. The column is dashed with "Kastar på 2,4 MPR". Ghosts stored without a `game` are X01 ghosts.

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
- **Checkout suggestion:** with a finish possible in the darts left, the shortest route is shown, preferring treble 20 and common doubles (170 → T20 T20 Bull). With single out no double is needed, so the route prefers plain singles, the widest targets (37 → 17 20, not 1 D18); fewest darts still comes first, so 40 is D20. A double that matches the score finishes in single out too: D3 on 6 left wins the leg.
- **Cricket:** 15–20 and the bull, three marks to close each (a double counts two, the inner bull two marks of 25). Marks on a number you have closed score its value while any opponent has it open. You win with everything closed and at least as many points as everyone else.

## Match screen

- X01 shows a card per player: remaining score, 3-dart average, legs won. The current player's card is highlighted, and with three or more players the row scrolls so the current player stays centred.
- Cricket shows a table of marks (/, X, ⊗) per number and player, plus points; numbers closed by everyone are struck through, and the board dims numbers that do not count.
- Under the scoreboard: the turn's three darts, its total, the previous turn ("Förra: … 60 (T20, 20, 20)" or bust) and the checkout suggestion.
- **Landscape:** the scoreboard, the turn and the buttons move to a side column and the board takes the full height beside it. Upright, everything stays in one column.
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

**Definitions** (`apps/pil/src/shared/stats-x01.ts`, `stats-cricket.ts`):

- **Checkout attempt:** a dart thrown when the player's remaining score could be finished with that one dart. Only those darts count, so a dart at a finish that cannot be reached with one dart is not an attempt.
- **Highest checkout:** the remaining score at the start of the winning turn, not the points thrown in it.
- **5, 7 and 9 marks (Cricket):** rounds counted as "at least". A 9-mark round counts in all three.

## Getting better (tips)

A "Bli bättre" page, reached from the group's home, with two kinds of content.

**Technique, drawn.** Short line drawings (thin strokes, no fills) that show how, step by step, with the current step highlighted in a list beside them. First the grip: two, three (default, the most common) or four fingers, with the thumb under the centre of gravity and a light hold. Stance and the throw (elbow still, forearm back, release, follow through) come next.

- They are **SVG** in the app's own components, not GIFs or video: sharp at any size, a few kilobytes, drawn in the text colour so light and dark both work. The drawings are static for now; the animation comes later, under "reduce motion", and Lottie was passed over because it needs an animation tool.
- The style is a line icon: one continuous outline per part of the hand (back and index, thumb, middle finger), with knuckle creases and nails, drawn on stroke by stroke; contact points and the dart's centre of gravity in the signature colour. Thick outlined capsules for fingers were tried and read as sausages.
- The throw, from the side: aim (eye, dart and target in line, elbow still), take the forearm back, release on the way up, and **follow through** until the hand points at the target. Stopping the arm at the release pushes the dart and widens the spread; that is the main lesson of the drawing.

**Patterns from your own darts.** Because every dart is stored, the app can tell a player what they do, not just how they score. Each tip is a short card with the numbers behind it and one thing to try:

- **Spread around the target.** With more than 170 left nearly everyone aims at treble 20, so darts thrown then show a left or right pull (for example 1 taking 27 % against 5's 18 %). Aim is otherwise unknown; on checkout darts the suggested route gives it.
- **Doubles:** hit rate per double, and which leave to set up ("leave 32 rather than 40").
- **Dart by dart:** a weaker third dart, a slower start in the first rounds, and so on.

Tips need enough darts behind them and show the period they are based on. The thresholds are the exported constants in `apps/pil/src/shared/tips.ts`: 60 darts for the spread tip, 20 attempts at doubles with at least 5 per double before one is named best or worst, and 20 complete turns in each group compared. A pull is named at a gap of 5 share points between 1 and 5; "aim at T20" applies above 170 left; a weak dart is 10 points below the best.

## Data and sync

- A match is stored as its **event list**: darts and "Byt spelare" (`endTurn`). State, undo, statistics and the winner are all derived by replaying that list, so nothing stored can disagree with the darts. Undo drops the last event.
- The **server replays** every saved match and training session to validate it. It derives the winner and the finish time itself and does not take them from the client.
- **Ids are made on the phone** (`crypto.randomUUID`), so saving is an idempotent upsert by id: sending the same match twice changes nothing. This is what an offline queue will need. The queue itself is not built yet.
- The active match lives in localStorage and syncs after changes: debounced while darts go in, immediately when a turn ends. A failed save retries at the next change or when the browser is back online.
- **Gang codes** use 31 characters that cannot be misread (no 0/O, 1/I or L). Lookups of unknown codes are rate-limited per IP (20 in 10 minutes), so codes cannot be guessed at scale.

## Several phones on one match

One phone was meant to be enough, but at the board it is handier when whoever stands closest can score. So anyone in the gang can join a running match from their own phone, follow it live and enter darts too.

- **Joining:** the gang's home lists matches started on other phones that are unfinished and changed in the last 6 hours ("Pågår nu", with Anslut). Ghost matches are left out, as one player's practice. Joining makes the match this phone's active match.
- **Live updates:** each phone on the match screen follows it over Server-Sent Events (`GET …/matches/:id/live`), the way Kvitt and Etapp push changes: the match on connect and after every change, the number of phones following ("2 telefoner" under the title) and `deleted` when the match is cancelled. With more than one phone following, every dart is saved at once instead of after a pause.
- **Two phones at the same moment:** every match has a revision (`rev`) that goes up with each change, and a save carries the revision it is based on (`baseRev`). A save based on an older one is refused with 409 and the current match, which the phone then shows with "En annan telefon registrerade samtidigt. Kolla pilarna." The other phone's darts win and this phone's are dropped. Merging both was passed over: two friends scoring the same dart would count it twice. Repeating a save that is already stored is never a conflict, and a save without `baseRev` (an older client) still overwrites.
- The bus is in memory in the one server process, as in Kvitt, so no broker is needed.
- **Who is on a phone:** a phone asks "Vem är du?" once per gang, the first time a match opens on it (not in ghost matches): pick a player, add a new one, or skip for a shared scoring phone. The answer stays on the phone (`pil.me.<code>`) and can be changed on the gang's home ("Den här telefonen: … · Byt"). The phone gives it when it follows a match (`?player=`), and the server sends which players are following; their cards get a small green phone by the name. It is a label, not a sign-in: anyone with the code can claim to be anyone, which is fine for a mark on a card.

## Training

Practice modes sit beside matches. Each is a replay of a stored event list, like a match, with its own rules (`apps/pil/src/shared/training.ts`):

- **Runt klockan** (around the clock): the single, double or treble ring, in order 1–20 and then the bull. A hit moves on. The score is darts used, and fewer is better.
- **Bob's 27:** starts at 27. Round n aims at D n for n = 1–20, then the inner bull, with three darts each. A hit adds 2 × n (the bull 50); a round without a hit takes the same away. Zero or below ends the session. The maximum is 1437. Higher is better.
- **Utgångsträning** (checkout): 10 attempts, always double out. The range is 41–100, 61–121 or 2–170, or one fixed number that must be a valid finish. Each attempt has 3 or 9 darts. Targets come from the session id, never bogey numbers and never the same number twice in a row. A bust resets to the score at the start of that round and loses the rest of the round. With 9 darts the attempt goes on into the next round of 3. "Hoppa över" gives up an attempt. The score is successes.

Decisions behind this:

- **Personal bests are kept per mode and option:** the ring for Runt klockan, the range and darts per attempt for checkout. A 2–170 score must not compete with 41–100.
- **Training stays apart from match statistics.** It has its own summary, and the match figures are not changed by it.
- **Unfinished sessions never count** toward a best or a summary, so an abandoned session is not kept as a result.

## Look

Skymning like the rest of the suite, with a raspberry signature, Nunito, light and dark. Brass was the first choice, but it read as brown and sat too close to Etapp's orange. Raspberry is free in the suite. The board itself keeps a dartboard's colours in both modes, and its highlight stays gold, which reads best on red and green.

## Demo

`pil.<domain>/demo` follows [demo mode](demo-mode.md): a throwaway SQLite file per visitor via `createDemo`, with the cookie set and the visitor sent to `/g/DARTS` (`landing` in the kit). Pil has no users, so the demo is the gang itself: "Torsdagsgänget" with four players, about 25 finished matches over 60 days (501, 301, Cricket, two against the ghost, a few guests) and eight training sessions. The events come from a seeded simulation that reuses the ghost's dart generator, and go in through the API's own handlers, so every match replays; the same moment gives the same demo. One player pulls darts to the 1 so "Bli bättre" has a tip to show. The client learns it is a demo from `/api/health`, shows `DemoBanner`, does not add the gang to the remembered list, and cannot change its code. Nothing in Pil leaves the database file, so nothing else is turned off. The code is `DARTS` because the code alphabet has no O.

## Open questions

- **Changing or revoking a group's code.**
- **Offline queue:** ids and upserts are ready, the queue that holds saves until there is a connection is not built.
- **Animations** for the drawings in "Getting better". They are static for now.

Settled since the first draft: ghost matches are kept out of the statistics and count as practice, shown apart (see "Solo against your ghost").
