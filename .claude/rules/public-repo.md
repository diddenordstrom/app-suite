# The repo is public

app-suite is public on GitHub (see [docs/decisions/open-source.md](../../docs/decisions/open-source.md); the licence is FSL, see [license-fsl.md](../../docs/decisions/license-fsl.md)). Everything committed, including `docs/`, test fixtures, demo data and commit messages, can be read by anyone.

- Keep sensitive and personal information out: health details (injuries, pain, medical history), names of the owner, friends or colleagues, email addresses, home or other real locations, personal races and results, and links to private chats or canvases.
- Write about the owner's needs in general terms: "a runner with a sensitive knee", not "the owner's right knee hurts". Rules for an app are fine; notes about a person are not.
- When a chat contains personal details, leave them in the chat. If a decision depends on them, write down the decision and the general reason only.

## Private notes

The backlog (what is left to build and in what order), strategy, money, hosting costs, beta plans and who takes part, competitor comparisons, user feedback and the owner's own needs go in the private notes repo `diddenordstrom/ai-brain` (folder `app-suite/`), not in `docs/`. See [docs/decisions/private-notes.md](../../docs/decisions/private-notes.md).

- When a task needs those notes, or settles something that belongs there, attach the repo with `add_repo` (owner `diddenordstrom`, repo `ai-brain`), clone it to `/home/user/ai-brain` and follow its `CLAUDE.md`.
- When unsure whether something is private, put it there.
- Never copy text from it into this repo, a commit message, a PR or an issue, and never link to it; write "kept in the private notes".
