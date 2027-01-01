/** What the server sends. Text a reader hasn't reached is never in here, only that it exists (server/hold.ts). */

/** `gone`: somebody who was removed. The name is empty then, and the app says what it says. */
export interface Person { id: number; name: string; gone?: true }

export interface Me {
  authMode: "dev" | "oidc" | "demo";
  /** Signed in with Pocket ID. */
  signedIn: boolean;
  admin: boolean;
  me: Person | null;
  clubs: { id: number; name: string }[];
  mayStartClub: boolean;
  passkeys: number;
  /** An Audiobookshelf is connected. */
  listens: boolean;
}

export interface BookBrief {
  id: number;
  title: string;
  author: string;
  year: number | null;
  /** Null: not filled in yet, positions are percent. */
  chapters: number | null;
  /** The version of its picture, for the address; null when it has none and gets a drawn one. */
  cover: number | null;
}

export type Status = "want" | "reading" | "finished" | "given_up";
/** The app's own stamps, in the order they are offered. */
export const STAMPS = ["hooked", "cried", "laughed", "fooled", "cosy", "creepy", "heavy", "slow", "lost", "learned", "stays", "okay"] as const;
/** Those there were before. They stay on the books that have them, and aren't offered any longer. */
export const OLD_STAMPS = ["chill", "sleepless", "empty", "relieved", "talk"] as const;
export type StampKey = (typeof STAMPS)[number] | (typeof OLD_STAMPS)[number];
/** One's own words, and whether they give the end away. */
export interface OwnStamp { text: string; spoils: boolean }
export type SetStamp = { key: StampKey } | OwnStamp;
/** As others get it: without the words when they are held back. */
export type Stamp = SetStamp | { held: true };
/** Only the month or the year is known: the date is the first day of it. */
export type Roughly = "month" | "year" | null;
export const STAMP_MAX = 20;
export const STAMPS_EACH = 2;
/** What can be set beside the app's own: the reader's, and those of their friends. */
export interface StampDrawer { mine: OwnStamp[]; friends: string[] }
export const GUESSES = ["always", "end", "fooled"] as const;
export type Guess = (typeof GUESSES)[number];

export interface MyReading {
  status: Status;
  pos: number;
  startedOn: string | null;
  endedOn: string | null;
  endedAbout: Roughly;
  rating: number | null;
  stamps: SetStamp[];
  guess: Guess | null;
  line: string | null;
  lineSpoils: boolean;
  longer: string | null;
  longerSpoils: boolean;
  /** A review from Goodreads. Only ever sent to the reader. */
  note: string | null;
  /** Pages in the edition the reader has, when they have said so. */
  pages: number | null;
  /** The page with the dog-ear, when the book is followed by its pages. */
  page: number | null;
  byPage: boolean;
  /** What they wrote for themselves and haven't shared. */
  thought: string | null;
  /** It has been finished before this time. */
  again: boolean;
  /** Those times, the latest first, with what the rating was. Only ever sent to the reader. */
  earlier: { endedOn: string | null; endedAbout: Roughly; rating: number | null }[];
}

export interface Invite {
  club: string;
  clubId: number;
  from: string;
  /** Everybody in it, in the order they choose. */
  people: { name: string; month: string }[];
  meeting: string | null;
  book: BookBrief | null;
  /** Already in: no form. */
  member: boolean;
}

export interface Joined { clubId: number; name: string; month: string }

export interface Pick {
  month: string;
  by: Person | null;
  book: BookBrief;
  /** What the chooser wrote. */
  own: string | null;
  /** What hangs outside: the chooser's, else the admin's for the book, else the line people like best, else nothing and the title does. */
  placard: string | null;
  /** Whose line it is, when it is one. */
  lineBy: Person | null;
  why: string | null;
}
export interface Meeting { id: number; date: string; place: string | null; readTo: number | null; coming: Person[] }

export interface Club {
  id: number;
  name: string;
  inviteUrl: string;
  host: boolean;
  members: Person[];
  /** The book of this month, or the latest one while the next is being chosen. */
  pick: Pick | null;
  progress: { person: Person; pos: number; done: boolean }[];
  meeting: Meeting | null;
  turns: { person: Person; month: string; book: BookBrief | null }[];
  /** How many members have said how they get hold of the pick. */
  got: number;
  goal: ClubGoal | null;
  /** This year's shelves that members show the club. */
  shelves: { person: Person; year: number; target: number; count: number }[];
}

/** A book found in a catalogue, not added yet. Sent back as it is to add it. */
export interface Found {
  title: string;
  author: string;
  year: number | null;
  language: string | null;
  source: "libris" | "openlibrary";
  /** Open Library's work, for the covers of its other editions. */
  work: string | null;
  /** Open Library's number for the cover. */
  coverId: number | null;
  /** To look for a cover by when there is no number. */
  isbns: string[];
  /** A Swedish book that was found by the title it was written under: "Hembiträdet" for "the housemaid". */
  translated?: true;
}
/** What a book is about, for whoever wonders if it is the right one. */
export interface About {
  /** What it is called in the language it was written in, when this is a translation. */
  original: string | null;
  /** About how many pages, of the editions there are. */
  pages: number | null;
  /** The back of the book. Null when there is none, or when it is folded. */
  blurb: string | null;
  from: "libris" | "openlibrary" | null;
  /** It is a later part, and its back may give away those before: it is asked for by itself. */
  folded: boolean;
}
export interface SearchResult {
  /** Already here: somebody has added it. */
  books: BookBrief[];
  found: Found[];
  /** A catalogue didn't answer, so something may be missing. */
  partial: boolean;
  /** Which of the books that are here somebody has on paper, as far as the reader may see. */
  loans: { bookId: number; copyId: number }[];
  /** Somebody shows the reader their paper books, so that "nobody has it" says something. */
  lends: boolean;
}

/** A slip in a book. `text` is null while it is held back, and then the reason is that it lies further on or is folded. */
export interface Slip { id: number; by: Person; mine: boolean; pos: number; folded: boolean; text: string | null; at: number }
/** What someone thought in the end. `line` is null when there is none, or when it is folded for this reader. */
export interface Verdict { by: Person; friend: boolean; status: "finished" | "given_up"; rating: number | null; stamps: Stamp[]; line: string | null; lineHeld: boolean; longer: Longer; hearts: number; hearted: boolean; at: number }
/** Whether there is a longer text under the line. It is fetched by itself when somebody asks to read it all. */
export type Longer = "open" | "held" | null;
/** A review in a paper or a blog. `quote` is null when there is none, or when it is held back. */
export interface Review { id: number; outlet: string; critic: string | null; rating: number | null; quote: string | null; quoteHeld: boolean; spoils: boolean; url: string; mayEdit: boolean }
export const OUTLET_MAX = 60;
/** Short, since the review belongs to whoever wrote it. */
export const QUOTE_MAX = 160;
export const URL_MAX = 500;
/** Fewer ratings than this at Open Library say little about a book. */
export const WORLD_MIN = 10;
export interface Average { rating: number; count: number }

export interface BookPage {
  book: BookBrief;
  mine: MyReading | null;
  friends: Average | null;
  all: Average | null;
  slips: Slip[];
  verdicts: Verdict[];
  /** What the friends and the reader stamped it with, the most used first, out of how many who have closed it. */
  stamps: { counts: { stamp: SetStamp; count: number }[]; held: number; of: number };
  readers: { by: Person; pos: number; status: Status }[];
  /** What those outside think: the mean of the reviews that have a rating, and Open Library's readers when they are enough. */
  critics: Average | null;
  world: Average | null;
  reviews: Review[];
  mayReview: boolean;
  /** When the reader listens to it. Only ever sent to them. */
  heard: HeardBook | null;
  /** The admin's placard for the book, for everyone. */
  placard: string | null;
  admin: boolean;
  series: InSeries | null;
  /** On paper, in the clubs that the reader sees. */
  loans: LoanCard[];
  /** Only the one who added a book, and the admin, may correct its title. */
  mayEdit: boolean;
}
/** Opened by reading on: how many slips that were held back until now, and whose. */
export interface Opened { people: Person[]; count: number }

/** What the ritual tells when a book is closed. */
export interface Ending {
  from: string | null;
  to: string;
  unit: "day" | "week";
  counts: number[];
  /** The slips the reader folded for themselves, now open. */
  hidden: { pos: number; text: string }[];
  opened: Opened;
  /** Titles beside it on the shelf. */
  shelf: string[];
  /** The year's shelf with this book on it, for someone who has a goal for the year. */
  year: { year: number; target: number; titles: string[] } | null;
  /** The part that comes after, unless it is already being read or has been put down. */
  next: (InSeries & { book: BookBrief; wanted: boolean }) | null;
}
/** `page` of `pages`, when that is how the reader follows it. */
export interface OnPage { page: number; pages: number }
export interface ShelfBook { onPage: OnPage | null; book: BookBrief; status: Status; pos: number; rating: number | null; line: string | null; endedOn: string | null }

export const SLIP_MAX = 90;
export const LINE_MAX = 120;
/** As long as the longest review that comes along from Goodreads, so that any of them can be shared as it is. */
export const LONGER_MAX = 20_000;


/** Devices that many stories use. What they are called and what they mean is in the client's words (i18n/think.ts). */
export const TROPES = ["chosen", "traitor", "stranger", "triangle", "narrator", "mentor", "prophecy", "family", "enemies", "quest", "past", "town", "locked", "twist", "times", "ruler", "amends", "revenge", "growing", "monster", "house", "sacrifice", "forbidden", "detective", "perfect"] as const;
export type Trope = (typeof TROPES)[number];
export interface SeenTrope { trope: Trope; turned: boolean }
export interface Thoughts { seen: SeenTrope[]; felt: string; because: string; example: string; text: string; spoils: boolean }
/** `known`: said by somebody who knows, with where. `reading`: one way to read it. `disputed`: they don't agree. */
export interface Fact { trope: Trope | null; sure: "known" | "reading" | "disputed"; title: { sv: string; en: string } | null; text: { sv: string; en: string }; source: { name: { sv: string; en: string }; url: string } | null }
export interface Thinking { mine: Thoughts | null; facts: Fact[] }
export const THOUGHT_MAX = 300;

export interface FeedItem {
  /** "slip-12", "end-3-7": one of a kind in the feed. */
  id: string;
  by: Person;
  book: BookBrief;
  at: number;
  what: "slip" | "finished" | "given_up";
  /** Finished, and not for the first time. */
  again: boolean;
  /** For a slip: where, and the text once the reader has come there. */
  pos: number | null;
  folded: boolean;
  text: string | null;
  held: boolean;
  longer: Longer;
  /** How far the reader is, for "you are at chapter 6". */
  mine: number;
  rating: number | null;
  /** On a line that the reader may read. */
  hearts: number;
  hearted: boolean;
}
export interface Feed {
  people: number;
  items: FeedItem[];
  /** One book the friends and everybody see differently, or at least have rated both. */
  truths: { book: BookBrief; friends: Average; all: Average } | null;
}

export interface Home {
  picks: { club: { id: number; name: string }; pick: Pick | null; joined: boolean; next: { name: string; month: string; me: boolean } | null; meeting: Meeting | null }[];
  /** What the reader and their friends are reading. */
  night: { book: BookBrief; readers: number }[];
  nightPeople: number;
  /** The reader's own open books, last touched first. */
  mine: { book: BookBrief; pos: number; onPage: OnPage | null }[];
  popular: { book: BookBrief; rating: number | null; readers: number }[];
  verdicts: (Verdict & { book: BookBrief })[];
  /** What the reader is listening to, the latest first. */
  heard: HeardBook[];
  /** A friend's four, a new one each day. */
  four: { person: Person; books: BookBrief[] } | null;
}

export const PLACARD_MAX = 60;
export const WHY_MAX = 120;

export type See = "me" | "club" | "all";
export interface ListBrief {
  /** A number, or "want" and "together-3" for those that fill themselves. */
  id: string;
  kind: "own" | "next" | "want" | "together";
  /** Null for the ones that aren't somebody's own: the app names them. */
  title: string | null;
  by: Person | null;
  mine: boolean;
  see: See;
  club: { id: number; name: string } | null;
  ranked: boolean;
  othersAdd: boolean;
  mayAdd: boolean;
  count: number;
  /** The first few, for the pile. */
  books: BookBrief[];
  /** Whether the book that was asked about is in it. */
  has: boolean;
}
export interface Lists {
  mine: ListBrief[];
  clubs: ListBrief[];
  all: ListBrief[];
  /** Who a list can be shown to, and how many others that is. `all` is null for someone in no club. */
  audience: { clubs: { id: number; name: string; others: number }[]; all: number | null };
}
export interface ListItem {
  id: number;
  book: BookBrief;
  /** Null when they aren't a friend of the reader any longer. */
  by: Person | null;
  mine: boolean;
  why: string | null;
  /** There is a reason, but it gives the end away. */
  whyHeld: boolean;
  whySpoils: boolean;
  mayRemove: boolean;
  /** For what the club has read together. */
  month: string | null;
}
export interface ListPage extends ListBrief {
  items: ListItem[];
  /** For "Nästa bok?": whose turn it is. */
  next: { name: string; month: string; me: boolean; mayPick: boolean } | null;
  /** Books the club has read together or already chosen, which aren't suggested again. */
  taken: number[];
}
export const LIST_TITLE_MAX = 40;
export const LIST_WHY_MAX = 80;

/** What a club has read together in a year. `target` is what somebody in it chose, and has nothing to do with anyone's own. */
export interface ClubGoal { year: number; target: number; count: number }
export interface GoalPage {
  year: number;
  person: Person;
  mine: boolean;
  /** Null: none set for this year. */
  target: number | null;
  /** Finished in the year, in that order. */
  books: { book: BookBrief; nth: number; endedOn: string; endedAbout: Roughly; rating: number | null }[];
  /** For oneself: which clubs see the shelf, and what they read together. */
  clubs: { id: number; name: string; members: number; shown: boolean; goal: ClubGoal | null }[];
  /** Years to look at. */
  years: number[];
  /** This year and the next one can be changed. */
  open: boolean;
}
export const GOAL_MAX = 365;
export const CLUB_GOAL_MAX = 5000;

/** Finished books: this year, and in all. A book that was read twice is one book; `times` counts both. */
export interface Counted { year: number; thisYear: number; total: number }
/** What is on one's own page. Only ever sent to the reader. */
export interface Numbers extends Counted { times: number; want: number; lists: number; hearts: number }
export const DAY_GOAL_MAX = 600;
export interface DayGoal { minutes: number; days: number[]; listens: boolean }
/** A day in the calendar: the goal was reached, something was read, a day off, or nothing. */
export type DayMark = "met" | "read" | "off" | "none";
/** Where somebody is in a book, in each way there is to say it. */
export interface Place { book: BookBrief; pos: number; page: number | null; pages: number | null; byPage: boolean;
  /** What is left and the reader's own pace, once there is enough to go by. */
  ahead: { pages: number; perHour: number } | null }
/** What the reader asked to be told of. `at`: the seconds on the open clock when a timer is over. */
export type Ring = { what: "goal" } | { what: "timer"; at: number; minutes: number };
/** Today's reading. Only ever sent to the reader. */
export interface Today {
  /** The server's clock, as a phone's may be wrong. */
  now: number;
  goal: DayGoal | null;
  /** Read today, without what is open. */
  seconds: number;
  /** The clock that is running, or paused. `long`: it has run for so many hours that it was probably forgotten. */
  open: { id: number; place: Place | null; seconds: number; since: number | null; startedAt: number; long: boolean; ring: Ring | null } | null;
  streak: number;
  /** The last seven days, today last. */
  week: { day: string; mark: DayMark }[];
  /** The books that are being read, the last one first. */
  reading: Place[];
  /** What has just been ended, to be taken back. */
  last: { id: number; place: Place | null } | null;
}
/** Every time in a day, to be put right afterwards. Only ever sent to the reader. */
export interface ReadDay {
  day: string;
  /** The clock's and what was written by hand. What is open isn't here. */
  times: { id: number; bookId: number | null; title: string | null; minutes: number }[];
  /** From Audiobookshelf, and changed there. */
  heard: { title: string | null; minutes: number }[];
  /** What it could have been: what is being read first. */
  books: { id: number; title: string; page: number | null; pages: number | null; reading: boolean }[];
}
/** For the statistics: days, weeks and books by how long. */
export interface Habit {
  goal: DayGoal | null;
  streak: number;
  longest: { days: number; until: string };
  /** This month up to today. */
  month: { day: string; mark: DayMark; minutes: number }[];
  /** The last eight weeks, this one last. */
  weeks: { week: number; minutes: number }[];
  books: { book: BookBrief; minutes: number }[];
  /** Pages an hour, from the times that ended with a dog-ear. */
  pace: number | null;
}

export const PAGES_MAX = 9999;
/** What a reader's own logging adds up to, for a year or for always. A part is null when there is nothing to count. */
export interface Period {
  /** Different books that were finished, and that were put down and not read since. */
  finished: number;
  putDown: number;
  /** How long each time took, the shortest first, and the middle one. Only those with a first and a last day. */
  days: { middle: number; each: { book: BookBrief; nth: number; days: number }[] } | null;
  /** Books open at once: on an ordinary reading day, at the most and when, and how many of the days had one, two and so on. */
  atOnce: { mean: number; most: number; on: string; share: number[]; spans: { bookId: number; from: string; to: string }[] } | null;
  /** `known` of the `times` a book was finished have a number of pages. */
  pages: { total: number; known: number; times: number; each: number[]; thin: { book: BookBrief; pages: number }; thick: { book: BookBrief; pages: number } } | null;
  /** How many books got each rating, half a bookmark first. */
  ratings: { mean: number; counts: number[] } | null;
  /** Days on which the bookmark was moved, Monday first. */
  weekdays: number[] | null;
  stamps: { stamp: SetStamp; count: number }[];
  /** Books by the decade they came out, every decade from the first to the last. */
  decades: { from: number; counts: number[]; oldest: BookBrief; newest: BookBrief } | null;
  /** Those with more than one book. */
  authors: { author: string; count: number }[];
  again: { book: BookBrief; times: number }[];
}
/** Only ever sent to the reader. */
export interface Statistics extends Counted { habit: Habit | null; months: number[]; years: { year: number; count: number }[]; now: Period; always: Period }
/** Every time a book was finished, the latest first. `endedOn` is null when nobody knows the day. Only ever sent to the reader. */
export interface Diary extends Counted { times: { book: BookBrief; nth: number; endedOn: string | null; endedAbout: Roughly; rating: number | null }[] }
/** A line of one's own that somebody likes. */
export interface Liked { book: BookBrief; line: string; hearts: number }
/** A book the world reads just now. `here`: when somebody has added it. */
export interface Hot { found: Found; here: BookBrief | null }

export interface InSeries { id: number; name: string; num: number; total: number }
export interface SeriesPart {
  num: number;
  book: BookBrief;
  status: Status | null;
  pos: number;
  /** The back of the book, when the reader has finished the parts before. */
  blurb: string | null;
  /** There is one, but it may give away the parts before: it is asked for by itself. */
  blurbFolded: boolean;
  /** Friends who are here in the series. Never anybody else. */
  here: Person[];
}
export interface SeriesPage {
  id: number;
  name: string;
  /** Whole parts, 1 to `total`. The ones in between aren't needed. */
  total: number;
  read: number;
  complete: boolean;
  parts: SeriesPart[];
  mayEdit: boolean;
}
export const SERIES_NAME_MAX = 80;

/** Something in Goodreads' file that isn't taken: no title or author, a shelf that says nothing here, or another edition of a book in it. */
export interface NotTaken { title: string; why: "unreadable" | "shelf" | "twice"; shelf?: string }
export interface Import {
  /** What is, or would be, put on the shelf. */
  books: { title: string; author: string; year: number | null; status: Status; rating: number | null; endedOn: string | null; times: number; note: boolean; rounded: boolean }[];
  /** On the shelf already, and left as it is. */
  already: string[];
  not: NotTaken[];
}

export const FOUR = 4;
export interface Profile { person: Person; mine: boolean; friend: boolean; four: BookBrief[] }

/** For the admin: everybody who is here. */
export interface Someone { person: Person; clubs: string[]; me: boolean }

/** A book that is being listened to, and how its tracks are counted as chapters. */
export interface HeardBook {
  book: BookBrief;
  pos: number;
  /** When it was last listened to. */
  at: number;
  follow: boolean;
  /** The track that is playing, of how many. */
  track: number;
  tracks: number;
  /** Tracks before chapter 1. */
  skip: number;
  /** Counted track by track. Otherwise it is from the time, and a little behind. */
  exact: boolean;
  /** The number of chapters it seems to have, when the book has none yet. */
  suggested: number | null;
  /** Listened to the end, and waiting to be closed. */
  over: boolean;
}
export interface Listening { url: string; moves: boolean; shelves: boolean; asks: boolean; checkedAt: number | null; error: "key" | "away" | null; books: HeardBook[] }

/** A line on a loan card. `person` is null for somebody the reader doesn't get to know about, or who is gone. */
export interface CardLine { person: Person | null; since: string | null; bought: boolean; rating: number | null }
/** A paper book and its loan card, for somebody who may see it. */
export interface LoanCard {
  id: number;
  book: BookBrief;
  /** The clubs that see it now, of those the reader is in. None: only its owner and whoever has it. */
  clubs: string[];
  /** Everybody who has had it. The last one has it now, unless it was given away. */
  lines: CardLine[];
  queue: Person[];
  /** Whether it is the reader's own, and whether they have it. */
  own: boolean;
  here: boolean;
  /** Whose it is, when that is somebody else. */
  owner: Person | null;
  mayQueue: boolean;
  /** To say that it has come to the reader. */
  mayTake: boolean;
  /** Those it can be handed to, for whoever has it. */
  circle: Person[];
  /** The line that can be taken back: the last time it changed hands, for the two it was between. */
  undo: number | null;
  givenOn: string | null;
  /** How many of those who have had it have finished it. */
  read: number;
  /** A given book: what the club's paper books have done this year. */
  year: { club: string; copies: number; reads: number } | null;
  /** Where the reader is in it. */
  mine: { status: Status; pos: number } | null;
}
export interface PaperBooks {
  /** At the reader's, and the reader's own that are at somebody else's. */
  here: LoanCard[];
  away: LoanCard[];
  clubs: { id: number; name: string; shown: boolean; people: Person[] }[];
}

/** A library to choose. `shows`: it tells what is in; otherwise there is only a link to it. */
export interface LibraryChoice { id: string; name: string; town: string; shows: boolean }
/** Other versions of a book with the same title, which aren't counted with it. */
export interface OtherVersion { kind: "easy" | "comic" | "other" | "language"; editions: number; languages: string[]; pages: number | null; by: string | null; in: number; out: number }
export interface LibraryFound {
  /** Copies to borrow today, lent, neither (lost, ordered, on its way), and to be read there only. */
  in: number;
  out: number;
  away: number;
  stays: number;
  /** How many of those that are in stand in the stacks and are asked for at the desk. */
  stored: number;
  places: { place: string; in: number }[];
  languages: { language: "swe" | "eng"; in: number; out: number }[];
  versions: OtherVersion[];
  /** Some editions weren't asked about, or not answered for: there may be more. */
  more: boolean;
}
export interface LibraryAnswer {
  name: string;
  town: string;
  /** When it was asked. */
  at: number;
  /** The library's own page for the book when it is `direct`, else only the library's. */
  link: string | null;
  direct: boolean;
  /** An edition the library has, to look for there. */
  isbn: string | null;
  /** Whether it has the book at all, says Libris; null when that isn't known. */
  has: boolean | null;
  /** Null when the library doesn't say. */
  found: LibraryFound | null;
}

export const WAYS = ["have", "borrow", "listen", "buy"] as const;
export type Way = (typeof WAYS)[number];
/** A book a club has chosen, and how everybody gets hold of it. */
export interface PickPage { month: string; book: BookBrief; club: { id: number; name: string }; people: { person: Person; way: Way | null }[] }
/** How many a book would reach in a club without anybody buying it. What the library has is asked for by itself. */
export interface Reach { members: number; copies: Person[] }
