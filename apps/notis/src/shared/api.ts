/** What the server and the client say to each other. */

/** "waiting": the sound is saved, its text is not written yet. "failed": it could not be written down; the sound is still there. */
export type RecordingStatus = "ready" | "waiting" | "failed";
export interface Recording { id: string; status: RecordingStatus }

/** A picture in a note, as the phone made it: a JPEG for looking at and a small one for the heap. */
export interface Picture { id: string; width: number; height: number }

/** Typed, spoken or both: a note is its text, and a recording is one way of adding to it. */
export interface Note {
  /** Made by the client, so a note saved offline can be sent twice without becoming two. */
  id: string;
  text: string;
  /** Labels as shown, with their sign: "@Karin", "#bilen". */
  tags: string[];
  /** Ids of the notes it is linked with; a link always goes both ways. */
  links: string[];
  /** The sounds that are still kept (for a while after their text is written). */
  recordings: Recording[];
  pictures: Picture[];
  /** When to be told of it; null = never. It stays on the heap's front until it is done. */
  remindAt: number | null;
  /** "YYYY-MM-DD": the day it is about, when that is not the day it was written. Its place in the heap (happened.ts). */
  happenedOn: string | null;
  createdAt: number;
  updatedAt: number;
}

/** What happens by itself, what is only suggested, and what is left alone. */
export type Mode = "auto" | "suggest" | "off";
/** The user's own: a note that has any of the words gets the tags and the link. */
export interface OwnRule { id: string; words: string[]; tags: string[]; linkTo: string | null }
export interface Rules {
  /** Ask about tags and links when a new note is saved. */
  ask: boolean;
  /** "Packlista: ..." becomes a list. */
  lists: boolean;
  /** A misheard name is spelled the way the user spells it: at once, or after a question. */
  names: "auto" | "suggest";
  /** Tags for people and subjects a note mentions without writing the tag. */
  people: Mode;
  topics: Mode;
  /** Links to notes that seem to be about the same thing. */
  links: Mode;
  own: OwnRule[];
  /** The words that say that something is to be done, bought or told. */
  listen: Listen;
}
export interface Words { on: string[]; /** It does not count when one of these comes right after. */ not: string[] }
export interface Listen { todo: Words; buy: Words; tell: Words }
export interface Project { tag: string; list: string | null }

/** A day to remember, with the user's own word for it: "Bröllopsdag", "Namnsdag", "Opereras". */
export interface Day { id: string; label: string; /** "YYYY-MM-DD" */ date: string; yearly: boolean }

/** What the user has written down about someone they have an "@" tag for. */
export interface Person {
  tag: string;
  /** Days between contacts; null = not asked yet, 0 = no. Neither gives suggestions because it has been a while. */
  every: number | null;
  /** "YYYY-MM-DD". */
  birthday: string | null;
  /** Other dates to remember. */
  days: Day[];
  /** Has the same last name as a family without being one of it. */
  outside: boolean;
  town: string;
  phone: string;
  /** Other names for the same person, found in notes as well. */
  also: string[];
  /** When the user last said they had been in touch. */
  contactAt: number | null;
  snoozedUntil: number | null;
  addedAt: number;
}
export type PersonPatch = Partial<Omit<Person, "tag" | "addedAt">>;

export interface NotesResponse { notes: Note[]; people: Person[]; rules: Rules }

/** A deleted note and when it was; it can be taken back until it is removed for good. */
export interface Trashed { note: Note; deletedAt: number }
export const TRASH_DAYS = 30;

/** What makes a note one for the diary. */
export const DIARY = "#dagbok";
/** On what is worth telling someone, until it has been told. A tag like any other: the note is in the heap either way. */
export const TELL = "#prata-om";
/** On notes with something to do or to buy in them (rows.ts). */
export const TODO = "#att-göra";
export const BUY = "#inköp";

/** When the weekly nudge and the diary question come, and what a connected assistant may see. */
export interface Prefs {
  /** 0 = Sunday; null = no nudges. */
  nudgeDay: number | null;
  /** "HH:MM" */
  nudgeTime: string;
  /** "HH:MM" to be asked for today's note; null = never. */
  diaryTime: string | null;
  timeZone: string;
  /** Whether an assistant connected over MCP also sees notes about people. */
  sharePeople: boolean;
}

/** What is put in the phone's calendar: an hour from `start`, or all of `day` ("YYYY-MM-DD"). */
export type CalendarEvent = { title: string } & ({ start: number } | { day: string });
export const MAX_EVENT_TITLE = 200;

/** A memo is at most five minutes: a whole evening, told on the way home. */
export const MAX_SECONDS = 300;
export const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
/** A long document in Markdown fits. */
export const MAX_TEXT = 100_000;
export const MAX_PICTURE_BYTES = 6 * 1024 * 1024;
export const MAX_PICTURES = 30;
export const MAX_TAG = 40;
export const MAX_TAGS = 30;
export const MAX_LINKS = 50;
export const MAX_DAYS = 20;
export const MAX_RULES = 50;
/** Words to listen for, of each kind. */
export const MAX_WORDS = 40;
/** Notes in one go, when many get a tag. */
export const MAX_MANY = 1000;
