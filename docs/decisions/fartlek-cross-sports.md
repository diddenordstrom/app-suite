---
title: Fartlek's cross-training sessions name their sport, and every session type has an icon
summary: A planned cross session can be swim, bike, elliptical, row, ski, yoga or other; it is only a label and icon except yoga, which carries no load; plan and activity lists show a line icon in the type's colour instead of a dot
type: decision
status: accepted
updated: 2026-12-07
---

# Cross sports and session icons

*Partly superseded on 2026-12-07:* the block text, and with it "Block text reads and writes it" below, was removed. See [Fartlek drops the block text editor](fartlek-no-block-text.md). The rest stands.

Settled in a chat on 2026-12-06. The plan said "Alternativträning" for every cross session, even when the runner knew it would be a swim.

## A sport on cross sessions

- A cross session has an optional `sport`: `swim`, `bike`, `elliptical`, `row`, `ski`, `yoga` or `other` (`CROSS_SPORTS` in [shared/types.ts](../../apps/fartlek/src/shared/types.ts)). Null means none was chosen (and every session saved before this). Other workout types never have one.
- **Only a label and an icon.** The plan shows "Simning · 30:00" instead of "Alternativträning · 30:00". Load, the planner and the coach treat every sport as before: cross-training counts as "other" ([load of other sports](fartlek-load-other-sports.md)).
- **Except yoga, which counts nothing.** Yoga is recovery, not training load, so it should not lower form. A yoga, pilates or stretching activity is the "mobility" sport, 0 towards fitness and fatigue. A planned yoga session has no planned load, and mobility is left out of the weekly other-sports habit. The activity list shows no load badge on it. Passed over: a small factor such as walking's 0/0.3. The runner asked for none, and hot or power yoga is rare enough not to design for.
- **Matching follows the sport.** A planned swim takes a swim, the nearest day first. A session with no sport or "other" takes any non-run, non-gym activity except yoga, and yoga only ever fills a planned yoga session ([matching.ts](../../apps/fartlek/src/shared/matching.ts)).
- ~~**Block text reads and writes it**~~ *(block text removed 2026-12-07)*: `30min sim`, `45min yoga`, `cykel`. A line that names no sport (`annat`, `cross`) keeps the session's own, so the text round-trips. Writing a sport there can't clear one; the session dialog can.
- The planner's cross-training days (gym and cross days in [gym and cross days](fartlek-gym-cross-days.md)) still make plain cross sessions. The runner names the sport on the session.

## Icons per session type

A line icon in the type's colour replaces the coloured dot in the plan, the type chips and the activity list (on a soft tile there). The type is still written beside it, so colour is never the only signal. Lugnt: footprints, långpass: a winding route, tröskel: a gauge, intervaller: a bolt, lopp: a flag, gym: a dumbbell, vila: a moon. A cross session shows its sport (waves, bicycle, lotus …), and "other" or none a plus in a circle ([typeicon.tsx](../../apps/fartlek/src/client/typeicon.tsx)).

An activity takes the icon of the planned run it filled. A run that filled none is easy, or threshold when it is flagged as threshold. A gym activity is gym, and any other sport its own icon.
