---
title: Fartlek muscle map: tags from an open dataset, weighted sets, 2D for everyday and 3D after the session
summary: Which muscles each gym exercise trains (free-exercise-db, public domain, plus a few of our own), how a session's sets are counted per muscle, where the 2D and 3D maps go, and the build order
type: decision
status: open
updated: 2026-12-21
---

# Fartlek muscle map

Asked for by the user on 2026-12-21, after a 3D mannequin was mocked: show which muscles a gym session trained, later as graphs and suggestions. Part of the [gym module](fartlek-gym-module.md).

## Where the tags come from

- **[free-exercise-db](https://github.com/yuhonas/free-exercise-db)** (public domain, the Unlicense): about 900 exercises with primary and secondary muscles. all but six of our exercises use its tags, kept in its own words with the entry's id in [`shared/gymmuscles.ts`](../../apps/fartlek/src/shared/gymmuscles.ts), so they can be checked against the source. Where there is no exact entry the nearest variant is used (single-leg press uses the leg press). Its images are not cleared for reuse and are not used.
- **Tagged by us**, since the source has no entry: Spanish squat, wall sit, step-down, tibialis raise, Copenhagen plank, side plank with leg lift.
- **Split by us:** the source has one shoulder and one abdominal group. Presses count as front (overhead: front and side), raises as side, rows, pulldowns, face pulls and reverse flys as rear; the Pallof press counts as obliques and abs.
- **Passed over:** wger (CC BY-SA, licence per entry: attribution and share-alike) as the source, though it is fine to check against.

## How sets are counted

- **Work sets only.** A set counts 1 for a main muscle and **0.5 for one that helps**. This "fractional" count had the strongest support in [a meta-regression on weekly sets and muscle growth](https://sportrxiv.org/index.php/server/preprint/view/460) (a preprint).
- **Holds and slow knee control count half again.** Our own simplification, in line with "heavy legs" leaving out holds. It undersells a hard hold such as the Copenhagen plank.
- **A fixed scale per session:** helped (above 0), some (from 2), a lot (from 6). Our own limits, chosen so two sessions can be compared. Shading relative to the session's most-worked muscle was passed over: a gentle session would look as hard as a heavy one. A week has [limits of its own](#the-week).
- **Calves count towards a gap only from calf exercises** (settled 2026-12-21). The source has them helping in squats, lunges and leg presses, and the map shows that, but a runner needs them trained on their own. The gaps already work this way, since they look at the movement pattern. When weekly suggestions come, calves may get a higher number of sets than other muscles. A source now exists: in [a study of 61 untrained young women over six weeks](https://pubmed.ncbi.nlm.nih.gov/38684187/), 12 sets a week grew the calves more than 6 (about 12 % against 7 %), with 9 in between and not clearly different from either. All groups grew, and the study says nothing about running.
- **Own exercises** follow the movement pattern the runner described, else the slot they were logged in. One that nobody described is reported as unknown, never guessed.

## One leg or two: variants (settled 2026-12-21)

- **If the weights don't compare, it is its own exercise**, so "last time", the next weight and the graph stay right. One-leg leg press, leg extension and leg curls (seated, lying) are therefore exercises of their own, linked to the two-leg one (`oneLegOf` in [`shared/gym.ts`](../../apps/fartlek/src/shared/gym.ts)).
- **The picker shows the pair as one row**, "Två ben" and "Ett ben", each with its own last time; swapping either offers the other first.
- **Passed over:** a variant field on every set (bench angle, grip, seated or standing). It would split history in ways nobody asked for; the exercise note carries such details to the next time.
- Sets on one leg count per leg, so 3 per leg is 3 sets. Volume in kg is then one leg's.

## Where the maps go

- **3D after the session**, on the done page: it shows what was actually done, and is the wow moment.
- **2D everywhere else**: small before a session, in the history and in the statistics. Drawn from the same model as the 3D, so groups and colours always match. The colours are tokens of their own (`--muscle-0` to `--muscle-3`): lavender to the warm effort colour, not the signature, which [means "now" and "you"](fartlek-colour-roles.md).
- **A Garmin gym activity with no logged sets gets no map**, since what it trained is unknown.

## The 3D body

- **What it is:** a MakeHuman body (CC0) of about 26,000 triangles, drawn with three.js. Everything is in [`client/body3d/`](../../apps/fartlek/src/client/body3d/body.ts): the mesh (`body.bin`), which muscle or head each point belongs to (`parts.webp`), and how far it bulges and where it turns into tendon (`relief.webp`).
- **2D until it is ready, and if it can't be.** The body and three.js are about 1.1 MB (roughly 0.65 MB once the script is compressed), so they load only on the done page, never in the app's offline cache. Offline, without WebGL or after a failed load, the 2D map stays and nothing is said about it. It draws only while something moves and it is on screen.
- **Turning:** a sideways drag turns it, up and down still scrolls the page; front, back and spin are buttons. Picking a muscle in the list turns the body to it. Reduced motion skips the sweep and the turning.
- **Fibres follow anatomy, muscle by muscle** ([`fibres.ts`](../../apps/fartlek/src/client/body3d/fibres.ts)). Front thigh, back thigh, calf and triceps are split into their heads. Checked against sources: the straight thigh muscle is feathered, the inner one gathers at the kneecap, the shoulder gathers on the outside of the upper arm, and the outer abdominal muscle runs down and forward. The angles, and how the heads of the calf and triceps lean, are common textbook knowledge we have not sourced; the middle shoulder's many small feathers are left out.
- **Attachments pale into tendon**, strand by strand: breastbone, the bands of the abdominals, knee, Achilles, spine. Placed by eye. Kept faint, and fainter still on a rested muscle, since the colour must still say how much was trained. `TENDON` in `body.ts` sets the strength (0 turns it off).
- **Heads share their muscle's colour:** the data doesn't tell the inner thigh head from the outer.

## The week

A card under Gym › Statistik, "Set per muskel och vecka": the 2D map coloured by the average week, a row per muscle with its weeks as small bars, and on a tap that muscle's weeks as a chart and the exercises behind them. Code: `muscleWeeks` in [`shared/gymmuscles.ts`](../../apps/fartlek/src/shared/gymmuscles.ts); the MCP tool `get_gym` returns the same numbers.

- **Limits: under 4, 4 to 10, 10 or more sets a week.** About 4 "fractional" sets is the lowest weekly dose the meta-regression above found to build muscle, with less gained per extra set after that. At least 10 is how [an earlier meta-analysis](https://pubmed.ncbi.nlm.nih.gov/27433992/) is usually summed up. We read both only as abstracts and summaries, not in full. They are about muscle growth, not strength or running.
- **An average of whole weeks, from the first with a session in the period.** Weeks off count, since they are part of how much one trains; the week going on doesn't, unless it is all there is. The charts show it.
- **No target line and no "too little".** Most runners land under 10 for most muscles, and that is fine. The card says what the numbers mean and leaves it there.
- **Running is not counted**, and the card says so: legs that run a lot can look rested here.

## Build order

1. Tags and counting (built 2026-12-21, no UI yet).
2. The 2D map in the history and on the done page (built 2026-12-21: [`musclemap.tsx`](../../apps/fartlek/src/client/musclemap.tsx), outlines traced from the 3D model in [`bodyart.ts`](../../apps/fartlek/src/client/bodyart.ts)).
3. The 3D map on the done page (built 2026-12-21, see [below](#the-3d-body)).
4. Weekly sets per muscle, with graphs (built 2026-12-21, see [the week](#the-week)).
5. Suggestions, as an extension of the gaps the gym tab already offers. **On hold** (settled 2026-12-21: not a priority now). When they come, they cover only the muscles that matter for running, as the gaps do today, not the whole body. Sessions generated from per-muscle recovery stay [passed over](fartlek-gym-module.md#open-questions).

## Three questions

1. **It teaches:** the map says how many sets each muscle got and, on a tap, which exercises they came from. The week adds what 4 and 10 sets mean.
2. **Ignoring it costs nothing:** a rested muscle is neutral, never shown as something missed.
3. **It works for a runner who never touches it:** it reads the sets already logged and asks for nothing. The week's card shows only when there are sets.

## Open questions

- The small map before a session.
- How running loads the muscles: the mock's numbers for a run are made up, and there is no model yet.
- The 3D body: there is only a male model.
- Not tried on a real phone yet: loading time, battery and how turning the body feels next to scrolling.
