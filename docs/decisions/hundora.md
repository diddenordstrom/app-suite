---
title: Hundöra, a book club for friends
summary: How the book club app is built - who sees what, how text is held back until it is read, chapters or percent, whose turn it is, where book data and covers come from, and who sees a list, a goal and a place in a series, reading a book again, what comes from Goodreads and Audiobookshelf, hearts, stamps, longer texts, loan cards for paper books, whether a library has a book in, removing a person, what critics and readers elsewhere think, the diary and its numbers, the statistics and how many pages a book has, what is hot in the world, what a book is about, and what is left out
type: decision
status: accepted
updated: 2026-12-31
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
- Going back in the book, or saying that one wasn't done with it after all, shuts things again. [Reading it again](#reading-a-book-again) doesn't.

All of it is one small file, [hold.ts](../../apps/hundora/src/server/hold.ts). The tests write a word in a slip and look for it in everything the server answers, the export included.

## Closing a book

**The ritual is for a book one is reading**, from wherever it is finished. "Logga snabbt" is a shortcut on its first page. Every other book goes straight to the quick log (changed 2026-12-30, see below), as it needs its day more than a ceremony. A closed book opens the quick log's page, where everything one thought can be changed.

### Stamps

- **Twelve words, one or two for a book**, saved as keys and translated in the app. They are in the order they were set, in the reading's own row.
- **Of the six old ones, *Lurad* is among the twelve and keeps its key.** The other five stay on the books that have them, word for word, and can be kept or taken away there, but aren't offered for other books. A migration moved each to the first of the two places. Passed over: turning them into the nearest new word, as that would put words in people's mouths.
- **One's own is free text, so it can give the end away** ("Brodern gjorde det" has room to spare). It has a mark of its own, like a line. A marked one is held back until the reader has finished, is only counted as folded, and is never offered to anybody else.
- **One's own are kept in a drawer**, and friends can use them for as long as they are friends. Throwing one away leaves it on the books.
- **The book's page counts what friends and the reader stamped**, out of those who have closed the book.

### The longer text

- **The line is still the face of it**: what is shown in lists, gets hearts and can become the placard. The longer text gets neither.
- **It has its own mark for giving the end away**, as a careful line often has a careless text under it.
- **At most 20 000 characters**, which is what a review from Goodreads is cut at, so that any of those can be shared as it is.
- **It isn't sent with the page, only that it is there.** "Läs hela" asks for it. A held one is answered with 404, the same as none.
- **A review from Goodreads is shared one at a time**, and is read through first: the app put the private notes from the file in the same text. What came with the file is kept as it was.

### Books read some other time

"Read" on a book that one isn't in the middle of opens the quick log and not the ritual: when, how it was, a line, and one puts it on the shelf. It is put there by hand in both, since that is the fun of it; the quick log did it by itself at first. The ritual stays for a book one is finishing now.

- **About when.** A day, a month, a year, or nobody knows. A month or a year is kept as its first day and marked as such (`ended_about`), so it counts in its year, in no month that nobody said, and never as a number of days.
- **The next book starts from the same answer**, as whoever fills in last year's does many in a row.

## Paper books

A loan card for a book on paper, so that it goes round in a club instead of being bought twice. No prices, no selling, no loan times and no reminders. All of it is in [loans.ts](../../apps/hundora/src/server/loans.ts).

- **A card belongs to whoever put the book in.** It is seen by its owner, by whoever has the book, and by a club when the owner has turned that club on *and* both of them are in it. Nobody else, the admin included; to them the answer is as if there were no card. It is worked out each time and not stored, so that a change takes effect at once.
- **It is nowhere else.** Nothing about it is in the talk, on somebody's page or in a friend's export. One's own export has the titles, and not who else has had them.
- **Whoever gets a book needn't have turned anything on.** The switch is about the books one owns.
- **Either of the two can say that it changed hands**, and either can take that back. Undoing names the line it is about, so a second tap doesn't undo the time before too, and gives back a place in the queue.
- **"Skänkt vidare" ends the card**, by its owner or whoever has it. It can be undone.

What happens when somebody goes:

| | |
| --- | --- |
| The owner leaves the club, is removed from it or turns it off | The club doesn't see the card. The owner and whoever has the book still do, so that it can find its way home |
| Whoever has the book leaves the club or is removed from it | The same, until the book is back with somebody in the club |
| Whoever has it turns the club off for their own books | Nothing: it is somebody else's book |
| Somebody in the queue leaves | They lose their place, also if they come back |
| The owner's account goes, and somebody else has the book | It is that person's now, and seen only by clubs they have turned on themselves. The card says "Någon" bought it |
| The owner's account goes, with the book at home | The card goes too |
| The account of whoever has it goes | Only the owner sees the card, and says where the book is |

Somebody who has left is "Någon" on the card to those who are still there, and the other way around.

## The library

Whether a book is in at the reader's own library, on its page ("Var finns den?") and when the club's next book is chosen. Only told, and linked to: borrowing and reserving happen at the library, and the app asks for no card and no PIN. All of it is in [library.ts](../../apps/hundora/src/server/library.ts), and all answers were tried on 2026-12-29.

| | |
| --- | --- |
| The library database (`bibdb.libris.kb.se/api/lib?level=full`) | Every library with its addresses. `sigel=` and `library_type=` filter, and `start=` pages by 200; `q`, `n` and names don't. So the public libraries and the universities' (about a thousand) are gone through when somebody searches, and kept for a week |
| Libris (`xsearch`, `format=marcxml`, `bib:<sigel>`) | The editions one library has, in one question. Between half a second and five |
| The library's own address for loan status | A small XML with one `Item` for each copy, by ISBN or Libris' number. Of 837 public libraries 72 have one, of 198 at universities 100. Of 16 that were asked, with some ten systems, about half answered with copies; others were down, or had an address that leads nowhere |

- **The words differ**: "Tillgänglig", "Ej utlånad", "available"; "Utlånad", "Utlånad till 2027-01-07". What isn't known is neither in nor lent. A copy to be read there isn't counted as in. Some say that they send ISO-8859-1 and send UTF-8.
- **The editions are sorted.** An easy version and a comic often share the title with the novel, and can be most of the copies. Libris marks them ("Lättläst", "Tecknade serier", or a 6 in field 008). Only the novel counts, in Swedish and English, and those are told apart; the others are shown by themselves.
- **A copy counts once**, by its number, as a library may answer for one edition with another's copies.
- **At most ten editions are asked about**, the novel's and the newest first. When there are more, or some weren't answered for, it says "at least".
- **The link opens the book when the library's search takes an ISBN**, that of an edition that is in, if there is one. The address is the one in the database, but for forms that are known not to lead there: in the system *quria*, `/search?isbn=` is replaced by the search of the library's own site, which was seen on a phone to open the right edition, at one library. Many have none by ISBN. Then the link goes to the library, with the number beside it to copy.
- **Without an answer there is still the link.** The page never waits for a library: it is asked for by itself, and given up after six seconds.
- **Asked seldom:** only when somebody looks at a book or is about to choose one, six questions at a time for everybody together, and an answer is kept for a quarter of an hour.
- **The addresses are written by others**, so they are asked through the same guard as an Audiobookshelf ([outside.ts](../../packages/server-kit/src/outside.ts)): only https, only the open internet, never sent on. Those written with http are tried with https. A link that a phone opens has to be a web address.
- **Only the title, the author and the numbers of editions are sent**, never anything about the reader.
- **Which library somebody has chosen is theirs alone**, as it says where they live. It is in their own export and nowhere else. None is chosen from the start, and nobody is asked to choose one but for a quiet link.
- **The demo has a made-up library** and calls nobody.

**Choosing the club's book:** one place for each member, filled by the club's own copies and by what is in at the *chooser's* library today, and it says so. It is a help on the day, not a promise. The first four suggestions are asked about; the rest when one wants to see them.

**"Hur får du tag på den?"** once a book is chosen: each says for themselves that they have it, borrow, listen or buy, and the club sees it. That somebody borrows doesn't say where. It is forgotten when the month gets another book. It is never filled in for anybody, and nobody is reminded.

## Chapters, or percent

No source says how many chapters a book has. The first reader who looks fills it in, and anyone can correct it. Until then positions are percent. When the number comes, everything is moved over so that nothing opens early: a reader is rounded down to the chapter they have surely finished, a slip up to the one it lies in.

A book is one row per title and author, not per edition. A translation with a title of its own is a book of its own (one with the same title, as *Dune*, is the same book), so a club that reads in two languages gets two (open, below).

## Whose turn it is

A club has a queue of members and the month that belongs to the first of them. The next ones get the months after. When a month has passed, its member goes last. A newcomer goes last. When someone leaves, the months after theirs move up with the books already chosen, but the book being read stays. A club started on the 20th or later begins with the next month. Until a new book is chosen, the last one stays up.

**The placard** sells a book before it is read; a one-liner is what somebody thought afterwards, so they are two fields. What hangs on the front page is the first that exists of the club's own, written by whoever chose the book; the admin's for the book, which everyone sees on the book's page too; the line people like best ([hearts](#hearts)); and the title. The admin writes theirs in the app, from the book's page.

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
- **Everything the catalogues answer is kept for good**: title, writer, year and numbers of each book in a search, and the small covers that were shown ([saved.ts](../../apps/hundora/src/server/saved.ts)). A search shows what is here at once, and the catalogues are asked only when nobody has typed or chosen anything for a second. What they add goes below, so that nothing moves under a thumb. Measured on 2026-12-29: well under a kilobyte of text for a book, about 17 kB for a small cover and 45 kB for the one a book gets when it is added.
- **Open Library asks for answers to be kept**, and allows one question a second to those who don't say how to reach them. A queue, and an address for them to write to, were passed over as too much for a few friends.
- **The backs aren't fetched for a whole list of hits**: that is a slow question to Libris for each. They come when a book is opened.
- **A Swedish book doesn't get the work's cover.** It is nearly always the English edition's ("The Emigrants" on *Utvandrarna*), sometimes a scanned title page. It gets a Swedish edition's or a drawn one, and any reader can change it to another edition's.
- Open Library leaves the editions out of its answer unless `key` is among the fields asked for.
- **Covers are fetched by the server and kept in the database.** The readers' phones never call Open Library, and the backup has everything.
- **An ISBN can be typed in too**, with ten or thirteen digits. Then both are asked for that very number, and what they have is shown as it is, in any language: nothing in it looks like what was typed. A number whose last digit doesn't add up finds nothing, and the page says to check it.
- **A cover is drawn when there is none**, from the title: always the same for the same book.
- Google Books was over its quota without a key. The Swedish bookshops have the covers, but nothing says that they may be used.

- **Asked for by its English title, the Swedish book is found too**, right after the English one and marked "På svenska". Libris answers with it but doesn't say why, so it is taken to be a translation when it is in Swedish, by the same writer as an English book with just that title. Sequels come along. Once a book is here it is found by its original title as well.

## What a book is about

Right under the title, so that one sees whether it is the right book: the original title when it is a translation, and the back. Tried on 2026-12-29 with 16 titles, 14 of them by a Swedish title:

| | |
| --- | --- |
| Libris (field 520) | A text for each of the 16, often several, in Swedish for the Swedish editions that were looked at. The original title is in field 240 |
| Open Library | Some of the Swedish books, mostly in English; the well-known English ones |

- **Libris first for a Swedish book, Open Library first for an English one**, and the other when there is none.
- **The text nearest to 500 characters is taken.** The longest ones begin with what the papers thought. Easy versions, comics, collections and editions in other languages are left out.
- **It says where the text comes from.** No reader can write or change it, or it would be a way around the slips.
- **The back of a later part is folded** here as on the [series'](#series) page, until those before are read or the reader asks for it.
- **Asked for when a book is added or opened, and kept for good.** When there was none it is asked for again after a month. Libris takes between half a second and ten or more, so the page doesn't wait for it.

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

## The numbers and the diary

At the top of one's own page: books this year out of all there are ("12/42"), and the way to the diary, *Vill läsa*, the lists and the hearts.

- **The numbers count books, the diary counts times.** A book read twice is one of the 42 and two lines in the diary. The year's shelf still counts every time, so it can hold more than the first number.
- **A time without a day** (Goodreads often lacks it) is in the total and last in the diary, but in no year.
- **A book that was put down isn't counted**, and nothing says so, as on the year's shelf.
- **All of it is only for its reader**, as the diary has the earlier ratings. Friends still see finished books in the talk.
- **Hearts are how many, never from whom**, as on the lines themselves.

## Statistics

A page of one's own, all year round and not a summary in December: this year and always. Mocked first. All of it is in [statistics.ts](../../apps/hundora/src/server/statistics.ts).

- **Only counting.** Nothing is guessed about what somebody likes, and nobody is compared with anybody else. Only sent to its reader.
- **A part that has nothing to show isn't there**, and with fewer than three books the page says that more comes with more books.
- **How long a book took** is from its first day to its last, both included. The middle one is told and not the mean, as one book that lay for months would decide it. Books without a first day (Goodreads, those logged afterwards) aren't in it, and the page says so.
- **Books at once** is per day that at least one was open. A book is open from its first day until it is finished or put down.
- **Finished out of those begun** counts books, not times. This is the one place that tells how many were put down, in the same words as when one does it.
- **Which weekday** is from the days the bookmark was moved, by hand or by Audiobookshelf.

### Pages

- **About how many, on the book:** the middle one of Libris' editions in the book's language, without large print, else Open Library's. Of eight books looked at on 2026-12-29 one had 301 in all its editions and another between 303 and 441. Passed over: a row for each edition, as a club reads the same book in different ones.
- **A reader can say how many their own copy has.** It is only for their own statistics, so it is on the reading and not on the book.
- **They are fetched with the back of the book.** For those read before, one at a time when somebody opens their statistics, which says how many are counted.

## The day's reading

A goal of so many minutes a day, a clock to read by, and days in a row. It works alone, and nothing asks for it: without a goal there is one quiet link on the front page and a row on Me.

- **The front page stays as it is.** A banner on top shows today's minutes and the book. A tap on it leads to the rest.
- **Hardly any buttons.** The thing on the screen is what one takes hold of: open the cover and the clock runs, tap anywhere to pause, pull the bookmark down when done, fold the corner of the page. A tap does the same as the drag, the keyboard does too, and a short drag springs back. A small line of text is always there for those who don't guess it. Big buttons are kept for forms and for what can't be undone.
- **The fold is what saves.** There is no Save beside it. It can be undone for a quarter of an hour instead.
- **A page, not only a chapter**, as some books have no clear ones. The number can be dragged, or tapped and typed; it is underlined and stronger than its neighbours so that one sees it. A page is turned into chapters or percent for the club, rounded down, so that nobody is shown a slip too early.
- **A row counts every day one read**, also without the clock. Days off don't break it. A day when the goal was reached has a big orange corner, a day with less a small dark one.
- **A day keeps its colour** when the goal is changed: it is measured by the goal of that day.
- **The phone isn't needed.** "I've read my 30 minutes" in the banner is one tap, fills up the day to the goal and can be undone. Any other time, on any day there has been, is written down, changed or removed on a page of its own, also from the calendar and from Log. A day that is filled in afterwards mends the row: it is one's own diary, so nothing is held against it. The bookmark stays where it is.
- **A slip can be written while the clock runs**, and one comes back to the clock. The bookmark is where it was when one sat down, so the page or chapter can be put right there: a slip that is laid too early would be shown to friends too early.
- **A forgotten clock** asks after three hours, and one pulls the bookmark back to where one stopped.
- **Listening counts** if one wants, from Audiobookshelf. Minutes that overlap the clock are counted once.
- **When the book is finished.** After the fold one sees about how many days are left, by one's own pace in that book and the goal, and can pull the bookmark to see what more minutes would do. Sums, not an algorithm. It is shown after twenty minutes with pages in the book, or an hour in all books. Jumps faster than 200 pages an hour are left out, as those are somebody saying where they already were. It is never something to be behind, and it isn't shown without a goal.
- **A page can be said for time without the clock**, but only today, as the bookmark is where one is now.
- **"Remind me" on the clock** is the only notification there is: when the day's goal is reached, or a timer of one's own. One of them at a time and for this reading only. Nothing chosen, nothing sent. A timer counts reading, so it stands still in a pause. The server sends it ([web-push.md](web-push.md)), as an app in a pocket gets no time to ring. The devices belong to a reader and not to an account, as most here have none.
- **No reminders to read.** Left out on purpose.

## A slip in the hand

A slip is dragged to the page, moved there, and pulled off again to take it back. The point one holds stays under the finger while the slip shrinks and turns, it lies there from the moment one lets go and not when the server has answered, and it stays where it was dropped. All of that was wrong at first and felt so on a phone.

## Reading a book again

- **One row for a reader and a book, and the times before beside it.** `readings` still has where they are now and the one rating and one line they have; `past_readings` has each earlier time with its days and what the rating was. So nothing that asks "what do they think" had to change, and no old row had to be moved. `nth` says which time it is. There is no average of one's own ratings.
- **What an earlier rating was is sent only to its reader**: on the book's page and in the export. To others an earlier time is a day on a shelf and a "finished" in the talk, without rating or line. A test does the same thing with two different first ratings and checks that nobody else gets one byte that differs.
- **What the end opened stays open**, also slips written since.
- **While it is read again, the line and the rating stand**, and count, as if it were still closed.
- **Every time counts** towards the year's shelf, one's own and the club's, in the year it was.
- **Put down the second time, a book is still read**: it goes back to the last time it was finished. The one that was put down is only in the export. Reading it again can also be undone, for a tap by mistake.
- "I wasn't done" is something else than "read it again": it opens the same time where it was.

## Goodreads

Goodreads has no API any longer, and doesn't say what is in the file it exports. What is known, from a small real file on 2026-12-29 and other programs that read it:

| | |
| --- | --- |
| Columns | Read by their names: some have come and gone (*Average Rating* wasn't in the real one) |
| My Rating | `4.0`, in older files `4`; quarters occur; `0` is none |
| ISBN | `="9789100000000"`, to be kept as text by a spreadsheet; `=""` when there is none |
| Days | `2026/12/28`. *Date Read* is often empty, also for books that were read |
| Read Count | How many times, but there is only one day |
| Exclusive Shelf | `read`, `currently-reading`, `to-read`, or one of the reader's own, such as `dnf` |
| Reviews | HTML, with line breaks as `<br/>`. The real file had none, so this is from others |

- **It is shown before it is saved**, with what can't come along and why. Nothing is kept in between: the file is sent twice.
- **What is on the shelf already wins**, so the same file twice makes no doubles. Only a book one *wanted* to read moves on.
- **Reviews are only for their reader**, in a column of their own, until they [share one](#the-longer-text). They were written for somewhere else, and may tell the end.
- **It is no news**: a book that is brought along has no time in the talk. Ratings are seen by everyone, like all ratings.
- **Quarters are rounded up** to the next half, and the page says so when there are any.
- **The books are made from the file, not looked up**, or a big shelf would be hundreds of questions to Libris and Open Library. Covers come afterwards by ISBN, one every few seconds (Open Library allows a hundred in five minutes); a restart ends that. The rest, a cover that is missing too, is looked up when somebody opens the book.
- **The language is taken from the ISBN** (91 is Swedish, 0 and 1 English). Without it *Dune* got the Swedish series, as a Swedish edition has the same title.
- Two editions of a book in the file are one book here; the one that was read last is taken.

## Audiobookshelf

A reader connects their own server with its address and an API key (Audiobookshelf 2.26 or later), and the bookmark follows what they listen to. Apps such as AudioBooth report to the same server, so they need nothing of their own. Built against and tried with a real 3.0.1 and made-up books.

- **Only read from.** `/api/me` has how far the user has come in everything; a book's title, writer and tracks are asked for once. Asked every ten minutes and when the app is opened.
- **Tracks aren't chapters.** With as many tracks as chapters, or up to five more, they are counted one by one, without the intro. Those that can't be told apart are put first. Otherwise it goes by the time, and stays a twentieth of the book behind. The rule is the app's own: too late rather than too early, as a chapter too many opens what the others wrote there. All of it is in [place.ts](../../apps/hundora/src/server/place.ts).
- **The number of chapters is asked about**, never filled in from the file without a yes.
- **The bookmark only moves forward.** Hearing a passage again takes nothing back, and somebody who has read on in the paper book isn't pulled back. When a reader puts it back by hand it stops following until they say so.
- **At the end it asks** what one thought, on the front page. That can be turned off, and then the book is shelved by itself.
- **What was finished before isn't brought along by itself.** It can be, in the same way as from Goodreads. A book nobody has listened to for sixty days isn't put on the night table either.
- **Friends see the book and the chapter**, as when it is moved by hand, and never that it was listened to, where or when.
- **The key is encrypted** with the session secret, as in Recept, and never sent back or exported. A new session secret means connecting again. A key that is refused isn't tried again.
- **The server can't be made to look around at home.** An address that a user gives is only asked if it is on the internet, checked when the connection is made, never sent on, and only over https. That guard was Recept's and is now in server-kit ([outside.ts](../../packages/server-kit/src/outside.ts)). An Audiobookshelf beside Hundöra on the same network has to be named in `AUDIOBOOKSHELF_TRUSTED`.

Others, looked at on 2026-12-29:

| | |
| --- | --- |
| Hardcover | An open API, in beta, with OAuth and with readings in it. Possible, for those who are there |
| KOReader | E-readers can send how far one has come to a server of one's own choice, in percent, with the file's fingerprint in place of a title. Possible, but each book has to be paired by hand |
| StoryGraph | No official API |
| Kindle, Storytel, BookBeat, Nextory | No open API was found |

## The four

Up to four books in an order of one's own, seen by everyone like the ratings, on a page for each reader. The front page shows one friend's, another each day, once they have chosen all four. They needn't have been read here.

## Hearts

- One for each person and line, never on one's own. How many there are is told only to those who may read the line, and one that is held back can't be liked: the answer is the same as if there were no line.
- **A heart is for what the line said.** When it is changed, the hearts go.
- **The line most like becomes the placard** when neither the club nor the admin has written one, from two hearts, with its writer's name. Never one that gives the end away, whoever has liked it, and not one from somebody who put the book down.

## Removing a person

The admin can take somebody out of the whole installation. That is not the same as when somebody deletes themselves, which takes everything they wrote.

- **What they wrote stays, without a name.** It is moved to a new reader who is nobody ([remove.ts](../../apps/hundora/src/server/remove.ts)), and then the old one is deleted. So everything that isn't moved on purpose goes with them, in tables to come too, and the number that an old page may show beside their name belongs to nobody.
- **Moved:** slips, and ratings, stamps, lines and longer texts of closed books, lists that others see, and what they wrote on others' lists. **Deleted:** the cookie's and link's secret, passkeys, their account from Pocket ID here, private lists, goals, the four, the stamp drawer, reviews from Goodreads, earlier times, days, hearts they gave.
- **Reviews they linked to stay**, added by nobody, as when somebody deletes themselves; the admin can change them. They go only when what the person wrote is deleted too.
- **Slips are still for those in the club**, and held back as before. `gone_from` remembers which clubs, as nobody isn't a member of any.
- **Their clubs get new links.** The admin can choose to delete what they wrote as well.
- **The name can still be in what others typed**, such as "at X's place" for a meeting, and in backups until those are gone.
- Somebody in the admin group gets a new, empty shelf if they sign in again: take them out of the group in Pocket ID first.

## Series

Tried on 2026-12-28 with some 30 Swedish and English titles:

| | Swedish series | English series |
| --- | --- | --- |
| Libris | Often a name, but mixed with publishers' series (*Månpocket*), and the number is nearly always missing | The same |
| Open Library | Only a few (*Millennium*) | Most well-known ones, with numbers and covers |
| Wikidata | 8 of 10 whole, with Swedish titles and numbers, also in-between books | Many of those Open Library lacks |

- **Wikidata is asked first for a Swedish book, Open Library first for an English one**, and the other after it. Libris isn't used for this. Only title and language are sent. A series counts only when it has a book with the same title *and* writer.
- **A translation that has none is looked for by its original title** (2026-12-29). *Hembiträdet* is in no catalogue's series, but *The Housemaid* is. A record of a volume ("Dune, 2, Messias") says nothing about the first book. The parts get their Swedish titles from Libris, which has the original title of each; one that isn't translated keeps its English one. The series is called what its first book is only when Libris says so, else it keeps the English name.
- **For a Swedish book the English series is looked up as well**, and the one with the most books is used: of *Dune* Wikidata knows two in Swedish, Open Library six in English.
- **The book's page shows the other books**, each a tap away, and asks for the series of a book that has none, at most once a week. One that a reader has taken out isn't put back.
- **The series comes along when a book is added**, and all its parts become books here, so that the next one can be put on the pile. Wikidata has no covers; one is looked for when somebody opens the book.
- **Anybody in a club can correct a series, or put one together**, and everyone sees the same one. A catalogue never overwrites that. A book is in one series at most.
- **Whole numbers are the series**; 1.5 is shown but not needed for it to be complete.
- **Which part somebody is on is only sent to their friends.** That they have finished a book is seen by everyone who sees the talk, as before.
- **The back of a later part is folded on the server** until the parts before are finished. A reader can unfold one at a time by asking for it. The texts come only from Libris and Open Library and can't be written in the app, or they would be a way around the slips ([what a book is about](#what-a-book-is-about)).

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

## Thinking a book through

For somebody who wants to learn to review: a few steps when the book is closed, from its page or from the end of the ritual. All of it is optional and can be left at any time.

1. **What did you recognise?** Cards with devices many stories use, eight at a time, dragged to one side or the other. There are 25, written by us, the same for every book.
2. **Does the book follow the device, or turn it around?** That says more than whether it is there.
3. **What do you think, why, and where does it show?** Three halves of a sentence.
4. **What others have noticed**, only for books with checked facts (Dune, for now). Every other book skips the step.
5. **A draft in one's own words.** Put on its place it becomes the longer text on the book's page, and the reviews that lay blurred can be read. Kept to oneself it is only on one's own page.

- **No right answers.** A fact is marked as known, one reading, or disputed, and has where it was read. An opinion can't be wrong.
- **One's own first.** What others thought and what is known come after, so that one thinks before one reads. On the book's page nothing is blurred: nobody has to write to be allowed to read.
- **Facts are written by hand** ([facts.ts](../../apps/hundora/src/server/facts.ts)). Looked at on 2026-12-30: Wikidata has what inspired some 600 books and not Dune's tie to Star Wars; TV Tropes answered a program with a refusal. A language model would make some of it up.
- **Nothing about how a book ends**, and none of it is sent before the reader has finished.
- What a reader had already written there is kept: the draft goes under it, and taking the draft back puts the old text back.

## Drawing a book

For somebody who can't choose: the books they want to read, face down in a hand, and one is pulled up ([Draw.tsx](../../apps/hundora/src/client/pages/Draw.tsx)).

- **Chance alone decides.** No taste profile and no suggestions worked out from what somebody has read: with few readers it would be guessing, and a card that is drawn is more fun. The deck is shuffled before anybody touches it, so the card one takes matters.
- **Two draws more, and never the same book.** After that it only says that this is the one; "Inte i dag" is always there, and nothing is saved until somebody starts reading.
- **It works alone**, as things should while few use the app.
- Shaking the phone was passed over: an iPhone asks for permission first.

## Hot in the world

What people outside are reading just now, on the front page and on the search page until something is typed. Sources looked at on 2026-12-29:

| | What it has | Used |
| --- | --- | --- |
| Open Library's trending lists | Open, no key: a hundred works for the day, week, month and year | Yes |
| New York Times' bestsellers | An API that needs a key. American sales. Its terms weren't read | Not yet |
| Hardcover | An API that needs a key | Not yet |
| Swedish sales lists | Found only as reports in PDF, by quarter and year | No |
| Goodreads | Its terms forbid automatic collection | No |

- **Only what stands higher this week than over the year.** The raw lists are topped by the same few self-help books all year round. All of it is in [catalogue.ts](../../apps/hundora/src/server/catalogue.ts).
- **The Swedish edition, else the English, else not at all.** The work's own title can be in any language, or a remark somebody left there. That takes two searches, one for each language.
- **One book for each author**, or one film fills the row with a whole series.
- **It is the readers of Open Library**, not the world's sales, and the page says so. They are mostly English-speaking, and there is little that is Swedish.
- **Asked for at start and then twice a day at most**, for everybody together (the answer took some ten seconds). What was there last stays if there is no answer; with none at all the row isn't shown. Nothing about any reader is sent.
- **A book is added when somebody opens it**, as from a search.
- **The demo doesn't have it**, as it calls nobody.

## Made by hand

Turning the last page, putting the book on the shelf, handing a paper book over, laying a slip and ordering a ranked list or the four are done by dragging. Each can also be done with a button and with the keyboard, and without motion for those who have asked for that. The book is saved when it is shut; every step after that saves by itself and can be skipped. Putting a book down is as short as finishing one.

## The look

Not [Skymning](skymning-depth.md): flat colour, big type (Familjen Grotesk) and folded corners. A page is built of *tones*, blocks with a ground, an ink and the colour of the fold ([tokens.css](../../apps/hundora/src/client/ui/tokens.css)). In dark mode the big blocks go deep, while small things (slips, faces, bookmarks) keep their colour. Only Skymning's token names are used, so the shared parts follow along.

## Left out so far

Notifications other than those one asks the clock for, envelopes to those who come after, dictation, new releases, and asking again after a month.

## Open

- Dragging has only been tried with a mouse and an emulated phone.
- Passkeys haven't been tried on a real phone ([passkeys.md](passkeys.md)).
- A club that reads one book in two languages: two books today, with separate slips.
- Goodreads: tried with a real file of four books, without reviews, days or a shelf of one's own in it. A big one hasn't been tried.
- Audiobookshelf: AudioBooth itself hasn't been tried, nor a server with other people's books in it, where tracks are named in all kinds of ways.
- An earlier time can't be added or corrected afterwards, only the latest.
- A Swedish and an English edition are two books, so a series read in both languages is two series.
- There is no history of who changed a series, and no way to undo it but to change it back.
- Swedish books have hardly any readers' ratings from elsewhere. Hardcover has an API, but it needs a key, and how well it knows Swedish books hasn't been tried.
- Paper books: there is no page with all that a club has; they are found by searching and on the book's page.
- The link by ISBN has been opened at one library only. Other systems' are as the database has them.
- About one public library in twelve says what is in. For the others there is only the link.
- Hot in the world has hardly any Swedish books. No open source for those was found.
- Not listed in the portfolio.
- **The menu hung mid-screen on an iPhone** (2026-12-31), as far up as a keyboard is tall, on the front page after a reading was saved. Scrolling didn't bring it down. The likely cause: the page number was still being typed when the corner was folded, so the field was taken away and the page changed with the keyboard up. The field is now left first, and is taken away when the keyboard has gone ([keyboard.ts](../../apps/hundora/src/client/ui/keyboard.ts)). Not confirmed on a phone. If it comes back, the next step is to let the page scroll inside a box above the menu.
