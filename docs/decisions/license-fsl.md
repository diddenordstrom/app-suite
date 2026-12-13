---
title: The whole repo is under FSL-1.1-MIT, not MIT
summary: Why the licence changed from MIT to the Functional Source License (no competing hosted copies, money kept possible), what it means for wording like "open source", and what stays MIT
type: decision
status: accepted
updated: 2026-12-13
---

# The whole repo is under FSL-1.1-MIT, not MIT

## Decision

- Root `LICENSE` and `apps/garden/LICENSE` are the **Functional Source License, Version 1.1, MIT Future License** (FSL-1.1-MIT). Everyone may read, run, change and self-host the code; nobody may offer it as a competing product or service. Each version turns into plain MIT two years after it is released.
- Applies to the whole monorepo, shared packages included. Nobody else has contributed code, so no one's consent was needed. [CONTRIBUTING.md](../../CONTRIBUTING.md) says contributions come in under the same licence.
- This replaces the licence part of [open-source](open-source.md). What was scrubbed, docs/ in the repo and the "everything is public" rule still hold.

## Reasons

- MIT lets anyone start a competing hosted copy and keep the money. The plan is to earn on donations and possibly a hosted freemium version, see [fartlek-roadmap](fartlek-roadmap.md).
- FSL protects exactly that and nothing else: personal use, self-hosting, learning and changes stay free, and the two-year switch to MIT is a promise to the community.
- Passed over: AGPL (keeps the code open but still lets others sell hosting), PolyForm Noncommercial (also bans non-profit and internal use, no automatic opening), BSL (a custom list of what is forbidden).

## What this means from now on

- FSL is *source available*, not open source in the OSI sense. Public copy says "source code you can read", never "open source" or "MIT".
- Code that was already public under MIT stays MIT for whoever copied it before 2026-12-13; the change covers new versions.
- Owning all the code is what keeps dual licensing and a paid tier possible. Outside contributions should keep that in mind (a contributor agreement if it ever comes up).
