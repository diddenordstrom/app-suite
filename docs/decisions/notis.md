---
title: Notis: one heap of tagged notes, with speech written down on the server
summary: Why Notis has no folders, how tags find their notes, how a voice memo becomes text with KB-Whisper in its own memory-limited container, how it works offline, and what is not built yet
type: decision
status: accepted
updated: 2026-12-24
---

# Notis

An app for remembering things about people and everyday life: say it or write it, and find it again where it belongs. Named for the word's three meanings: a short note, a small item in a newspaper, and *att ta notis om* someone, to pay attention to them. Folder `apps/notis`, image `notis`, host `notis.didrik.dev`.

## Decision

- **One heap, no folders.** Notes are sorted by tags only: `@` for a person, `#` for everything else. A tag is written in the text, added by hand, or found because the text mentions one that already exists ("Karin" when `@Karin` is in use). The rules are in [`tags.ts`](../../apps/notis/src/shared/tags.ts) and run the same on the phone and on the server. No language model is involved.
- **A tag changed by hand stays that way.** Editing a text only adds or removes the tags the edit itself brought in or took out.
- **One thought per note, but the user decides.** A memo can be split at its sentences; people follow along to every piece. It is not done automatically: speech to text puts full stops where someone paused, so half sentences would become notes of their own.
- **Newsprint, not Skymning's paper and lavender.** No cards or shadows; type, hairlines and one plum ink. It overrides the suite's tokens in its own `tokens.css`.

## Speech to text

- **KB-Whisper small** (National Library of Sweden, Apache 2.0) through faster-whisper, int8 on the CPU. Its published error rates on Swedish are about a third of OpenAI's Whisper of the same size. The base size is faster and lighter but dropped words in a first test; large needs almost 4 GB.
- **Its own container** ([services/transcribe](../../services/transcribe)) on a private network, with a memory limit of 1.2 GB. The server is small: if the memory runs out, the transcription stops and not the other apps. Each memo runs in its own process, so the 0.9 GB it peaked at is given back afterwards (13 MB at rest).
- **The database is the queue.** A recording is saved first and written down when its turn comes, one at a time. If the service is down it waits for as long as it takes; if the service refuses a recording four times the note says so and keeps the sound.
- **Names.** The user's `@` names go along with the memo as hints. They help but do not always win, so a name that sounds like a known one but is spelled another way gives a question ("Menade du ...?") on the note.
- **Recordings live in the database** and so in the nightly backup, and are deleted 7 days after the text is written. A note is at most a minute.

## Offline

Everything done in the app is an op ([`ops.ts`](../../apps/notis/src/client/ops.ts)) saved on the phone (IndexedDB) before it is shown, then sent in order. Ids are made on the phone, so sending twice is safe. Leaving the recorder any way but the cross saves what was said.

## Passed over

- **Speech to text in the app's own image:** Python and a 0.5 GB model in it, and no memory limit of its own.
- **whisper.cpp's own server:** keeps the model in memory all the time.
- **An outside transcription service:** the notes are about other people.

## Open

- Demo mode and a place in the portfolio wait until the app has been used for a while.
- Not tried yet: an iPhone's own recorder in the installed app, memos recorded in noise, and the speed on the server.
- Next, in this order: a page per person with a reminder to get in touch, notes that work as lists, a front page with the calendar and news.
