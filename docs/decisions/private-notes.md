---
title: Strategy and business notes live in a private repo, not in docs/
summary: The public wiki keeps technical decisions that explain the code; strategy, money, hosting costs, beta plans, competitor comparisons and anything about people go to a separate private notes repo
type: decision
status: accepted
updated: 2026-12-14
---

# Strategy and business notes live in a private repo

Settled on 2026-12-14. When the repo went public, `docs/` stayed in it because its pages were about the apps, not the owner ([open source](open-source.md), superseded by [FSL](license-fsl.md)). Since then the wiki had picked up plans that are not meant for everyone: the beta, the business side, comparisons with competitors.

## Decision

- **`docs/` keeps technical decisions** that explain the code: engine rules, layouts, data formats, CI and deploy. They belong next to the code and are a plus for a portfolio project.
- **A private git repo holds the rest:** strategy and priorities, money and business, hosting and its costs, beta plans and who takes part, competitor comparisons, user feedback, the owner's own needs, and ideas not ready to be public. Sessions attach it when they need it; how is in `.claude/rules/public-repo.md`.
- **When unsure, the private repo.** Moving a page to the public wiki later is easy; taking it back out of git history is not.
- **The public wiki never links into the private notes** and never quotes them; it says "kept in the private notes".

## Passed over

- **Notion** (free for one person, with a Claude connector): slower and weaker search than grep, no link check, a 7-day page history on the free plan, and a fresh session finds less. A git repo works the way the wiki already does and can be opened as an Obsidian vault for reading and writing by hand.
- **A git submodule in this repo:** extra clone steps for nothing gained.
- **Rewriting history** to remove what was public before: nothing published so far needs it.

## Moved on 2026-12-14

The closed-beta plan, the business section of the [roadmap](fartlek-roadmap.md) and the comparison with intervals.icu and TrainingPeaks. Their old log entries stay, with the links taken out.
