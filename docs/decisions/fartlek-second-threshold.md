---
title: Fartlek adds a second quality session, undertröskel, with a ladder of its own
summary: From five run days and when all quality fits in 20 % of the week's km, a second session just under threshold ("undertröskel", about half-marathon pace) comes in; it climbs 6×5 → 4×8 → 3×12 → 5×8 min while the threshold session stays on 3×8, then the threshold session climbs on; a card on Utveckling and a line in the week suggestion say when it comes; a lighter week no longer resets the threshold ladder
type: decision
status: accepted
updated: 2026-12-02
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

- **Step 3**, a third session under threshold at higher volume: to be planned next.
- **More, shorter easy runs at high volume.** A simulated 80–110 km runner on six run days gets five runs, with easy runs of 17–25 km; at that volume there should be 6–7 runs or doubles.
- **Parked: "your limiter" from data.** A quiz-based app diagnoses a limiter (for example durability); Fartlek could diagnose it from data it already has (drift on long runs, the best-effort curve from short to long, volume) and let it pick undertröskel's rep lengths. A strong feature, waiting until the second session has been used.
