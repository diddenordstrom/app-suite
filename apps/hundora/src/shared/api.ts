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
export const FEELS = ["chill", "fooled", "sleepless", "empty", "relieved", "talk"] as const;
export type Feel = (typeof FEELS)[number];
export const GUESSES = ["always", "end", "fooled"] as const;
export type Guess = (typeof GUESSES)[number];

export interface MyReading {
  status: Status;
  pos: number;
  startedOn: string | null;
  endedOn: string | null;
  rating: number | null;
  feel: Feel | null;
  guess: Guess | null;
  line: string | null;
  lineSpoils: boolean;
  /** A review from Goodreads. Only ever sent to the reader. */
  note: string | null;
  /** It has been finished before this time. */
  again: boolean;
  /** Those times, the latest first, with what the rating was. Only ever sent to the reader. */
  earlier: { endedOn: string | null; rating: number | null }[];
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
}
export interface SearchResult {
  /** Already here: somebody has added it. */
  books: BookBrief[];
  found: Found[];
  /** A catalogue didn't answer, so something may be missing. */
  partial: boolean;
}

/** A slip in a book. `text` is null while it is held back, and then the reason is that it lies further on or is folded. */
export interface Slip { id: number; by: Person; mine: boolean; pos: number; folded: boolean; text: string | null; at: number }
/** What someone thought in the end. `line` is null when there is none, or when it is folded for this reader. */
export interface Verdict { by: Person; friend: boolean; status: "finished" | "given_up"; rating: number | null; feel: Feel | null; line: string | null; lineHeld: boolean; hearts: number; hearted: boolean; at: number }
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
export interface ShelfBook { book: BookBrief; status: Status; pos: number; rating: number | null; line: string | null; endedOn: string | null }

export const SLIP_MAX = 90;
export const LINE_MAX = 120;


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
  mine: { book: BookBrief; pos: number }[];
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
  books: { book: BookBrief; nth: number; endedOn: string; rating: number | null }[];
  /** For oneself: which clubs see the shelf, and what they read together. */
  clubs: { id: number; name: string; members: number; shown: boolean; goal: ClubGoal | null }[];
  /** Years to look at. */
  years: number[];
  /** This year and the next one can be changed. */
  open: boolean;
}
export const GOAL_MAX = 365;
export const CLUB_GOAL_MAX = 5000;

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
