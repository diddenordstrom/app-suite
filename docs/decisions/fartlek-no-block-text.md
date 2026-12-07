---
title: Fartlek drops the block text editor
summary: Blocks are no longer written, edited or shown as text; Skapa block is the only way to make and change one, and the text editor's coach, its tips and the per-block other-sports habit went with it
type: decision
status: accepted
updated: 2026-12-07
---

# Fartlek drops the block text editor

Settled by the owner on 2026-12-07. Replaces the text round-trip in [runplan training blocks](runplan-training-blocks.md) and the [block coach](fartlek-block-coach.md).

## Decision

- **No block text.** "Nytt block som text" (⋯ on Plan), "Redigera som text" (Blockinställningar) and "Visa som blocktext" (the week and block suggestions) are gone, and so are the routes behind them (`GET /blocks/text`, `POST /blocks/preview`, `POST /blocks`, `PUT /blocks/:id/text`), the block-text grammar (`shared/parser.ts`, `shared/blocktext.ts`) and the coach (`project`, `suggest` and the tips in `shared/coach.ts`).
- **[Skapa block](fartlek-skapa-block.md) makes and changes blocks**: "Låt coachen föreslå" or "Bygg själv" for a new one, "Ändra block" and "Räkna om resten" for one that exists. Blockinställningar keep name, kind, start, length (pushing the next block on when it runs into it) and delete.
- **`shared/coach.ts` keeps only the engine's limits**: `COACH` (form bands, km ramp and growth, marathon growth, race-day form window, the other-sports intensity and history window), `crossLoadPerDay` and `itemLoad`.
- **Other sports are the history habit only.** The per-block habit (`blocks.cross_min`) could only be set in the text editor; nothing sets it now, so the column is dropped (migration `0037`) and the week and block plans count the mean of the last six weeks, or 0 while gym or cross days are set ([gym and cross days](fartlek-gym-cross-days.md)).

## Why

- **The coach was a second rule engine, and it disagreed with the first.** Its tips added up to 10 % volume, 2 minutes per rep and 45 minutes of another sport to a calm block. The engine plans the long run and the threshold sessions on ladders, holds every session to the 30-day spike rule, and treats form as a guard against too much, not a target to reach ([form relative to fitness](fartlek-form-relative.md), [key sessions first](fartlek-key-sessions-first.md)). The runner got two answers to the same question.
- **Skapa block covers it.** It makes a block from the engine or by hand, and edits one that exists on the same screen, with form, km and warnings as you go.
- **Two editors doubled the code**: a parser, a diff-and-apply step, a coach and their translations, all kept in step with the engine for a path the owner no longer used.

## Passed over

- Keeping "view as text" read-only. It still needs the grammar and its translations, and the block's weeks and numbers are already on screen in Skapa block.
