/**
 * Finding books: Libris for what is published in Sweden, Open Library for the rest and for covers. What each is good
 * for was tried with some twenty titles (docs/decisions/hundora.md). Series come from Wikidata and Open Library. Only
 * fixed hosts are called.
 */
import { recordsOf, sub } from "./marc";
import { bookKey, isbn13, mainTitle, personName, words } from "../shared/bookkey";
import type { Found } from "../shared/api";

const TIMEOUT = 7000;
const HEADERS = { "user-agent": "hundora-book-club" };
export type Fetch = typeof fetch;

interface LibrisRecord { title?: string; creator?: string; isbn?: string | string[]; date?: string | string[]; language?: string | string[] }
interface OpenDoc {
  key?: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number; language?: string[]; edition_count?: number;
  editions?: { docs?: { title?: string; language?: string[]; cover_i?: number }[] };
}
/** One edition, before the editions of a book are put together. */
interface Hit extends Found { editions: number }

export interface FoundPart { num: number; title: string; author: string; year: number | null; work: string | null; coverId: number | null; language?: string }
export interface FoundSeries { name: string; source: "openlibrary" | "wikidata"; parts: FoundPart[] }
interface Asked { title: string; author: string; language: string | null; work: string | null }

const PARTS_MAX = 60;
/** "2" and "1.5", but not "1-7": a box with the whole series is no part of it. */
const partNumber = (s: string | undefined) => (s && /^\d{1,3}(\.\d{1,2})?$/.test(s) ? Number(s) : null);
const inOrder = (parts: FoundPart[]) => {
  const seen = new Set<number>();
  return parts.sort((a, b) => a.num - b.num).filter((p) => !seen.has(p.num) && seen.add(p.num)).slice(0, PARTS_MAX);
};

/** So many are shown, of so many that are looked up. */
const HOT = 18;
const HOT_ASKED = 40;
/**
 * The week's works that stand higher now than over the year. The same few self-help books top every list Open Library
 * has, all year round, and are no news.
 */
export function climbing(week: string[], year: string[]): string[] {
  return week.filter((key, i) => { const then = year.indexOf(key); return then < 0 || then > i; });
}
/** In Swedish when there is such an edition, else in English, else not at all: the work's own title can be in any language, or a remark. One for each author, or a film brings a whole series. */
export function hotBooks(keys: string[], swedish: OpenDoc[], english: OpenDoc[]): Found[] {
  const authors = new Set<string>();
  return keys.flatMap((key) => {
    const [sv, en] = [swedish, english].map((docs, i) => fromOpenLibrary(docs.filter((d) => d.key === key)).find((h) => h.language === (i ? "eng" : "swe")));
    const hit = sv ?? en;
    // Several books in one: "Twisted Love / Twisted Games".
    if (!hit || (swedish.find((d) => d.key === key)?.title ?? "").includes(" / ") || authors.has(hit.author)) return [];
    authors.add(hit.author);
    const title = hit.title.replace(/\s+(?:collector|deluxe|special|standard)\S*\s+edition$/i, "");
    return [found({ ...hit, title: title.charAt(0).toUpperCase() + title.slice(1) })];
  }).slice(0, HOT);
}

interface SeriesDoc extends OpenDoc { series_key?: string[]; series_name?: string[]; series_position?: string[] }
export function openLibrarySeries(docs: SeriesDoc[], key: string, name: string, swedish: boolean): FoundSeries | null {
  const parts = inOrder(docs.flatMap((d) => {
    const num = partNumber(d.series_position?.[d.series_key?.indexOf(key) ?? -1]);
    const author = d.author_name?.[0];
    if (num === null || !d.title || !author) return [];
    // The edition is whichever they had, often in a third language; only a Swedish one is of use, and only to a Swedish series.
    const e = d.editions?.docs?.[0];
    const own = swedish && e?.language?.[0] === "swe" ? e : null;
    return [{ num, title: mainTitle(own?.title ?? d.title), author, year: d.first_publish_year ?? null, work: d.key?.match(/OL\d+W$/)?.[0] ?? null, coverId: (own ? own.cover_i : swedish ? null : d.cover_i) ?? null }];
  }));
  return parts.length > 1 ? { name, source: "openlibrary", parts } : null;
}

type Cell = { value: string; "xml:lang"?: string };
export interface WikidataRow { s: Cell; name?: Cell; n: Cell; book: Cell; title: Cell; by: Cell }
/** The series that has the book that was asked about, by title and author: a title alone is shared by many. */
export function wikidataSeries(rows: WikidataRow[], asked: Asked, lang: string): FoundSeries | null {
  // "Sjöwall/Wahlöö" there is "Maj Sjöwall" in Libris.
  const wrote = (by: string) => words(by).includes(words(asked.author).at(-1) ?? "");
  const found = [...new Set(rows.filter((r) => bookKey(r.title.value, "") === bookKey(asked.title, "") && wrote(r.by.value)).map((r) => r.s.value))].map((s) => {
    const mine = rows.filter((r) => r.s.value === s);
    const name = [lang, "mul", "en"].map((l) => mine.find((r) => r.name?.["xml:lang"] === l)?.name?.value).find((n) => n !== undefined);
    const parts = inOrder([...new Set(mine.map((r) => r.book.value))].flatMap((id) => {
      const of = mine.filter((r) => r.book.value === id);
      const num = partNumber(of[0].n.value);
      // Two who write together are one author to the other catalogues: the one the reader's book has.
      const author = of.some((r) => wrote(r.by.value)) ? asked.author : of[0].by.value;
      return num === null ? [] : [{ num, title: of[0].title.value, author, year: null, work: null, coverId: null }];
    }));
    return { name, parts };
  }).filter((s) => s.name && s.parts.length > 1).sort((a, b) => b.parts.length - a.parts.length)[0];
  return found ? { name: found.name!, source: "wikidata", parts: found.parts } : null;
}

/** Open Library's descriptions are written by its readers: links, sources and lists of editions are cut away. */
export function cleanBlurb(text: string): string {
  const t = text.replace(/\r/g, "").split(/\n\s*(?:-{3,}|\*{3,}|={3,}|_{3,}|(?:also )?contain(?:s|ed in)\b|see also\b|source\b)/i)[0]
    .replace(/\(?\[(?:source|\d+)\](?:\[\d+\]|\([^)]*\))?\)?/gi, "").replace(/\[([^\]]+)\](?:\([^)]*\)|\[\d+\])/g, "$1").replace(/^\s*\[\d+\]:.*$/gm, "").replace(/https?:\/\/\S+/g, "")
    .replace(/<[^>]*>|[*_]{2,}/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return t.length < 40 ? "" : t.length <= 1200 ? t : `${t.slice(0, 1200).replace(/\s+\S*$/, "")} …`;
}

/** What a writer's books are called in Swedish, by what they were called before, and the series Libris puts them in. */
export function swedishTitles(marc: string): { titles: Map<string, string>; series: Set<string> } {
  const counts = new Map<string, Map<string, number>>();
  const series = new Set<string>();
  for (const r of recordsOf(marc)) {
    const title = mainTitle((r.all("245", "a")[0] ?? "").replace(/[\s/:=]+$/, ""));
    const f = r.fields("240")[0];
    if (!title || !f || isVolume(r) || !sub(f, "l").length || sub(f, "k").length) continue;
    const key = bookKey((sub(f, "a")[0] ?? "").replace(/^\[|[\s.\]/]+$/g, ""), "");
    const of = counts.get(key) ?? new Map<string, number>();
    counts.set(key, of.set(title, (of.get(title) ?? 0) + 1));
    for (const s of r.all("490", "a")) series.add(bookKey(s.replace(/[[\]]|[\s;,]+$/g, ""), ""));
  }
  return { titles: new Map([...counts].map(([key, of]) => [key, [...of].sort((a, b) => b[1] - a[1])[0][0]])), series };
}
/** An English series as it is in Swedish. A part that isn't translated keeps its name. */
export function inSwedish(found: FoundSeries, own: { title: string; original: string }, { titles, series }: ReturnType<typeof swedishTitles>): FoundSeries {
  const ownKey = bookKey(own.original, "");
  const parts = found.parts.map((p): FoundPart => {
    const key = bookKey(p.title, "");
    const title = key === ownKey ? own.title : titles.get(key);
    // The work and its cover are the English book's.
    return title ? { ...p, title, year: null, work: null, coverId: null, language: "swe" } : { ...p, language: "eng" };
  });
  // Often called what its first book is; only when Libris says so.
  const first = parts.find((p) => p.num === 1 && p.language === "swe")?.title;
  return { ...found, name: first && series.has(bookKey(first, "")) ? first : found.name, parts };
}

export interface AboutBook { blurb: string; from: "libris" | "openlibrary" | null; original: string | null; pages?: number | null }
/** Not the book itself, though it has the same title: easy versions and comics. */
const OTHER = /lättläst|tecknad|seriealbum|serieroman|grafisk[a]? roman|graphic novel|manga|comics|trilogi|samlingsvolym|box/i;
/** About so long says what it is about and not much more. The longest ones begin with what the papers thought. */
const GOOD_LENGTH = 500;
/** "Dune, 2, Messias": a volume of its own under the first one's title. */
const isVolume = (r: ReturnType<typeof recordsOf>[number]) => r.all("245", "n").length > 0 || r.all("245", "p").length > 0;
const LARGE = /storstil|stor stil|large print/i;
/** The middle one of the editions: a pocket and a hardback differ, and one odd edition shouldn't decide. */
export function pagesOf(records: ReturnType<typeof recordsOf>): number | null {
  const found = records.filter((r) => !LARGE.test(["245", "250", "300", "500", "655"].flatMap((tag) => r.fields(tag)).join(" ")))
    .flatMap((r) => { const n = Number(r.all("300", "a")[0]?.match(/(\d{2,4})(?=[\s\],[\d]*(?:s\b|sid|p\b|pages))/)?.[1]); return n >= 20 ? [n] : []; }).sort((a, b) => a - b);
  return found.length ? Math.round((found[(found.length - 1) >> 1] + found[found.length >> 1]) / 2) : null;
}
/** What Libris' editions of a book say on their backs, and what it was called before it was translated. */
export function aboutFrom(marc: string, book: Asked): Omit<AboutBook, "from"> {
  const [title, wrote] = [bookKey(book.title, ""), words(book.author).at(-1) ?? ""];
  const same = recordsOf(marc).filter((r) => !isVolume(r)).filter(({ all }) => bookKey((all("245", "a")[0] ?? "").replace(/[\s/:=]+$/, ""), "") === title && all("100", "a").some((n) => words(n).includes(wrote))
    && !OTHER.test([...all("655", "a"), ...all("245", "b")].join("|")));
  const spoken = (r: (typeof same)[number]) => r.all("041", "a")[0] ?? r.control("008").slice(35, 38);
  // An edition in a third language has its back in that.
  const language = book.language ?? ["swe", "eng"].find((l) => same.some((r) => spoken(r) === l));
  const mine = same.filter((r) => spoken(r) === language);
  const backs = mine.flatMap((r) => r.all("520", "a")).map((t) => cleanBlurb(t.replace(/(\p{Ll}[.!?])(?=\p{Lu})/gu, "$1 "))).filter(Boolean);
  const called = new Map<string, number>();
  for (const f of mine.flatMap((r) => r.fields("240"))) {
    const name = (sub(f, "a")[0] ?? "").replace(/^\[|[\s.\]/]+$/g, "");
    // `l`: what it is translated to. `k`: a selection of several.
    if (name && name.length <= 200 && sub(f, "l").length && !sub(f, "k").length) called.set(name, (called.get(name) ?? 0) + 1);
  }
  const original = [...called].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    blurb: backs.sort((a, b) => Math.abs(a.length - GOOD_LENGTH) - Math.abs(b.length - GOOD_LENGTH))[0] ?? "",
    // "Dune" is called Dune in Swedish too, and that is nothing to tell.
    original: original && bookKey(original, "") !== title ? original : null,
    pages: pagesOf(mine),
  };
}

const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const yearOf = (v: string | string[] | undefined) => { const y = arr(v).join(" ").match(/\b(1[5-9]|20)\d\d\b/); return y ? Number(y[0]) : null; };

export function fromLibris(list: LibrisRecord[]): Hit[] {
  return list.flatMap((r) => {
    if (!r.title || !r.creator) return [];
    // "Björnstad · D. 2" is one half of an edition in two volumes, "Min kamp · Andre bok" a book of its own; the first is of no use to anybody.
    const [title, part] = r.title.split(" · ");
    if (part && /^(d|del|vol|cd)\b\.?\s*\d/i.test(part)) return [];
    return [{
      title: part ? `${mainTitle(title)} · ${part.replace(/[\s.]+$/, "")}` : mainTitle(title), author: personName(r.creator), year: yearOf(r.date), language: arr(r.language)[0] ?? null,
      source: "libris" as const, work: null, coverId: null, isbns: arr(r.isbn).filter((i) => /^[\dX]{10,13}$/.test(i)), editions: 1,
    }];
  });
}

export function fromOpenLibrary(docs: OpenDoc[]): Hit[] {
  return docs.flatMap((d) => {
    const author = d.author_name?.[0];
    if (!d.title || !author || /^(summary|study guide|analysis|sparknotes)\b/i.test(d.title)) return [];
    // The edition that matched has the title in the language that was searched for; the work often has the original's.
    const e = d.editions?.docs?.[0];
    const language = e?.language?.[0] ?? null;
    return [{
      title: mainTitle(e?.title ?? d.title), author, year: d.first_publish_year ?? null, language,
      // The work's cover is nearly always the English edition's: "The Emigrants" on Utvandrarna. Better a drawn one.
      source: "openlibrary" as const, work: d.key?.match(/OL\d+W$/)?.[0] ?? null, coverId: e?.cover_i ?? (language === "swe" ? null : d.cover_i) ?? null, isbns: [], editions: d.edition_count ?? 1,
    }];
  });
}

const found = (b: Hit): Found => ({ title: b.title, author: b.author, year: b.year, language: b.language, source: b.source, work: b.work, coverId: b.coverId, isbns: [...new Set(b.isbns)].slice(0, 5), ...(b.translated && { translated: true }) });

/** Editions put together to books. */
function together(hits: Hit[]): Hit[] {
  const books = new Map<string, Hit>();
  for (const h of hits) {
    const key = bookKey(h.title, h.author);
    const b = books.get(key);
    if (!b) { books.set(key, { ...h, isbns: [...h.isbns] }); continue; }
    b.editions += h.editions;
    b.isbns.push(...h.isbns);
    b.coverId ??= h.coverId;
    b.work ??= h.work;
    if (h.year && (!b.year || h.year < b.year)) b.year = h.year;
    // Libris writes "The secret history"; Open Library has the capitals an English title wants.
    if (h.source === "openlibrary" && b.source === "libris" && b.language === "eng" && h.title !== h.title.toLowerCase()) b.title = h.title;
    if (h.source === "libris" && h.language === "swe") b.language = "swe";
  }
  return [...books.values()];
}

/** The best match for the question first. */
export function merge(hits: Hit[], q: string): Found[] {
  const asked = words(q);
  const score = (b: Hit) => {
    const title = words(b.title);
    const all = [...title, ...words(b.author)];
    const met = asked.filter((w) => all.some((x) => x.startsWith(w))).length / Math.max(1, asked.length);
    // A word in the title that nobody asked for makes it a worse match: "Sången om Aniara" for "Aniara".
    // Asked for by the author's name alone, it is their books that are wanted and not the books about them.
    const byAuthor = asked.every((w) => words(b.author).some((x) => x.startsWith(w)));
    // One word can be a title and a surname: the book called just that goes first, "Björnstad" before what the Björnstads wrote.
    const extra = asked.length === 1 && title.join(" ") === asked[0] ? -1 : byAuthor ? -0.5 : title.filter((w) => !asked.some((a) => w.startsWith(a))).length / title.length;
    return met * 10 - extra * 3 + (b.language === "swe" ? 0.8 : 0) + Math.min(3, Math.log10(b.editions + 1) * 1.4) + (b.coverId ? 0.3 : 0);
  };
  const all = together(hits).filter((b) => b.language === null || b.language === "swe" || b.language === "eng");
  // Asked for by its English title, Libris answers with the Swedish book too, which it knows the original of but doesn't
  // tell: one by the same writer, with another title than the one that was asked for. Its sequels come along.
  // Looked for among the editions: put together, a book that one Swedish record calls by its English title counts as Swedish.
  const last = (b: Hit) => words(b.author).at(-1);
  const originals = new Set(hits.filter((b) => b.language === "eng" && words(b.title).every((w) => asked.includes(w)) && asked.every((w) => [...words(b.title), ...words(b.author)].includes(w))).map(last));
  const isTranslation = (b: Hit) => b.source === "libris" && b.language === "swe" && originals.has(last(b)) && !asked.every((w) => words(b.title).includes(w));
  const translations = all.filter(isTranslation).sort((a, b) => b.editions - a.editions).slice(0, 4).map((b) => ({ ...b, translated: true as const }));
  const met = all.filter((b) => !isTranslation(b)).map((b) => ({ b, s: score(b) })).filter((x) => x.s > 4).sort((a, b) => b.s - a.s).map((x) => x.b);
  // Right after the one that is called just that: many others can share a short English title.
  const at = met.findIndex((b) => originals.has(last(b)) && translations.some((x) => last(x) === last(b))) + 1;
  return [...met.slice(0, at), ...translations, ...met.slice(at)].slice(0, 12)
    .map((b) => found(b));
}

export function createCatalogue(get: Fetch = fetch) {
  const json = async (url: string, wait = TIMEOUT) => {
    const r = await get(url, { headers: HEADERS, signal: AbortSignal.timeout(wait) });
    if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
    return (await r.json()) as unknown;
  };
  const libris = async (q: string, language: string) => {
    const d = (await json(`https://libris.kb.se/xsearch?format=json&n=40&query=${encodeURIComponent(`${q} mat:bok språk:${language}`)}`)) as { xsearch?: { list?: LibrisRecord[] } };
    return fromLibris(d.xsearch?.list ?? []);
  };
  const openLibrary = async (q: string) => {
    // Without `key` it leaves the editions out.
    const fields = "key,title,author_name,first_publish_year,cover_i,language,edition_count,editions,editions.key,editions.title,editions.language,editions.cover_i";
    const d = (await json(`https://openlibrary.org/search.json?limit=12&lang=sv&fields=${fields}&q=${encodeURIComponent(q)}`)) as { docs?: OpenDoc[] };
    return fromOpenLibrary(d.docs ?? []);
  };
  /** The book with this very number, in whatever language. Neither its title nor who wrote it has anything to do with what was typed. */
  const byIsbn = async (isbn: string) => {
    const d = (await json(`https://libris.kb.se/xsearch?format=json&n=10&query=${isbn}`)) as { xsearch?: { list?: LibrisRecord[] } };
    // Libris looks for the number everywhere in a record.
    return fromLibris((d.xsearch?.list ?? []).filter((r) => arr(r.isbn).some((i) => isbn13(i) === isbn)));
  };
  const kept = new Map<string, { at: number; found: Found[] }>();

  async function search(question: string): Promise<{ found: Found[]; partial: boolean }> {
    const isbn = isbn13(question);
    const q = isbn ?? words(question).join(" ");
    // Libris' own words (and, or, not) mean something to it, and accents help it: only the signs go.
    const asked = question.replace(/[^\p{L}\p{N}\s-]+/gu, " ").replace(/\b(and|or|not|och)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (!q || !asked) return { found: [], partial: false };
    const old = kept.get(q);
    if (old && old.at > Date.now() - 3600_000) return { found: old.found, partial: false };
    const answers = await Promise.allSettled(isbn ? [byIsbn(isbn), openLibrary(`isbn:${isbn}`)] : [libris(asked, "swe"), libris(asked, "eng"), openLibrary(asked)]);
    const partial = answers.some((a) => a.status === "rejected");
    for (const a of answers) if (a.status === "rejected") console.warn(`catalogue: ${(a.reason as Error).message}`);
    const hits = answers.flatMap((a) => (a.status === "fulfilled" ? a.value : []));
    // The number that was asked for goes first: a cover is looked for by it.
    const list = isbn ? together(hits).slice(0, 12).map((b) => found({ ...b, isbns: [isbn, ...b.isbns] })) : merge(hits, question);
    if (!partial) {
      kept.set(q, { at: Date.now(), found: list });
      if (kept.size > 300) kept.delete(kept.keys().next().value!);
    }
    return { found: list, partial };
  }

  async function picture(url: string): Promise<{ type: string; data: Buffer } | null> {
    try {
      const r = await get(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) });
      const type = r.headers.get("content-type")?.split(";")[0] ?? "";
      if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
      const data = Buffer.from(await r.arrayBuffer());
      // An empty cover comes as a dot of 43 bytes.
      return data.length < 1000 || data.length > 2_000_000 ? null : { type, data };
    } catch { return null; }
  }
  const cover = (id: number, size: "M" | "L") => picture(`https://covers.openlibrary.org/b/id/${id}-${size}.jpg`);
  async function coverFor(book: { coverId: number | null; isbns: string[] }) {
    const own = book.coverId ? await cover(book.coverId, "L") : null;
    if (own) return own;
    for (const isbn of book.isbns.slice(0, 5)) {
      const p = await picture(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`);
      if (p) return p;
    }
    return null;
  }

  /** The covers of a work's editions, Swedish first, for whoever wants another one than the book got. */
  async function coversOf(work: string): Promise<number[]> {
    if (!/^OL\d+W$/.test(work)) return [];
    const d = (await json(`https://openlibrary.org/works/${work}/editions.json?limit=200`)) as { entries?: { covers?: number[]; languages?: { key?: string }[] }[] };
    const rank = (e: { languages?: { key?: string }[] }) => { const l = e.languages?.[0]?.key ?? ""; return l.endsWith("swe") ? 0 : l.endsWith("eng") ? 1 : 2; };
    return [...new Set((d.entries ?? []).filter((e) => e.covers?.length).sort((a, b) => rank(a) - rank(b)).map((e) => e.covers![0]))].filter((id) => id > 0).slice(0, 18);
  }

  const wikidata = async (book: Asked, lang: string) => {
    // It wants the title to the letter. Libris writes "The housemaid", Wikidata "The Housemaid" and "Gone with the Wind".
    const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const parts = book.title.split(" ");
    const titles = lang === "en" ? [book.title, parts.map(big).join(" "), parts.map((w, i) => (i && /^(a|an|and|as|at|but|by|for|from|in|nor|of|on|or|the|to|with)$/i.test(w) ? w.toLowerCase() : big(w))).join(" ")] : [book.title];
    const labels = [...new Set(titles)].flatMap((s) => [`${JSON.stringify(s)}@${lang}`, `${JSON.stringify(s)}@mul`]).join(" ");
    // The Swedish name of a series is often missing where its books have theirs.
    const d = (await json(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(`SELECT DISTINCT ?s ?name ?n ?book ?title ?by WHERE {
      VALUES ?t { ${labels} } ?x rdfs:label ?t; wdt:P50 []; wdt:P179 ?s.
      ?book p:P179 ?m; wdt:P50 ?a. ?m ps:P179 ?s; pq:P1545 ?n.
      ?book rdfs:label ?title. FILTER(LANG(?title) = "${lang}")
      ?a rdfs:label ?by. FILTER(LANG(?by) IN ("${lang}", "mul"))
      OPTIONAL { ?s rdfs:label ?name. FILTER(LANG(?name) IN ("${lang}", "mul", "en")) }
    } LIMIT 600`)}`)) as { results?: { bindings?: WikidataRow[] } };
    return wikidataSeries(d.results?.bindings ?? [], book, lang);
  };
  const openLibraryOf = async (book: Asked) => {
    const fields = "key,title,author_name,first_publish_year,cover_i,series_key,series_name,series_position,editions,editions.key,editions.title,editions.language,editions.cover_i";
    const ask = async (q: string, limit: number) => ((await json(`https://openlibrary.org/search.json?limit=${limit}&lang=sv&fields=${fields}&q=${encodeURIComponent(q)}`)) as { docs?: SeriesDoc[] }).docs ?? [];
    const key = bookKey(book.title, book.author);
    const docs = await ask(book.work ? `key:"/works/${book.work}"` : words(`${book.title} ${book.author}`).join(" "), 5);
    const mine = docs.find((d) => d.series_key?.length && (d.key?.endsWith(`/${book.work}`) || [d.title, d.editions?.docs?.[0]?.title].some((t) => t && bookKey(t, d.author_name?.[0] ?? "") === key)));
    const id = mine?.series_key?.[0];
    return id && /^OL\d+L$/.test(id) ? openLibrarySeries(await ask(`series_key:${id}`, 100), id, mine.series_name?.[0] ?? book.title, book.language === "swe") : null;
  };
  /** The series a book is part of. Wikidata knows the Swedish ones, Open Library more of the English, and its covers. */
  async function seriesOf(book: Asked): Promise<FoundSeries | null> {
    const swedish = book.language === "swe";
    const ways = [() => wikidata(book, swedish ? "sv" : "en"), () => openLibraryOf(book)];
    for (const way of swedish ? ways : ways.reverse()) {
      const found = await way().catch((e: unknown) => { console.warn(`series: ${(e as Error).message}`); return null; });
      if (found) return found;
    }
    return null;
  }
  /** The series of a translation, by way of what the book was called before: no catalogue has it under the Swedish title. */
  async function seriesOfTranslation(book: { title: string; author: string; original: string }): Promise<FoundSeries | null> {
    const found = await seriesOf({ title: book.original, author: book.author, language: "eng", work: null });
    if (!found) return null;
    const r = await get(`https://libris.kb.se/xsearch?format=marcxml&n=60&query=${encodeURIComponent(`förf:(${words(book.author).join(" ")}) mat:bok språk:swe`)}`, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`libris ${r.status}`);
    return inSwedish(found, book, swedishTitles(await r.text()));
  }
  async function blurbOf(work: string): Promise<string> {
    if (!/^OL\d+W$/.test(work)) return "";
    const { description: d } = (await json(`https://openlibrary.org/works/${work}.json`)) as { description?: string | { value?: string } };
    return cleanBlurb((typeof d === "string" ? d : d?.value) ?? "");
  }
  async function pagesThere(work: string): Promise<number | null> {
    if (!/^OL\d+W$/.test(work)) return null;
    const d = (await json(`https://openlibrary.org/search.json?limit=1&fields=number_of_pages_median&q=${encodeURIComponent(`key:"/works/${work}"`)}`)) as { docs?: { number_of_pages_median?: number }[] };
    const n = d.docs?.[0]?.number_of_pages_median;
    return n && n >= 20 && n < 10_000 ? Math.round(n) : null;
  }
  /** Libris has the backs of nearly all Swedish books, in Swedish. Open Library's are in English, and better for those. */
  async function aboutOf(book: Asked): Promise<AboutBook> {
    const libris = async () => {
      const q = `tit:(${words(mainTitle(book.title)).join(" ")}) förf:(${words(book.author).at(-1) ?? ""}) mat:bok${book.language && /^[a-z]{3}$/.test(book.language) ? ` språk:${book.language}` : ""}`;
      const r = await get(`https://libris.kb.se/xsearch?format=marcxml&n=15&query=${encodeURIComponent(q)}`, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`libris ${r.status}`);
      return aboutFrom(await r.text(), book);
    };
    const [here, there] = await Promise.allSettled([libris(), book.work ? blurbOf(book.work) : ""]);
    if (here.status === "rejected" && (there.status === "rejected" || !there.value)) throw here.reason;
    const l = here.status === "fulfilled" ? here.value : { blurb: "", original: null, pages: null };
    const o = there.status === "fulfilled" ? there.value : "";
    const from = book.language === "eng" ? (o ? "openlibrary" : l.blurb ? "libris" : null) : l.blurb ? "libris" : o ? "openlibrary" : null;
    return { blurb: from === "libris" ? l.blurb : o, from, original: l.original, pages: l.pages ?? (book.work ? await pagesThere(book.work).catch(() => null) : null) };
  }
  /** What Open Library's readers have given a work, in half bookmarks. */
  async function ratingOf(work: string): Promise<{ rating: number; count: number } | null> {
    if (!/^OL\d+W$/.test(work)) return null;
    const { summary: s } = (await json(`https://openlibrary.org/works/${work}/ratings.json`)) as { summary?: { average?: number | null; count?: number } };
    return s?.average && s.count ? { rating: s.average * 2, count: s.count } : null;
  }

  /** What Open Library's readers all over the world look up, borrow and put on their lists this week, more than they usually do. */
  async function trending(): Promise<Found[]> {
    const list = async (span: "weekly" | "yearly") => ((await json(`https://openlibrary.org/trending/${span}.json?limit=100&fields=key`, 20_000)) as { works?: { key?: string }[] }).works?.flatMap((w) => (w.key && /^\/works\/OL\d+W$/.test(w.key) ? [w.key] : [])) ?? [];
    const [week, year] = await Promise.all([list("weekly"), list("yearly")]);
    const keys = climbing(week, year).slice(0, HOT_ASKED);
    if (!keys.length) throw new Error("nothing");
    const fields = "key,title,author_name,first_publish_year,cover_i,language,edition_count,editions,editions.key,editions.title,editions.language,editions.cover_i";
    const inLanguage = async (lang: "sv" | "en") => ((await json(`https://openlibrary.org/search.json?limit=${keys.length}&lang=${lang}&fields=${fields}&q=${encodeURIComponent(`key:(${keys.map((k) => `"${k}"`).join(" OR ")})`)}`, 20_000)) as { docs?: OpenDoc[] }).docs ?? [];
    return hotBooks(keys, ...(await Promise.all([inLanguage("sv"), inLanguage("en")])));
  }

  return { search, cover, coverFor, coversOf, seriesOf, seriesOfTranslation, blurbOf, aboutOf, ratingOf, trending };
}
export type Catalogue = ReturnType<typeof createCatalogue>;
/** For the demo: it calls nobody. */
export const noCatalogue: Catalogue = { search: async () => ({ found: [], partial: false }), cover: async () => null, coverFor: async () => null, coversOf: async () => [], seriesOf: async () => null, seriesOfTranslation: async () => null, blurbOf: async () => "", aboutOf: async () => ({ blurb: "", from: null, original: null }), ratingOf: async () => null, trending: async () => [] };
