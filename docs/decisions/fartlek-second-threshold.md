---
title: Fartlek adds a second and a third quality session, undertröskel, each with a ladder of its own
summary: From five run days and 20 % of the week's km a second session just under threshold ("undertröskel", about half-marathon pace) climbs 6×5 → 4×8 → 3×12 → 5×8 min while threshold stays on 3×8; from six run days and 25 % a third, short undertröskel reps (10×3 → 12×3 → 8×4 → 10×4), may sit the day before an all-easy long run; easy runs stay under 75 minutes; a card on Utveckling and a line in the week suggestion say when each comes; a lighter week no longer resets the threshold ladder
type: decision
status: accepted
updated: 2026-12-18
---

# A second quality session: undertröskel

Settled in a chat on 2026-12-02 and built the same day. It builds the item "a second threshold session, just under threshold" that [form window](fartlek-form-window.md) confirmed on 2026-12-01, and changes what it looked like (minutes instead of km, a ladder instead of a rotation). The question behind it: from what level does a runner train more threshold, and how hard can they train without breaking down?

## Decided

1. **When:** five or more run days (`NEXT.secondMinDays`), and all the quality work, the threshold reps and the undertröskel reps, at most **20 % of the week's run km** (`NEXT.qualityMaxTwo`; one session alone keeps 15 %). At a threshold of 4:45/km the first pair (3×8 + 6×5) fits from about 56 km a week (`secondFromKm`). Only in build weeks outside the race phase; lighter weeks, race weeks and the race phase (which has its own race-pace session) keep one.
2. **What:** "undertröskel", a step target of its own (`{ kind: "sub" }`, written `@undertröskel`): 96 % of threshold speed (`SUB_SHARE`, about half-marathon pace, the same HMP the race phase uses), judged on pace ± 10 s/km, HR a little under threshold HR. Reps in minutes, so the session is as long for a slow runner as for a fast one, like the threshold ladder.
3. **Progression, one thing at a time:** undertröskel has its own ladder, 6×5 → 4×8 → 3×12 → 5×8 min (1 min jog, 1.5 between the 12s; `NEXT.subLadder`): longer reps, never faster. While it climbs, the threshold session stays on its first rung (3×8). From undertröskel's last rung the threshold session climbs its ladder again (3×10, 3×12 …). Over the 20 % the threshold session steps down first, then undertröskel. A rung counts as climbed only when the week got it (`twoQuality`, `subRungBefore`). In a block, a week that held the threshold session on 3×8 makes the ladder go on from 3×10 afterwards.
4. **Placement:** with two or more quality sessions the week picks the set of days with the widest smallest gap between all hard days (tue/thu/sun rather than wed and then the day after the long run), fewer days after gym on a tie. One session is placed as before.
5. **Gym has no rule of its own.** It already counts in fitness and fatigue ([load from other sports](fartlek-load-other-sports.md)), so a heavy week loses the second session through the form guard; gym is a complement to the running.
6. **Shown:** a card "Kvalitetspass i veckan" under "Tränar jag lagom?" on Utveckling (`server/quality.ts`, `client/qualitycard.tsx`): one session, the sentence "Ett andra tröskelpass, undertröskel, föreslås när du når N km i veckan och har 5 löpdagar", meters for the *planned* week's km and the run days, and when a plan to an A race exists, the week it reaches N km. With two: undertröskel's previous, current and next rung, its pace and the quality share against 20 %. The week suggestion's "Varför" gets one line saying the same. No level labels on the runner ("nybörjare", "elit"): the card describes the week, not the person.
7. **Bug fixed:** the threshold ladder started over at 3×8 after every lighter week, because the next rung was read from the last session (the lighter week's 3×6). Sessions with less time at threshold than the first rung (3×6, the race week's 4×3, a small week's) and undertröskel sessions no longer move the ladder (`rungBefore`).

## Step 3: a third session (built 2026-12-02)

Planned and built in the same chat, right after the second session.

1. **What:** short undertröskel reps with a ladder of their own, 10×3 → 12×3 → 8×4 → 10×4 min with 1 min jog (`NEXT.shortLadder`). The "Norwegian singles" week has medium (5–6 min), long (10 min) and short (3 min) reps under threshold; the first two were already there.
2. **When:** six run days (`NEXT.thirdMinDays`) and all three sessions within **25 %** of the week's km (`NEXT.qualityMaxThree`). The runner chose 25 % over 20 %: the Norwegian amateur model runs at 20–25 % under threshold, from experience rather than studies. Because the second session never steps down to make room, step 3 in practice comes in with it on 5×8: about 77 km a week at a threshold of 4:45/km (`thirdFromKm`). Two sessions keep 20 %, one keeps 15 %.
3. **Progression:** the second session climbs first, then the short reps, then the threshold session; one still climbing holds the ones after it on their first rung (`threeQuality`). Over the cap the threshold session steps down first, then the short reps. **The second session never steps down for the third:** a week that can't hold all three at its rung keeps two. Short and long undertröskel sessions are told apart by rep length (`NEXT.shortRepMaxMin`, 4 min), so each ladder reads its own history (`shortRungBefore`).
4. **Placement:** with three sessions an undertröskel session may be the **day before** the long run (not the day after), and the long run is then all easy (no faster finish in a week with undertröskel). The threshold session stays away from the long run. Six run days with gym on Wednesday give tue threshold, thu undertröskel, sat short reps, sun long. The week's "two hard days in a row" warning leaves that pair out.
5. **Easy runs under 75 minutes** (`NEXT.easyMaxMin`, 15 km without an easy pace): what the easy runs can't carry is the week's shortfall, and the run-day advice offers another day or doubles. Found on the simulator: a runner on five runs at 80–110 km got easy runs of 17–25 km. That runner now stops near 80 km until a day is added; a runner at the volumes this plan reaches below that sees no change.
6. **Shown:** with two sessions the card adds "Ett tredje pass … föreslås när du når N km i veckan och har 6 löpdagar", the run days and the forecast; with three it shows both undertröskel ladders and the share against 25 %. The week suggestion's line says the same.
7. **Not changed:** the race phase (its race-pace sessions and the threshold session from 60 km); no double threshold days.

## Why

- The intensity distribution research measures a share, not a session count: about 80 % easy works best for recreational runners too (Stöggl & Sperlich 2014, Muñoz et al. 2014). No study compares "20 %" with a fixed km gate; the share follows the runner's threshold pace and is still shown in km.
- Sub-threshold reps tire less than reps at threshold, which is how the Norwegian amateur model fits more of them in. A second session at threshold on top of a long run and gym is what breaks a 40 km runner.
- Minutes rather than the km reps agreed first (6×1, 5×2, 3×3 km): a 3 km rep takes 12 minutes for one runner and 16 for another.
- Injury risk follows single sessions far over the longest run of 30 days (Frandsen 2025), not the number of hard sessions; that rule stays as it is.

## Passed over

- **A rotation of rep lengths** (the first version): the threshold session stepped back to make room and undertröskel never climbed, so the step to two sessions read as going backwards.
- **The threshold session at the top of its ladder before the second comes in:** 4×10 plus the first undertröskel rung needs about 72 km a week, out of reach for most runners in a season.
- **A fixed km gate** (55 km): easier to say, but not what the research measures.

## Rough levels (for later steps)

From plans and experience rather than controlled studies: one quality session and the long run up to about 55 km a week; two quality sessions (this page) at about 55–80 km on 5–6 days; three sessions under threshold plus the long run ("Norwegian singles") at about 70–100 km on 6–7 days; double threshold days from about 110 km with doubles. Weekly volume and training pace are what best predict marathon time in recreational runners (Tanda 2011), so the quality sessions follow the volume, not the other way round.

## Open

- **Step 4, double threshold days** (from about 110 km with doubles): not planned.
- Whether 25 % holds up once real weeks have run on it, and whether 75 minutes is the right cap for easy runs at 100 km and more (Pfitzinger's general aerobic runs are 13–16 km, with one medium-long run of 18–24 km a week that this cap doesn't allow yet).
- **Parked: "your limiter" from data.** A quiz-based app diagnoses a limiter (for example durability); Fartlek could diagnose it from data it already has (drift on long runs, the best-effort curve from short to long, volume) and let it pick undertröskel's rep lengths. A strong feature, waiting until the second session has been used.

**Counted by load since 2026-12-13.** The undertröskel reps now count in the quality budget by their load (0.96² of threshold, not 0.96), and the shares follow the sessions' intensity classes for every training style, so two sessions fit from 55 km a week and three from 75 at 4:45/km (were 56 and 77). See [training styles](fartlek-training-styles.md), step 9.

**Two gaps closed (2026-12-18).** Found when a runner's block climbed 3×8 → 3×10 → 3×12 at about 24 km a week:

- **No threshold pace, no climbing.** The budget is counted in km at threshold pace, so without a pace `withinQuality` let the ladder climb a rung a week unchecked. It now holds on the first rung (3×8) until a pace exists; a block planned before the pace was set is put right by "Räkna om resten".
- **The fix after a missed session follows the budget too.** Idag's fix for a threshold session ahead of the ladder (`keyFixes`) went to the rung after the last one run, whatever the week held. It now goes no higher than the week's planned km hold (`fitRung`, the same fit as the engine's), and to 3×8 without a pace. It still only fixes a session ahead of the ladder; a session the engine planned is left to "Räkna om resten".
