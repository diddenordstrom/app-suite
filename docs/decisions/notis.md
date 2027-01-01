---
title: Notis: one heap of notes, sorted by date, tags, search and links
summary: Why Notis has no folders, one view for writing, speaking and editing, rules the user can see for tags and links, people to keep in touch with, speech to text in its own memory-limited container, Markdown and pictures, the MCP connection, and what is not built yet
type: decision
status: accepted
updated: 2027-01-01
---

# Notis

An app for remembering things about people and everyday life, and for ideas: say it or write it, and find it again where it belongs. Named for the word's three meanings: a short note, a small item in a newspaper, and *att ta notis om* someone, to pay attention to them. Folder `apps/notis`, image `notis`, host `notis.didrik.dev`.

## Decision

- **One heap, no folders.** Everything lies in one place and is found by date, tag, search and links. `@` is a person, `#` is everything else.
- **One view for a note.** New or old, typed or spoken, read or changed: the same page ([`NotePage.tsx`](../../apps/notis/src/client/pages/NotePage.tsx)). A recording is only a way of adding text; it goes last in the note, also in one that is being typed in, and becomes rows on a list.
- **A question when a new note is saved.** A sheet shows the tags and links the rules set and those they only suggest. It can be turned off, and never comes for the diary. Leaving a note any other way saves it without asking.
- **Newsprint, not Skymning's paper and lavender.** No cards or shadows; type, hairlines and one plum ink, in the app's own `tokens.css`.

## Text and pictures

- **Notes are Markdown.** An open note is shown as print, and is the Markdown itself from the moment it is tapped until it is left, with the caret where the tap was. Still one view: plain text looks the same either way. A row of buttons (heading, bold, bullets, checklist, quote) is one tap away for those who don't remember the marks. No rich-text editor: the text stays readable in any program, and documents that are Markdown already can be pasted as they are.
- Rendered with react-markdown: HTML in a note is shown as text, and a picture from another site becomes a link, since loading it would tell that site the note was read. Tags in code, colours and package names are not tags.
- **The day it happened** can differ from the day it was written ("Hände den", [`happened.ts`](../../apps/notis/src/shared/happened.ts)). The note then stands on that day in the heap, in Tid, in search and as last contact with a person; when it was written is kept, since "på fredag" in the text counts from there. A past day the text names ("12 december 2026", "i går", "i lördags") is offered and never set, since a note can name a day without being about it. Moving yesterday's diary note to yesterday leaves today's question open. Days that come back every year belong on the person instead. No days ahead: those are for the reminder and the calendar.
- **Pictures** are attached to a note, not placed in its text, so the text stays clean. The phone makes them small (1800 px, a few hundred kB) and draws them anew, which also leaves out where they were taken. They are in the database like the recordings, so backup and offline work the same way; the export writes them as files.
- **The row of tags** has the eight subjects most in use lately and a sheet with all of them. People are not in it: they have their own tab, and searching the heap finds people and tags before notes. A person shows in the row only while the heap is filtered on them.
- **Town, not address.** The phone's contacts keep addresses; Notis has the town so that it can answer who to meet there. Searching for a town on the heap or among people lists who lives there, the one it has been longest since first. Towns already used are offered in the field, so that each is spelled one way.
- **Renaming a tag** changes it on notes, in what is written and in the user's own rules. A name that is taken joins the two, after saying so. A person keeps their details, and the old name still finds them. **Removing a tag** takes it from every note and rule, with an undo; the notes and the written word stay, a person's details go.

## Rules for tags and links

The rules are the user's, on their own page, and run the same on the phone and on the server ([`rules.ts`](../../apps/notis/src/shared/rules.ts)). No language model is involved: the speech model only turns sound into text.

- **Tags.** One written in the text always counts. People mentioned by a name (or nickname) that has a tag are tagged by themselves; subjects are only suggested, because "their new house" is not `#huset`. Both can be set to by itself, suggest or off.
- **A first time.** Names that are new and everyday subjects ([`subjects.ts`](../../apps/notis/src/shared/subjects.ts), about 150 words behind 14 tags) are offered, never set.
- **Links** go both ways. Notes that share unusual words and a tag are linked by themselves when it is clear, and suggested when it is less so.
- **Own rules:** a note with certain words gets a tag or a link to a chosen note.
- **A change by hand stays.** Editing a text only adds or removes the tags the edit itself brought in or took out, and a removed link is not made again.

## People

- Each `@` has a page: what to pick up next time, gift ideas (`#klappar`), lists, notes, and optional details (rhythm, phone, town, birthday and other days, other names).
- **Full names and families** ([`names.ts`](../../apps/notis/src/shared/names.ts)). A first name is enough while only one person has it; two who share it are both suggested and neither is set. A last name is a family: "hos Anderssons" gets one tag, `@Andersson`, that shows on the page of everyone in it, those added later included. Someone who only has the same last name is unticked on the family's page. One tag rather than one per member, so a note stays readable and the family can change.
- **Days.** Besides the birthday, any day with the user's own word for it ("Bröllopsdag"), yearly or once. They are suggested from ten days before, and pushed a week ahead and on the day, like birthdays.
- **Other names.** "Pappa", "farsan" or "min tjej" find the same person. An everyday word in lower case does not count when it is someone else's: after "hans", "din", a name ("Lisas pappa") or a person ("grannens pappa"). A word with a capital is taken as a name, so "Lars Karin" is still Karin.
- **A note about many** shows, on each person's page, only the sentences about them ("Karin fick: ..." from a whole Christmas), and those that go on with "hon" or "han". Opening it gives the whole note. What to ask about next time is read from the same sentences, so nobody is given someone else's news.
- **Older notes** that mention a name just added are shown in a sheet, all ticked, and get the tag in one go. They are never tagged without asking, since a tag taken off by hand looks the same as one that was never there.
- **"Vill du hålla kontakten?"** is asked once on each person's page, and until it is answered nobody is suggested for having been quiet. With sixty people and a rhythm for all, there would be a suggestion every day. Those there before the question kept the three months they had.
- **One suggestion at a time:** a birthday, something that was to happen and now has ("börjar i mars", read by [`when.ts`](../../apps/notis/src/shared/when.ts)), or that it has been a while (only for those the user wants to keep in touch with). It quotes the user's own words from last time.
- **Ignoring it costs nothing:** nothing turns red, "Inte nu" waits two weeks, and there are no points or streaks on people. A push comes once a week and for birthdays and other days, if turned on; the question for the diary is a choice of its own.

## The diary

A diary is notes with `#dagbok`, not a mode of its own. A push can ask for "dagens lapp" at a time the user picks, off from the start, and is silent on days that already have one. It opens a new note with the tag set and one question. The heap has a row, "Prata av dig om dagen", until something is said that day; it starts recording and shows one question at a time to begin from, with another a tap away. Writing is as near: a pen on the same row, which never asks for the microphone, and "Skriv i stället" while it records, which throws away what was recorded (it can be taken back) and keeps the question above the field. Each day has its own question, the same in the push and on the page, from a list of nineteen in [`diary.ts`](../../apps/notis/src/shared/diary.ts), mostly about oneself: the same first question every day stops being read. One and not three, since three every day is a form. "Var hör den hemma?" is not asked after a diary note, so that it takes a minute and ends there. No moods, templates or streaks: they make it homework, and a broken streak is a reason to stop.

## The phone's calendar

- **A day in a note can go in the calendar.** Each sentence that names one ("tandläkaren på fredag klockan tio") is offered with its own time, next to the reminder, and nothing is added without a tap. Without a time it is a whole day. "Till sommaren" and "nästa vecka" are not days.
- **A file, not a calendar of its own.** The reminder covers being told; Notis does not show days or handle clashes, which the phone's calendar already does.
- **The link needs no sign-in and ends after ten minutes.** In an app on an iPhone's home screen a calendar file opens as a blank page, so it is opened in Safari (`x-safari-https:`), which doesn't share the app's session.
- **Hours said aloud** from one to six are in the afternoon unless the text says morning or night, or writes the minutes.

## Reminders and the bin

- **A note can remind.** What its text says is offered first ("på måndag kl 15", "om en timme"; [`remind.ts`](../../apps/notis/src/shared/remind.ts)), read on the phone so that it is the user's own clock. It is never set by itself. When the time comes there is a push, and the note stays on the heap's front until it is done or put off, so nothing depends on the push. No repeats: chores that come back suit the phone's own reminders.
- **Deleted notes** are in a bin for 30 days, reached from Settings. Emptying it is the one thing that asks first, since it can't be undone.

## Lists

A list is a note whose text is a Markdown checklist, so search, tags and export need nothing special. Looking at a tag, its lists come first. Shared shopping lists stay in Kvitt.

- **One way in.** Everything is said or written in the heap and stays there as a note. Listor, Folk and Tid are ways of looking at it, never places where something is put away, so there is no "where did I put that". For a day there were separate lists for things to do, projects and things to tell; what was said was moved into them and its memo binned. The server turned those into tags and notes when it started.
- **Errands are found inside notes** ([`rows.ts`](../../apps/notis/src/shared/rows.ts)). "Jag måste ringa Johan. Vi behöver mjölk och bröd." is one note with `#att-göra` and `#inköp`, and three rows under Listor. A row is a place in the text: ticking it strikes it there (`~~...~~`), so it works offline, is in the export and needs no table of its own. Without the tag there are no rows, so taking a wrong tag off is enough. Tagged by hand, the whole note is the row; in a checklist its boxes are. The same thing to buy in several notes is there once and ticked in all of them.
- **By words the user can see and change,** under Regler, with a sentence to try them on. "Jag måste" also finds "måste jag", and there are exceptions ("jag måste säga"). What somebody else has to do is passed over ("Karin måste vila"). It is not a language model: light on the server and the same on the phone, at the price of missing things and of a few false hits. Older notes are left as they are.
- **"Prata om: killen med katten i koppel"** is a note with `#prata-om`, without those two words, for when a conversation runs dry. Ticking it takes the tag off and leaves the note, since a story is worth something after it has been told. Only at the start of a note, and the diary keeps what is told to it. A card with tips and ready-made questions, and a row the day after, were mocked and dropped, since they taught how to talk instead of helping to remember.
- **Other tags** are under Listor while something is left to do about them, or when they have a rule of their own. Their page has what is left, then every note.
- **Checklists** (packing, say) are notes too, and are unticked to be used again.

## Time

The fourth tab, Tid, shows every note as a line of ink; those in the middle open up to be read. It answers "what was I on about a month ago" at a glance, with a filter for each tag, jumps back and a rail to drag with the months on it. Drawn on the phone from the notes it already has, and only while something moves. Two others were mocked: a flight through a galaxy, which was the most fun and the worst for finding anything, and a wheel with one turn a week. The lines fit an app that looks like a newspaper.

## The lock

- **Face ID in the app, not at the sign-in.** iPhone can't ask for Face ID before a web app on the home screen, and making the identity provider ask every time takes several taps and a connection. Notis can lock itself instead ([`lock.ts`](../../apps/notis/src/client/lock.ts)): the phone's own check, through a passkey made only for this, started without a tap where the phone allows it. It works offline. Off by default, set for each phone, and one can choose how long to be away before it locks (five minutes at first).
- **The other way in is a new sign-in.** The app asks the provider for one (`prompt=login`) and the server looks at when it was made (`auth_time`), since a session from before proves nothing. It has to be the same account.
- **No PIN.** The phone's passcode is already the way in when Face ID does not work, so another code would be one more to forget.
- **A door, not a safe.** It is for somebody who holds an open phone. What is kept on the phone is not encrypted by it. The app is covered as soon as it is left, so that the notes are not in the picture among open apps, and what is being written stays behind the lock.

## Speech to text

- **KB-Whisper small** (National Library of Sweden, Apache 2.0) through faster-whisper, int8 on the CPU. The base size is faster and lighter but dropped words in a first test; large needs almost 4 GB.
- **Its own container** ([services/transcribe](../../services/transcribe)) on a private network, with a memory limit of 1.2 GB. The server is small: if the memory runs out, the transcription stops and not the other apps. Each memo runs in its own process, so the 1 GB it peaks at is given back afterwards.
- **The database is the queue.** A recording is saved first and written down when its turn comes. If the service is down it waits; if the service refuses a recording four times the note says so and keeps the sound.
- **Names.** The user's names go along as hints. One that sounds like a known name but is spelled another way gives a question on the note.
- **A memo is at most five minutes,** long enough for an evening told on the way home. The text comes when it is done: one job per memo and nothing in between, which keeps the server idle otherwise. Hard parts are tried again once and not five times; five minutes of speech then took 45 seconds and 1 GB on two cores, against more than 160 seconds before. Long texts are cut into paragraphs. The rings on the recording page are one large button that pauses, chosen from four mocks since it shows at a glance whether it listens and can be hit while walking; a pause leaves no silence in the memo, and draws nothing. The screen is kept on while it records, since a locked iPhone stops the microphone.
- Recordings live in the database, so the nightly backup has them, and go 7 days after the text is written.

## Offline

Everything done in the app is an op ([`ops.ts`](../../apps/notis/src/client/ops.ts)) saved on the phone before it is shown, then sent in order. Ids are made on the phone, so sending twice is safe. An edit carries the text it was made on, so what was added elsewhere in the meantime is kept.

## Claude over MCP

`/mcp` lets a connected assistant search notes, add new ones, and add text or tags to those that are there. It can't delete or rewrite. Notes with a person's tag are left out unless the user turns them on. The shared `createOAuth` and `createMcp` in server-kit took a scope, an access text and a `writes` flag for this; Fartlek's connection is unchanged.

## Passed over

- **Splitting every memo into one note per sentence:** speech to text puts full stops where someone paused, so half sentences became notes of their own. The user can split a note by hand.
- **Separate pages for recording, writing and editing:** built first, then replaced by the one view.
- **Speech to text in the app's own image, or whisper.cpp's server:** no memory limit of its own, or the model in memory all the time.
- **An outside transcription service or language model:** the notes are about other people.
- **Words shown while speaking:** built with a smaller model, then removed the same day. Misheard words disturb someone who is talking freely, nobody looks at the screen on a walk, and it cost battery, data and a busy server for a text that was thrown away.
- **Keeping track of presents:** "Karin fick: ..." on her own page is enough. Notis is a memory for people, not a register.
- **A calendar feed to subscribe to**, as in Fartlek: the phone fetches it when it likes, and a day just spoken of should be there at once.

## Open

- Demo mode and a place in the portfolio wait until the app has been used for a while.
- Not tried yet: the calendar link and five minutes of recording on an iPhone, an iPhone's own recorder in the installed app, and the speed on the server.
- **Memos recorded in some noise** come out with about nine words in ten right, by one user's estimate and not measured (2027-01-01). Good enough for notes one reads oneself, not for acting on a word unasked. Not tried: everyday words as hints beside the names, a wider search (`beam_size` is 2), and a larger model, which needs more memory than the container has. Compare them on real noisy memos first.
- Not built: a front page with the calendar and news, sending "köp mjölk" on to Kvitt, importing notes from other apps, sending things to Notis from an iPhone's share menu.
