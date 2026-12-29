/**
 * The file Goodreads gives its readers ("Export Library"), read by the names of its columns. Goodreads says nothing about
 * the format; what is known of it is in docs/decisions/hundora.md. Pure, so it can be tested without a file of somebody's.
 */
import { bookKey, mainTitle } from "../shared/bookkey";
import type { NotTaken } from "../shared/api";

/** One book in the file, in Hundöra's words. */
export interface FileBook {
  key: string;
  title: string;
  author: string;
  year: number | null;
  isbns: string[];
  /** From the number of the edition: which books have covers and series where depends on it. */
  language: "swe" | "eng" | null;
  status: "want" | "reading" | "finished" | "given_up";
  /** Half bookmarks, 1 to 10. */
  rating: number | null;
  /** Goodreads has quarters, and this was one. */
  rounded: boolean;
  endedOn: string | null;
  addedOn: string | null;
  /** How many times it has been read. The file has a date only for one of them. */
  times: number;
  /** The review and the private notes. */
  note: string | null;
}
export interface GoodreadsFile { books: FileBook[]; not: NotTaken[] }

const NOTE_MAX = 20_000;
const TIMES_MAX = 50;

/** Comma-separated, with quotes around what has commas, line breaks and (doubled) quotes in it. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

/** "2024/03/09". A day that isn't one, or hasn't been, is no day. */
function dayOf(v: string, today: string): string | null {
  const m = v.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso <= today && iso > "1900" ? iso : null;
}
/** `="9789100000000"`, written so that a spreadsheet keeps the zeros. */
const isbnOf = (v: string) => { const n = v.replace(/[="\s-]/g, "").toUpperCase(); return /^(\d{9}[\dX]|\d{13})$/.test(n) ? n : null; };

/** 91 is Sweden's, 0 and 1 the English-speaking countries'. */
export const languageOf = (isbns: string[]): FileBook["language"] => { const n = isbns[0]?.replace(/^978(?=\d{10}$)/, ""); return !n || n.startsWith("979") ? null : n.startsWith("91") ? "swe" : /^[01]/.test(n) ? "eng" : null; };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", apos: "'" };
/** A review comes with its line breaks and italics as HTML. Only the text is kept. */
const plainText = (html: string) =>
  html.replace(/<\s*br\s*\/?\s*>|<\/p\s*>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "").replace(/&(#39|[a-z]+);/gi, (all, e: string) => ENTITIES[e.toLowerCase()] ?? all).replace(/\n{3,}/g, "\n\n").trim();

/** "Gideon (The Locked Tomb, #1)" without the series, which may have a colon of its own. */
const titleOf = (v: string) => mainTitle(v.replace(/\s*\([^()]*#[^()]*\)\s*$/, "").trim());

/** The shelves everybody has, and what people call the one they make for books they didn't finish. */
function statusOf(shelf: string): FileBook["status"] | null {
  const s = shelf.trim().toLowerCase();
  if (s === "read") return "finished";
  if (s === "currently-reading") return "reading";
  if (s === "to-read") return "want";
  return /^dnf\b|\bdnf$|did-?not-?finish|didn-?t-?finish|not-?finished|unfinished|abandon|gave-?up|given-?up|avbrut|uppgiv/.test(s) ? "given_up" : null;
}

const WEIGHT = { finished: 3, given_up: 2, reading: 1, want: 0 } as const;

/** Null when it isn't Goodreads' file at all. */
export function readGoodreads(text: string, today: string): GoodreadsFile | null {
  const [head, ...rows] = parseCsv(text);
  const col = new Map((head ?? []).map((h, i) => [h.trim().toLowerCase(), i]));
  if (!["title", "author", "exclusive shelf"].every((c) => col.has(c))) return null;
  const books = new Map<string, FileBook>();
  const not: NotTaken[] = [];
  for (const row of rows) {
    const of = (name: string) => row[col.get(name) ?? -1]?.trim() ?? "";
    const full = of("title");
    const [title, author] = [titleOf(full).slice(0, 200), of("author").replace(/\s+/g, " ").slice(0, 120)];
    if (!title || !author) { not.push({ title: full || author || "?", why: "unreadable" }); continue; }
    const status = statusOf(of("exclusive shelf"));
    if (!status) { not.push({ title, why: "shelf", shelf: of("exclusive shelf").slice(0, 60) }); continue; }
    const closed = status === "finished" || status === "given_up";
    const stars = Number(of("my rating"));
    const year = Number(of("original publication year") || of("year published"));
    const count = Number(of("read count"));
    const isbns = [isbnOf(of("isbn13")), isbnOf(of("isbn"))].filter((i) => i !== null);
    const rated = closed && stars > 0 && stars <= 5;
    const b: FileBook = {
      key: bookKey(title, author), title, author, status,
      year: Number.isSafeInteger(year) && year > 0 && year < 2200 ? year : null,
      isbns, language: languageOf(isbns),
      // "3.75", or "4" in older files; 0 is none. Bookmarks come in halves, and a quarter goes up to the next one.
      rating: rated ? Math.round(stars * 2) || 1 : null, rounded: rated && !Number.isInteger(stars * 2),
      endedOn: closed ? dayOf(of("date read"), today) : null, addedOn: dayOf(of("date added"), today),
      times: status === "finished" && Number.isInteger(count) ? Math.min(TIMES_MAX, Math.max(1, count)) : 1,
      note: [of("my review"), of("private notes")].map(plainText).filter(Boolean).join("\n\n").slice(0, NOTE_MAX) || null,
    };
    // Two editions of one book. The one that was read, and last, is taken; the other is told about.
    const other = books.get(b.key);
    const first = !other || WEIGHT[b.status] > WEIGHT[other.status] || (b.status === other.status && (b.endedOn ?? "") > (other.endedOn ?? ""));
    if (other) not.push({ title: first ? other.title : b.title, why: "twice" });
    if (first) books.set(b.key, b);
  }
  return { books: [...books.values()], not };
}
