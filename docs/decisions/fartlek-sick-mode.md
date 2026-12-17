---
title: "Fartlek: a sick mode and a minimum week, so a missed week doesn't feel like failing"
summary: Planned, not built. A "Jag är sjuk" button any day asks how ill the runner is (above or below the neck), recommends rest or walks, re-plans the race at once and says honestly what the week costs; every week gets a low floor that counts as done, and a walk may stand in for a zone 2 run as done but not as load; a followed plan is still celebrated, a miss is shown neutral
type: decision
status: accepted
updated: 2026-12-17
---

# Fartlek: a sick mode and a minimum week

Settled in a chat on 2026-12-17. Not built yet; this page is the brief.

## Why

Runners who like following a plan as it is laid out tend to stop opening the app when they get ill: the week shows as struck sessions, a coral band and a falling form curve, so the app reads as a list of what they failed to do. Fartlek's idea is the opposite, the big picture over session by session, and getting out and moving at all is what matters. The engine already forgives (the [Monday check-in](fartlek-adaptive-engine.md) asks why, "sjuk" pauses and repeats the week, km are never made up), but what the app shows still punishes. The aim: a runner who is ill or away still wants to open the app, and coming back is easy.

## Decided

### Celebrate what was done, keep misses neutral

The green tick for a session run as planned stays: the reward of having followed the plan is real motivation and is not taken away. What changes is the other side: a missed session is not struck through or shown in red or coral. Reward without punishment. Red stays for things that need action, such as pain. Words follow: "vilade" or "pausad vecka" rather than "missad" where a reason is known.

*Passed over:* showing the plan only forward and only what was done backward. It would remove the miss, but also the satisfaction of seeing a plan kept.

### A minimum week

Every week has a floor beside the full plan, low enough to reach in a messy week, that marks the week as done. The floor is what keeps fitness, not what builds it: research on reduced training finds fitness held for months on about a third of the volume as long as some intensity stays, and a week of full rest costs very little. So the floor for a healthy, busy week is short, with one short quality session in it; the floor when ill is rest (below).

**A walk may stand in for a zone 2 run.** It counts as done (the week's tick, the habit), not as training load: it does not feed the long-run ladder, the weekly km, fitness or form, so the plan doesn't grow on km that weren't run. Two separate things: "you kept at it" and "this built fitness".

### "Jag är sjuk", any day

A button on Home any day, not only Monday's check-in (which keeps "sjuk" as a reason). It asks how ill, by the above-the-neck rule:

| Level | Examples | Recommendation |
|---|---|---|
| Above the neck | runny nose, blocked nose, mild sore throat | Walks in place of zone 2 runs, skip the key sessions until feeling well. |
| Below the neck, whole body | fever, aches, chills, chest cough, a heavy cold | Rest completely until a couple of days after the fever is gone. Say clearly why: training with a fever can, rarely, inflame the heart muscle and leave lasting damage. |

While sick mode is on, the plan and form numbers step back, and pushes ([morning](fartlek-morning-push.md), [post-run](fartlek-post-run-push.md)) are silent. On the way back, the first week follows the existing re-entry (70 %, see [real life in the matrix](fartlek-edge-life.md)), and the first run back is celebrated as that, not measured against the plan.

### Re-plan at once, and say honestly what it costs

Pausing re-plans the race road straight away, with one tap to accept, and says what changed: *"Du har inget att ta igen. Toppveckan blir 52 km i stället för 56 och du når fortfarande loppet."* Two rules:

- **Computed, never a fixed line.** "Det påverkar inte ditt mål" is shown only when the re-plan shows it. A week far from the race usually costs nothing; three weeks before a marathon it does, and the text says so. Honest forward, kind backward.
- **Nothing is caught up.** As already decided ([adaptive engine](fartlek-adaptive-engine.md), [race plan skeleton](fartlek-race-plan-skeleton.md)): after illness km are never made up. The comfort is "nothing to catch up", not "you can train it back".

A line on fitness may say that a week of rest barely touches it. Keep it to one week: after about three weeks of full stop trained runners lose several percent of VO2max, and much of the first drop is blood plasma, which returns within days of training again.

## Open

- **The form curve over-punishes a break.** The 42-day fitness falls about 30 % in two weeks, far more than real fitness does ([real life in the matrix](fartlek-edge-life.md)), so a sick week looks like a collapse on the chart. Fix the model, or show the drop differently during and after sick mode.
- **The floor's size.** How low, per runner, and whether it is a number of minutes or sessions.
- **Sources to check before any of this becomes app text.** Cited from memory in the chat, not yet looked up: Wesslén et al. 1996 (European Heart Journal; sudden cardiac deaths among young Swedish orienteers, 1979–1992, linked to myocarditis after infection); ESC guidelines on sports cardiology (Pelliccia et al., 2021); Eichner 1993 (the above-the-neck rule) and Weidner et al. 1998 (light exercise with a head cold); Coyle et al. 1984 and Mujika & Padilla 2000 (detraining); Hickson et al. (maintaining fitness on reduced training). Verify years and figures first.
