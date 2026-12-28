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
  cover: boolean;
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
