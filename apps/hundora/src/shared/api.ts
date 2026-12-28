/** What the server sends. Text a reader hasn't reached is never in here, only that it exists (server/hold.ts). */

export interface Person { id: number; name: string }

export interface Me {
  authMode: "dev" | "oidc" | "demo";
  /** Signed in with Pocket ID. */
  signedIn: boolean;
  me: Person | null;
  clubs: { id: number; name: string }[];
  mayStartClub: boolean;
  passkeys: number;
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

export interface Pick { month: string; by: Person | null; book: BookBrief; placard: string | null; why: string | null }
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
export interface Verdict { by: Person; friend: boolean; status: "finished" | "given_up"; rating: number | null; feel: Feel | null; line: string | null; lineHeld: boolean; at: number }
export interface Average { rating: number; count: number }

export interface BookPage {
  book: BookBrief;
  mine: MyReading | null;
  friends: Average | null;
  all: Average | null;
  slips: Slip[];
  verdicts: Verdict[];
  readers: { by: Person; pos: number; status: Status }[];
  /** Only the one who added a book, and the admin, may correct its title. */
  mayEdit: boolean;
}
/** Opened by reading on: how many slips that were held back until now, and whose. */
export interface Opened { people: string[]; count: number }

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
}
export interface ShelfBook { book: BookBrief; status: Status; pos: number; rating: number | null; line: string | null; endedOn: string | null }

export const SLIP_MAX = 90;
export const LINE_MAX = 120;
