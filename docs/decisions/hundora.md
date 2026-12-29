---
title: Hundöra, a book club for friends
summary: How the book club app is built - who sees what, how text is held back until it is read, chapters or percent, whose turn it is, where book data and covers come from, and who sees a list, a goal and a place in a series, what critics and readers elsewhere think, and what is left out
type: decision
status: accepted
updated: 2026-12-29
---

# Hundöra: a book club for friends

A club reads the same book and writes short slips to each other in it. The app is called **Hundöra** (`apps/hundora`, `hundora.<domain>`). The screens were drawn as clickable mocks first. Strategy and what comes later are kept in the private notes.

## Who is who

- **A person is a *reader*: a name and a secret**, the same secret in the cookie and in the recovery link. Kvitt keeps one secret per household; here one person can be in several clubs and has one shelf, so the secret belongs to the person.
- **Friends are those one shares a club with.** There are no requests. Slips aren't tied to a club: whoever is a friend today sees them, and leaving a club ends that in both directions.
- **Everyone is everybody who is in a club**, and the admin. Someone who was removed from their only club keeps their own shelf and sees nothing else, and can't start a club to get back in. Removing someone also changes the invite link.
- **An account in Pocket ID isn't enough.** Other apps in the suite have accounts for other people, so only the admin group gets in by signing in ([ADMIN_GROUP](../../packages/server-kit/src/auth.ts)).
- **A club has a host**, who can remove people and choose a book for someone who doesn't get round to it. When the host leaves, the one who has been there longest takes over. Changing the link, the name and the meeting is for all members.
- The way back in is a [passkey](passkeys.md) or the recovery link, which can be pasted into the app: a link from a message opens in the browser, not in the app on the home screen.

## Held back by the server

The point of the app is that nobody is told what happens further on. So the server never sends such text, only that it is there: who wrote it and at which chapter.

- A slip at chapter 7 is sent to a reader who has *finished* chapter 7, and always to its writer.
- A folded slip is sent to nobody, its writer included, who hasn't finished the book. It can be unfolded for 15 minutes, while it is being laid.
- A one-liner is for everyone unless its writer says it gives the end away; then it waits for the end too.
- Going back in the book, or opening a finished one again, shuts things again.

All of it is one small file, [hold.ts](../../apps/hundora/src/server/hold.ts). The tests write a word in a slip and look for it in everything the server answers, the export included.

## Chapters, or percent

No source says how many chapters a book has. The first reader who looks fills it in, and anyone can correct it. Until then positions are percent. When the number comes, everything is moved over so that nothing opens early: a reader is rounded down to the chapter they have surely finished, a slip up to the one it lies in.

A book is one row per title and author, not per edition. A translation is a book of its own, so a club that reads in two languages gets two (open, below).

## Whose turn it is

A club has a queue of members and the month that belongs to the first of them. The next ones get the months after. When a month has passed, its member goes last. A newcomer goes last. When someone leaves, the months after theirs move up with the books already chosen, but the book being read stays. A club started on the 20th or later begins with the next month. Until a new book is chosen, the last one stays up.

**The placard** sells a book before it is read; a one-liner is what somebody thought afterwards, so they are two fields. What hangs on the front page is the first that exists of the club's own, written by whoever chose the book; the admin's for the book, which everyone sees on the book's page too; and the title. The admin writes theirs in the app, from the book's page.

## Book data

Tried on 2026-12-28 with about 25 Swedish and English titles, old and new:

| | Libris (`xsearch`) | Open Library |
| --- | --- | --- |
| Swedish books | Nearly all, also from this year | Several missing |
| English books | Most | Nearly all |
| Covers | None | English nearly always; a Swedish edition's for about every third Swedish title |
| Editions | One row each, up to dozens | Put together to works |
| Speed | About half a second | One to four seconds |

- **Both are asked at once** and put together by title and author without subtitle, case and accents. If one doesn't answer, the other's hits are shown and the page says so.
- **A Swedish book doesn't get the work's cover.** It is nearly always the English edition's ("The Emigrants" on *Utvandrarna*), sometimes a scanned title page. It gets a Swedish edition's or a drawn one, and any reader can change it to another edition's.
- Open Library leaves the editions out of its answer unless `key` is among the fields asked for.
- **Covers are fetched by the server and kept in the database.** The readers' phones never call Open Library, and the backup has everything.
- **A cover is drawn when there is none**, from the title: always the same for the same book.
- Google Books was over its quota without a key. The Swedish bookshops have the covers, but nothing says that they may be used.

## Lists

- **A list is seen by oneself, a club or everyone.** The admin gets nothing extra. "Let others add" is on or off, and adding is all it gives them: they take away only what they added themselves, and only the owner puts a ranked list in order. What others add goes last.
- **"Nästa bok?" is a list without an owner**, one for each club, made the first time somebody looks so that older clubs have it too. A suggestion the club has since chosen is hidden, not deleted, and comes back if they change their minds. *Vill läsa* and *Lästa ihop* aren't stored as lists; they are read from the shelf and the picks.
- **A reason is held back like a one-liner.** It has no place in the book, so its writer says whether it gives the end away, and then it waits for the end.
- **A reason keeps the audience it was written for.** Each remembers whether everyone saw the list when it was written. A club's list that is later opened to everyone doesn't open what the others in the club wrote in it, not even their names.
- **Leaving a club ends it in both directions**, like the slips. What one showed the club is private again, and doesn't come back by itself. A book one added to somebody else's list stays, without the name and the reason.

## The year's shelf

- **A goal is a row of empty places** that fill when a book is finished. There is no pace and no "behind", and a book that was given up isn't mentioned. In December the next year can be set.
- **It is private until shown to a club**, one club at a time. To anybody else the answer is the same as if there were none.
- **The club's goal is a number of its own**, typed in by somebody in it. It is never added up from or compared with the members' own, and the app's suggestion comes from how many they are. The total counts every member's finished books, which they see from each other anyway, whether they have a goal or not. A test asks for everything a friend can ask for and checks that not one byte changes when somebody sets a private goal, in a club of two.

## Series

Tried on 2026-12-28 with some 30 Swedish and English titles:

| | Swedish series | English series |
| --- | --- | --- |
| Libris | Often a name, but mixed with publishers' series (*Månpocket*), and the number is nearly always missing | The same |
| Open Library | Only a few (*Millennium*) | Most well-known ones, with numbers and covers |
| Wikidata | 8 of 10 whole, with Swedish titles and numbers, also in-between books | Many of those Open Library lacks |

- **Wikidata is asked first for a Swedish book, Open Library first for an English one**, and the other after it. Libris isn't used for this. Only title and language are sent. A series counts only when it has a book with the same title *and* writer.
- **The series comes along when a book is added**, and all its parts become books here, so that the next one can be put on the pile. Wikidata has no covers; one is looked for when somebody opens the book.
- **Anybody in a club can correct a series, or put one together**, and everyone sees the same one. A catalogue never overwrites that. A book is in one series at most.
- **Whole numbers are the series**; 1.5 is shown but not needed for it to be complete.
- **Which part somebody is on is only sent to their friends.** That they have finished a book is seen by everyone who sees the talk, as before.
- **The back of a later part is folded on the server** until the parts before are finished. A reader can unfold one at a time by asking for it. The texts come only from Open Library and can't be written in the app, or they would be a way around the slips. They are mostly in English.

## What others think

The book's page shows friends, everyone here, critics and Open Library's readers beside each other, for an overview. They are never made into one number: they are different people, and few or many.

Sources tried on 2026-12-29 with 16 Swedish and English titles:

| | What it has | Used |
| --- | --- | --- |
| Open Library's ratings | Open. Most of the English titles, from 9 to 215 ratings; the Swedish none, or one or two | Yes, from 10 ratings |
| Goodreads | Ratings also for Swedish books, but its terms forbid automatic collection | No |
| Kritiker.se | Film, series, records and games, no books | No |
| Book Marks | Critics of English books. No API terms were found | No |
| Swedish papers and blogs | No service that gathers them was found. One blog closed the connection to a server | By hand |

- **Reviews are put there by hand, by anybody in a club**: paper or blog, rating, a quote of at most 160 characters and a link. The review itself belongs to its writer, so the text is never copied, and the server never fetches the address.
- **Whoever added one, and the admin, can change it.** It stays when they leave.
- **A quote that gives the end away is held back like a one-liner**, from the admin too.
- **A rating is turned into bookmarks** by whoever adds it, since papers use different scales. Many give none, and then the review isn't in the mean.
- **Only the work's number is sent to Open Library**, at most once a week for each book.

## Made by hand

Turning the last page, putting the book on the shelf, laying a slip and ordering a ranked list are done by dragging. Each can also be done with a button and with the keyboard, and without motion for those who have asked for that. The book is saved when it is shut; every step after that saves by itself and can be skipped. Putting a book down is as short as finishing one.

## The look

Not [Skymning](skymning-depth.md): flat colour, big type (Familjen Grotesk) and folded corners. A page is built of *tones*, blocks with a ground, an ink and the colour of the fold ([tokens.css](../../apps/hundora/src/client/ui/tokens.css)). In dark mode the big blocks go deep, while small things (slips, faces, bookmarks) keep their colour. Only Skymning's token names are used, so the shared parts follow along.

## Left out so far

Audiobookshelf, import from Goodreads, notifications, envelopes to those who come after, top four, dictation, new releases, and asking again after a month.

## Open

- Dragging has only been tried with a mouse and an emulated phone.
- Passkeys haven't been tried on a real phone ([passkeys.md](passkeys.md)).
- A club that reads one book in two languages: two books today, with separate slips.
- Reading a book again replaces the first time.
- There is no way to put a stranger out of the whole installation; removing them from their clubs leaves them only their own shelf.
- A Swedish and an English edition are two books, so a series read in both languages is two series.
- There is no history of who changed a series, and no way to undo it but to change it back.
- Swedish books have hardly any readers' ratings from elsewhere. Hardcover has an API, but it needs a key, and how well it knows Swedish books hasn't been tried.
- Not listed in the portfolio.
