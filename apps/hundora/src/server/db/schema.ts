import { authTables, passkeyTables, pushTables } from "@homelab/server-kit";
import { WAYS, type Found, type SeenTrope, type SetStamp } from "../../shared/api";
import { blob, foreignKey, index, integer, primaryKey, real, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

/** Pocket ID users: the admin. Everybody else is only a reader. */
export const { users, sessions } = authTables();

/** A person: a name and a secret. The same secret sits in the phone's cookie and in the recovery link. */
export const readers = sqliteTable("readers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  token: text("token").notNull().unique(),
  userId: integer("user_id").unique().references(() => users.id, { onDelete: "set null" }),
  createdAt: integer("created_at").notNull(),
  /** Not a person any longer: what somebody who was removed had written, without their name (remove.ts). */
  removedAt: integer("removed_at"),
});

export const { passkeys } = passkeyTables(readers);

export const clubs = sqliteTable("clubs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  /** The month ("2027-01") that belongs to whoever is first in the queue (turns.ts). */
  turnMonth: text("turn_month").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const memberships = sqliteTable("memberships", {
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  /** The host can remove people. When a host leaves, whoever has been there longest takes over. */
  host: integer("host", { mode: "boolean" }).notNull().default(false),
  /** Place in the queue to choose a book: lowest is next. */
  turn: integer("turn").notNull(),
  joinedAt: integer("joined_at").notNull(),
}, (t) => [primaryKey({ columns: [t.clubId, t.readerId] }), index("memberships_reader").on(t.readerId)]);

/** One row per title and author, not per edition: the edition's number of chapters is close enough to share. */
export const books = sqliteTable("books", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Title and author without case, accents or subtitle, so the same book isn't added twice (shared/bookkey.ts). */
  key: text("key").notNull().unique(),
  title: text("title").notNull(),
  author: text("author").notNull(),
  year: integer("year"),
  language: text("language"),
  source: text("source", { enum: ["libris", "openlibrary", "manual", "wikidata", "goodreads", "audiobookshelf"] }).notNull(),
  /** Open Library's work ("OL1265023W"), where more covers are found. */
  work: text("work"),
  /** Unknown until a reader fills it in; without it, positions are percent. */
  chapters: integer("chapters"),
  /** The admin's placard, for a club that hasn't written its own. */
  placard: text("placard"),
  /**
   * What the back of the book says, from Libris or Open Library: null until it has been asked for, empty when there is nothing.
   * No reader can write it, or it would be a place for what the slips hold back.
   */
  blurb: text("blurb"),
  /** Where the back comes from, what the book is called in the language it was written in, and when that was last asked for (about.ts). */
  blurbFrom: text("blurb_from", { enum: ["libris", "openlibrary"] }),
  original: text("original"),
  aboutAt: integer("about_at"),
  /** About how many: the middle one of the editions, since they differ. A reader can say how many their own has. */
  pages: integer("pages"),
  /** When its series was last looked for, so that a book without one isn't asked about at every visit. */
  seriesAt: integer("series_at"),
  /** What Open Library's readers have given it, in half bookmarks, how many they are, and when they were last asked. */
  worldRating: real("world_rating"),
  worldCount: integer("world_count").notNull().default(0),
  worldAt: integer("world_at"),
  addedBy: integer("added_by").references(() => readers.id, { onDelete: "set null" }),
  createdAt: integer("created_at").notNull(),
});

/** Cover pictures, kept here so that readers' phones never call Open Library. */
export const covers = sqliteTable("covers", {
  bookId: integer("book_id").primaryKey().references(() => books.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  /** When it was put there: in the picture's address, so that a changed cover isn't taken from a cache. */
  setAt: integer("set_at").notNull(),
});

/**
 * What the catalogues have answered, kept for good so that the same book is found here the next time (saved.ts). Not
 * books of ours: nobody has added them. Nothing says who looked.
 */
export const foundBooks = sqliteTable("found_books", {
  key: text("key").primaryKey(),
  found: text("found", { mode: "json" }).$type<Found>().notNull(),
  /** What a translation was asked for as: "the housemaid" for "Hembiträdet". */
  also: text("also"),
});
/** The small covers that have been shown in a search, by Open Library's number. */
export const foundCovers = sqliteTable("found_covers", {
  id: integer("id").primaryKey(),
  type: text("type").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
});

/** A review somewhere else, in a paper or a blog, put here by a reader: a rating, a short quote and the link, never the text. */
export const reviews = sqliteTable("reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  addedBy: integer("added_by").references(() => readers.id, { onDelete: "set null" }),
  /** The paper or the blog. */
  outlet: text("outlet").notNull(),
  critic: text("critic"),
  /** Half bookmarks: 1 to 10. Many reviews give none. */
  rating: integer("rating"),
  quote: text("quote"),
  /** The quote gives the end away: held back like a one-liner. */
  spoils: integer("spoils", { mode: "boolean" }).notNull().default(false),
  url: text("url").notNull(),
  createdAt: integer("created_at").notNull(),
}, (t) => [unique("reviews_once").on(t.bookId, t.url)]);

export const READING_STATUS = ["want", "reading", "finished", "given_up"] as const;

/**
 * A reader and a book: where they are in it now, and the one rating and the one line they have about it. Reading it
 * again goes on in the same row; what the time before was is kept in `past_readings`.
 */
export const readings = sqliteTable("readings", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  status: text("status", { enum: READING_STATUS }).notNull(),
  /** Which time this is. Above 1 it has been finished before, and all that the end opened stays open. */
  nth: integer("nth").notNull().default(1),
  /** How far: finished chapters when the book has a number of chapters, else percent. */
  pos: integer("pos").notNull().default(0),
  /** The page with the dog-ear, for a book that is followed by its pages. `pos` goes with it, and is what opens slips. Null once it has been moved in another way. */
  page: integer("page"),
  byPage: integer("by_page", { mode: "boolean" }).notNull().default(false),
  /** `pos` just before the book was finished: what was held back until then. */
  posBefore: integer("pos_before"),
  startedOn: text("started_on"),
  endedOn: text("ended_on"),
  /** `endedOn` is the first day of a month or a year, and that is all that is known. */
  endedAbout: text("ended_about", { enum: ["month", "year"] }),
  /** Half bookmarks: 1 to 10. */
  rating: integer("rating"),
  /** One or two, in the order they were set. A word of the app's own is its key, one's own is its text. */
  stamps: text("stamps", { mode: "json" }).$type<SetStamp[]>().notNull().default([]),
  guess: text("guess"),
  line: text("line"),
  lineSpoils: integer("line_spoils", { mode: "boolean" }).notNull().default(false),
  /** All they had to say, under the line, and a mark of its own: a line can keep quiet about what the text gives away. */
  longer: text("longer"),
  longerSpoils: integer("longer_spoils", { mode: "boolean" }).notNull().default(false),
  /** A review brought along from Goodreads. Its reader's alone, until they share it as `longer`. */
  note: text("note"),
  /** In the edition they have, when they have said so. Only for their own statistics. */
  pages: integer("pages"),
  /** When it was finished or given up, for the feed; null for one that was brought along, which is no news. While it is read again: when it was last finished. */
  endedAt: integer("ended_at"),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.bookId] }), index("readings_book").on(t.bookId), index("readings_ended").on(t.endedAt)]);

/** The stamps a reader has made, kept for next time. Their friends can use them too, but for one that gives an end away. */
export const ownStamps = sqliteTable("own_stamps", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  spoils: integer("spoils", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.text] })]);

/** The times before the one in `readings`. The rating is what it was that time, and only its reader ever gets it. */
export const pastReadings = sqliteTable("past_readings", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  nth: integer("nth").notNull(),
  status: text("status", { enum: ["finished", "given_up"] }).notNull(),
  startedOn: text("started_on"),
  endedOn: text("ended_on"),
  /** `endedOn` is the first day of a month or a year, and that is all that is known. */
  endedAbout: text("ended_about", { enum: ["month", "year"] }),
  rating: integer("rating"),
  endedAt: integer("ended_at"),
}, (t) => [primaryKey({ columns: [t.readerId, t.bookId, t.nth] }), index("past_readings_ended").on(t.endedAt)]);

/** Where a reader was at the end of each day they read, for the bars in the ritual. */
export const progress = sqliteTable("progress", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  nth: integer("nth").notNull().default(1),
  day: text("day").notNull(),
  pos: integer("pos").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.bookId, t.nth, t.day] })]);

export const slips = sqliteTable("slips", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  /** Same unit as readings.pos. */
  pos: integer("pos").notNull(),
  text: text("text").notNull(),
  /** Folded: nobody reads it, not even its writer, until they have finished the book. */
  folded: integer("folded", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("slips_book").on(t.bookId, t.pos)]);

/** A book chosen for a month, with the chooser's placard. */
export const picks = sqliteTable("picks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
  readerId: integer("reader_id").references(() => readers.id, { onDelete: "set null" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  placard: text("placard"),
  why: text("why"),
}, (t) => [unique("picks_month").on(t.clubId, t.month)]);

export const meetings = sqliteTable("meetings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  place: text("place"),
  /** "Read to here", in the unit of the month's book. */
  readTo: integer("read_to"),
}, (t) => [index("meetings_club").on(t.clubId, t.date)]);

export const attendance = sqliteTable("attendance", {
  meetingId: integer("meeting_id").notNull().references(() => meetings.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.meetingId, t.readerId] })]);

export const SEE = ["me", "club", "all"] as const;

/** A list of books: somebody's own, or a club's "Nästa bok?", which has no owner and is there from the start. */
export const lists = sqliteTable("lists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerId: integer("owner_id").references(() => readers.id, { onDelete: "cascade" }),
  /** The club whose "Nästa bok?" this is. */
  nextFor: integer("next_for").unique().references(() => clubs.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  see: text("see", { enum: SEE }).notNull().default("me"),
  /** The club that sees it when `see` is "club". A club that is gone leaves the list to its owner alone. */
  clubId: integer("club_id").references(() => clubs.id, { onDelete: "set null" }),
  othersAdd: integer("others_add", { mode: "boolean" }).notNull().default(false),
  ranked: integer("ranked", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [index("lists_owner").on(t.ownerId), index("lists_club").on(t.clubId)]);

export const listBooks = sqliteTable("list_books", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  listId: integer("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  /** Whoever added it. */
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  why: text("why"),
  /** Its writer says that it gives the end away: held back like a one-liner. */
  whySpoils: integer("why_spoils", { mode: "boolean" }).notNull().default(false),
  /** Written while everyone saw the list. Otherwise it was meant for friends, also when the list is opened later. */
  toAll: integer("to_all", { mode: "boolean" }).notNull().default(false),
  place: integer("place").notNull(),
  addedAt: integer("added_at").notNull(),
}, (t) => [unique("list_books_once").on(t.listId, t.bookId)]);

/** How many books somebody wants to finish in a year. Only they know, unless they show it to a club. */
export const goals = sqliteTable("goals", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  target: integer("target").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.year] })]);

/** The clubs a year's shelf is shown to. */
export const goalClubs = sqliteTable("goal_clubs", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.readerId, t.year, t.clubId] })]);

/** A club's goal together: a number somebody in it chose, never put together from the members' own. */
export const clubGoals = sqliteTable("club_goals", {
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  target: integer("target").notNull(),
}, (t) => [primaryKey({ columns: [t.clubId, t.year] })]);

export const series = sqliteTable("series", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdAt: integer("created_at").notNull(),
});

/** A book is in one series at most. 1.5 is a book in between, which nobody has to read. */
export const seriesParts = sqliteTable("series_parts", {
  bookId: integer("book_id").primaryKey().references(() => books.id, { onDelete: "cascade" }),
  seriesId: integer("series_id").notNull().references(() => series.id, { onDelete: "cascade" }),
  num: real("num").notNull(),
}, (t) => [index("series_parts_series").on(t.seriesId, t.num)]);

/** Up to four books that somebody has chosen to say who they are, in their order. Seen by everyone, like the ratings. */
export const favourites = sqliteTable("favourites", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  place: integer("place").notNull(),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.readerId, t.place] }), unique("favourites_once").on(t.readerId, t.bookId)]);

/** Somebody likes somebody's line about a book. It goes when the line does, or becomes another (hearts.ts). */
export const hearts = sqliteTable("hearts", {
  writerId: integer("writer_id").notNull(),
  bookId: integer("book_id").notNull(),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
}, (t) => [
  primaryKey({ columns: [t.writerId, t.bookId, t.readerId] }),
  // The line follows its reading, also to somebody else (remove.ts).
  foreignKey({ columns: [t.writerId, t.bookId], foreignColumns: [readings.readerId, readings.bookId] }).onDelete("cascade").onUpdate("cascade"),
]);

/** The clubs somebody was in when they were removed: those who still see their slips. */
export const goneFrom = sqliteTable("gone_from", {
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.clubId, t.readerId] })]);

/** A reader's own Audiobookshelf. The key is encrypted, and never sent back. */
export const listening = sqliteTable("listening", {
  readerId: integer("reader_id").primaryKey().references(() => readers.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  keyEnc: text("key_enc").notNull(),
  /** Move the bookmark, put a new book on the night table, and ask what they thought when it is over. */
  moves: integer("moves", { mode: "boolean" }).notNull().default(true),
  shelves: integer("shelves", { mode: "boolean" }).notNull().default(true),
  asks: integer("asks", { mode: "boolean" }).notNull().default(true),
  checkedAt: integer("checked_at"),
  error: text("error", { enum: ["key", "away"] }),
  createdAt: integer("created_at").notNull(),
});

/** A book somebody has listened to there, as it was when they were last asked about. Only for the reader. */
export const heard = sqliteTable("heard", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  /** The book's number on that server. */
  itemId: text("item_id").notNull(),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  tracks: text("tracks", { mode: "json" }).$type<{ title: string; end: number }[]>().notNull(),
  time: real("time").notNull(),
  progress: real("progress").notNull(),
  finished: integer("finished", { mode: "boolean" }).notNull(),
  /** Tracks before chapter 1, when the reader has said how many. Null: worked out (place.ts). */
  skip: integer("skip"),
  /** Off when the reader has put the bookmark back themselves. */
  follow: integer("follow", { mode: "boolean" }).notNull().default(true),
  startedAt: integer("started_at"),
  /** When that server last heard of it. */
  at: integer("at").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.itemId] }), index("heard_book").on(t.readerId, t.bookId)]);

/** How long somebody wants to read in a day, and on which days (0 is Monday). Only they know. */
export const dayGoals = sqliteTable("day_goals", {
  readerId: integer("reader_id").primaryKey().references(() => readers.id, { onDelete: "cascade" }),
  minutes: integer("minutes").notNull(),
  days: text("days", { mode: "json" }).$type<number[]>().notNull(),
  /** Count what they listen to as well. */
  listens: integer("listens", { mode: "boolean" }).notNull().default(true),
});

/** What the goal was from a day on, so that a day keeps the colour it had when the goal is changed. */
export const dayGoalSteps = sqliteTable("day_goal_steps", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  day: text("day").notNull(),
  minutes: integer("minutes").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.day] })]);

/** A time with a book, taken with the clock. One that isn't over has no end, and is running when it has a `runningSince`. */
export const sittings = sqliteTable("sittings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").references(() => books.id, { onDelete: "set null" }),
  /** The day it began, also when it goes on past midnight. */
  day: text("day").notNull(),
  startedAt: integer("started_at").notNull(),
  runningSince: integer("running_since"),
  /** Up to the last pause. */
  seconds: integer("seconds").notNull().default(0),
  endedAt: integer("ended_at"),
  /** Written down afterwards, without the clock. */
  byHand: integer("by_hand", { mode: "boolean" }).notNull().default(false),
  /** Where the reader was when it ended, to be taken back, and how many pages it was. */
  posBefore: integer("pos_before"),
  pageBefore: integer("page_before"),
  pageAfter: integer("page_after"),
  /** Where they began, as the bookmark can be moved on the way, for a slip. */
  pageStart: integer("page_start"),
  /** What the reader asked to be told of this time: the day's goal, or so many minutes of their own. */
  ring: text("ring", { enum: ["goal", "timer"] }),
  /** For a timer: the seconds of this time when it is over, and how many minutes were set. It stands still in a pause. */
  ringAt: integer("ring_at"),
  ringMinutes: integer("ring_minutes"),
  rung: integer("rung", { mode: "boolean" }).notNull().default(false),
}, (t) => [index("sittings_reader").on(t.readerId, t.day)]);

/** What somebody has listened to on their Audiobookshelf, one row for each time there. Only for them. */
export const listened = sqliteTable("listened", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  /** Null when the book isn't here. */
  bookId: integer("book_id").references(() => books.id, { onDelete: "set null" }),
  day: text("day").notNull(),
  startedAt: integer("started_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  seconds: integer("seconds").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.sessionId] })]);

/** A paper book, with its loan card (loans.ts). Whoever put it in, or it was left to, decides which clubs see it. */
export const copies = sqliteTable("copies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  ownerId: integer("owner_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  /** The day it was given away for good. */
  givenOn: text("given_on"),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("copies_book").on(t.bookId), index("copies_owner").on(t.ownerId)]);

/** The lines on the card: everybody who has had it, the last one now. A line stays when its person is deleted, without them. */
export const copyHolders = sqliteTable("copy_holders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  copyId: integer("copy_id").notNull().references(() => copies.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").references(() => readers.id, { onDelete: "set null" }),
  /** Since when. Null: long ago. */
  since: text("since"),
  bought: integer("bought", { mode: "boolean" }).notNull().default(false),
  /** Their place in the queue before it came to them, for undoing. */
  queuedAt: integer("queued_at"),
}, (t) => [index("copy_holders_copy").on(t.copyId), index("copy_holders_reader").on(t.readerId)]);

export const copyQueue = sqliteTable("copy_queue", {
  copyId: integer("copy_id").notNull().references(() => copies.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  at: integer("at").notNull(),
}, (t) => [primaryKey({ columns: [t.copyId, t.readerId] }), index("copy_queue_reader").on(t.readerId)]);

/** The clubs that see somebody's paper books. None until they turn one on. */
export const copyClubs = sqliteTable("copy_clubs", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.readerId, t.clubId] })]);

/** The library somebody has chosen. Only they know which: it says where they live. */
export const readerLibraries = sqliteTable("reader_libraries", {
  readerId: integer("reader_id").primaryKey().references(() => readers.id, { onDelete: "cascade" }),
  /** Its mark in Libris. The addresses are asked for when they are needed. */
  library: text("library").notNull(),
  name: text("name").notNull(),
  town: text("town").notNull(),
});

/** How a member gets hold of a book the club has chosen. It goes when the club chooses another. */
export const pickWays = sqliteTable("pick_ways", {
  pickId: integer("pick_id").notNull().references(() => picks.id, { onDelete: "cascade" }),
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  way: text("way", { enum: WAYS }).notNull(),
}, (t) => [primaryKey({ columns: [t.pickId, t.readerId] })]);

/** What a reader thought through before they wrote about a book. Theirs alone: what they share is `readings.longer`. */
export const thoughts = sqliteTable("thoughts", {
  readerId: integer("reader_id").notNull().references(() => readers.id, { onDelete: "cascade" }),
  bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  /** The devices they recognised, and whether the book follows them or turns them around. */
  seen: text("seen", { mode: "json" }).$type<SeenTrope[]>().notNull().default([]),
  felt: text("felt").notNull().default(""),
  because: text("because").notNull().default(""),
  example: text("example").notNull().default(""),
  text: text("text").notNull().default(""),
  spoils: integer("spoils", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [primaryKey({ columns: [t.readerId, t.bookId] })]);

/** The devices that get notifications. They belong to a reader here, as most have no account. */
export const { pushSubscriptions, pushKeys } = pushTables(readers);
