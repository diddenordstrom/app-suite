# Hundöra

A book club for friends ("dog-ear" in Swedish). A club reads the same book, writes slips to each other in it, and nobody sees further than they have read. It works for one person too, as a reading diary. Built on the app-suite stack (Hono + React/Vite PWA + SQLite/Drizzle, one Docker image).

## Run locally
`cp .env.example .env` (if missing), `npm install`, `npm run dev:hundora` in the root → http://localhost:5270. Dev mode signs you in as the admin. To come in as somebody else, open a club's invite link in a private window. `/demo` gives a club in the middle of a book.

## How it works
- **Getting in.** A club's link (`/in/<code>`) and a name. The phone gets a long-lived signed cookie. After the first slip or rating the app asks once whether to save a passkey; the other way back is a personal link (`/api/recover/<token>`), which can also be pasted into the app. The admin signs in with Pocket ID and must be in the admin group.
- **Friends and everyone.** Friends are those one shares a club with. Slips are for friends, ratings and one-liners for everyone who is in a club. Someone who is in no club sees only their own shelf.
- **Held back.** A slip lies at a chapter (or at a percentage until somebody has filled in the number of chapters). Its text is sent only to a reader who has finished that chapter; a folded slip only to one who has finished the book, its writer included. The rule is in `src/server/hold.ts`, and `hold.test.ts` looks for the text in every answer the server gives.
- **Closing a book.** The ritual, in six steps, with the quick log on one page as a shortcut from it. The book is saved when it is shut; each step after that saves by itself and can be skipped. Whatever is dragged can also be tapped or done with the keyboard.
- **Stamps and longer texts.** One or two stamps on a book, of twelve words or one's own (`src/server/stamps.ts`), and a longer text under the line, fetched when somebody asks to read it all. What gives the end away is held back like the line.
- **Paper books.** A loan card for each: who bought it, who has it, who is next, handed over by dragging. Seen only by the clubs its owner has turned on (`src/server/loans.ts`).
- **The library.** Whether a book is in at one's own library, from Libris and the library itself, and how far a book would reach in the club without anybody buying it (`src/server/library.ts`). Only a link leads on; nobody else sees which library one has chosen.
- **Reading again.** Each time is kept with its days, beside one rating and one line per reader and book. Earlier ratings are sent only to their reader.
- **From Goodreads.** The file it exports (`src/server/goodreads.ts`), shown before it is saved. Reviews stay private until their reader shares one.
- **From Audiobookshelf.** A reader connects their own server with an address and an API key, and the bookmark follows what they listen to, in AudioBooth or any other app that plays from it (`src/server/listening.ts`, and `place.ts` for tracks and chapters).
- **The four and hearts.** Four books of one's own choice on a page for each reader, and hearts on one-liners; the one most like can become the placard (`src/server/hearts.ts`).
- **Removing somebody.** The admin can take a person out of the whole installation, under Jag. What they wrote stays, without a name (`src/server/remove.ts`).
- **The month's book.** Members take turns, one month each (`src/server/turns.ts`), and write a placard. One meeting at a time, with who is coming.
- **Lists.** Seen by oneself, a club or everyone; others can be let in to add, and the owner can rank them by hand. Every club has "Nästa bok?" (`src/server/lists.ts`).
- **The year's shelf.** A goal as empty places on a shelf, private until it is shown to a club, and a goal the club has together that says nothing about anyone's own (`src/server/goals.ts`).
- **The numbers and the diary.** Books this year out of all, every time one was finished, and the hearts one's lines got; only for oneself (`src/server/diary.ts`).
- **The day's reading.** A goal in minutes, a clock, and days in a row. Open the book, pull the bookmark, fold the corner on the page where you stopped (`src/server/today.ts`, `src/client/pages/Read.tsx`).
- **Thinking a book through.** Devices one recognises, what one thinks and why, and a draft; the others' reviews after one's own. Facts for a book are added by hand in `src/server/facts.ts`.
- **Statistics.** This year and always: how long a book takes, how many at once, how many get finished, pages, ratings, weekdays and more, counted from one's own logging (`src/server/statistics.ts`).
- **Hot in the world.** What climbs this week at Open Library, in Swedish or English (`src/server/trending.ts`).
- **Drawing a book.** One of those one wants to read, by chance, from a hand of cards (`src/client/pages/Draw.tsx`).
- **Series.** Found in Wikidata and Open Library, for a translation by its original title, or put together by hand, with how far one has come. The backs of later parts are folded (`src/server/series.ts`).
- **What others think.** Reviews in papers and blogs, linked to by hand with a rating and a short quote, and the ratings of Open Library's readers (`src/server/reviews.ts`).
- **What a book is about.** Its back and its original title, from Libris and Open Library (`src/server/about.ts`); that of a later part in a series is folded.
- **What was found before.** Every answer from the catalogues is kept and shown first; they are asked after a second (`src/server/saved.ts`).
- **Finding books.** Libris and Open Library, put together to one list (`src/server/catalogue.ts`), or by hand. Covers are fetched by the server and kept in the database; a book without one gets a cover drawn from its title.

## Layout
`src/server` Hono API (`routes/`, `hold.ts`, `reading.ts`, `clubs.ts`, `turns.ts`, `lists.ts`, `goals.ts`, `series.ts`, `goodreads.ts`, `import.ts`, `library.ts`, `listening.ts`, `loans.ts`, `place.ts`, `remove.ts`, `reviews.ts`, `stamps.ts`, `verdicts.ts`, `catalogue.ts`, `about.ts`, `marc.ts`, `saved.ts`, `trending.ts`, `diary.ts`, `statistics.ts`, `today.ts`, `demo.ts`) · `src/client` React PWA (`pages/`, `ui/` = the look, covers and dragging) · `src/shared` types and telling books apart.

Why things are as they are: [docs/decisions/hundora.md](../../docs/decisions/hundora.md) and [docs/decisions/passkeys.md](../../docs/decisions/passkeys.md).
