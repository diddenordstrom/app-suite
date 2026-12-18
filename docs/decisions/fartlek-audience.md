---
title: Who Fartlek is for: runners with a half or a marathon who want the numbers
summary: Fartlek is built for runners signed up for a half marathon or a marathon who want to understand their training and plan their own weeks, ideally with a training background; not for people who have never run. What that means for features, copy and the UI work
type: decision
status: accepted
updated: 2026-12-18
---

# Who Fartlek is for

Settled in a chat on 2026-12-18, so that features and copy don't drift towards an app for everyone. The reasoning and the runners behind it are kept in the private notes.

## Decision

**Fartlek is for runners who have signed up for a half marathon or a marathon, want to understand the numbers behind their training and want to plan their own weeks without it being a chore.** Ideally they have a training background (running or another sport), so a threshold session or a long run isn't new to them.

- **A race in the calendar** gives the season a direction; [race blocks](fartlek-race-blocks.md) and the [peak line](fartlek-peak-line.md) are built around it.
- **Curious about the why.** The ⓘ texts, the [numbers](fartlek-numbers.md) and the reasons behind a session are the product, not decoration.
- **They plan themselves, or want to learn to.** Fartlek suggests and explains; the runner decides.
- **Motivated by progress they can see:** [best efforts](fartlek-best-efforts.md), [the same session over time](fartlek-same-session.md), the race prediction.
- **A watch** reaching Fartlek through intervals.icu or Garmin, with workouts [sent to the watch](fartlek-watch-push.md).

**Not for:** people who have never run (couch-to-5k, first-5k plans) or runners who only want to be told what to run and never look at why. Plain plan apps and the watch makers' free plans serve them better, and building for them pulls Fartlek away from explaining and planning.

The floor of the audience is a runner who is new to running *seriously*, not new to running: a few months in, around 30 km a week, a half marathon booked.

## What it means

- **Features:** prioritise what helps a runner with a race plan the weeks and understand the training. Things that only matter for someone starting from zero (walk/run programmes, habit streaks, first-5k plans) are out.
- **"New runner" in UI work means new to Fartlek, not new to running.** The bar is that someone with a race and a watch understands every tap. Jargon (rTSS, Build, belastning) is explained in one line, not removed: the numbers are the point.
- **Onboarding:** the [start wizard](fartlek-onboarding.md)'s *Nybörjare* level ([light mode](fartlek-light-mode.md)) stays as a floor for low volume, but is not the runner to design for.
- **Landing page and copy:** say who it is for, out loud ("for runners with a half or a marathon in the calendar who want to understand their training"). See [landing page](fartlek-landing-page.md).
