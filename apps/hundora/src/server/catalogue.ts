/**
 * Finding books: Libris for what is published in Sweden, Open Library for the rest and for covers. What each is good
 * for was tried with some twenty titles (docs/decisions/hundora.md). Only fixed hosts are called.
 */
import { bookKey, mainTitle, personName, words } from "../shared/bookkey";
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

/** Editions put together to books, the best match for the question first. */
export function merge(hits: Hit[], q: string): Found[] {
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
  const asked = words(q);
  const score = (b: Hit) => {
    const title = words(b.title);
    const all = [...title, ...words(b.author)];
    const met = asked.filter((w) => all.some((x) => x.startsWith(w))).length / Math.max(1, asked.length);
    // A word in the title that nobody asked for makes it a worse match: "Sången om Aniara" for "Aniara".
    // Asked for by the author's name alone, it is their books that are wanted and not the books about them.
    const byAuthor = asked.every((w) => words(b.author).some((x) => x.startsWith(w)));
    const extra = byAuthor ? -0.5 : title.filter((w) => !asked.some((a) => w.startsWith(a))).length / title.length;
    return met * 10 - extra * 3 + (b.language === "swe" ? 0.8 : 0) + Math.min(3, Math.log10(b.editions + 1) * 1.4) + (b.coverId ? 0.3 : 0);
  };
  return [...books.values()].filter((b) => b.language === null || b.language === "swe" || b.language === "eng")
    .map((b) => ({ b, s: score(b) })).filter((x) => x.s > 4).sort((a, b) => b.s - a.s).slice(0, 12)
    .map(({ b }) => ({ title: b.title, author: b.author, year: b.year, language: b.language, source: b.source, work: b.work, coverId: b.coverId, isbns: [...new Set(b.isbns)].slice(0, 5) }));
}

export function createCatalogue(get: Fetch = fetch) {
  const json = async (url: string) => {
    const r = await get(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) });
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
  const kept = new Map<string, { at: number; found: Found[] }>();

  async function search(question: string): Promise<{ found: Found[]; partial: boolean }> {
    const q = words(question).join(" ");
    // Libris' own words (and, or, not) mean something to it, and accents help it: only the signs go.
    const asked = question.replace(/[^\p{L}\p{N}\s-]+/gu, " ").replace(/\b(and|or|not|och)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (!q || !asked) return { found: [], partial: false };
    const old = kept.get(q);
    if (old && old.at > Date.now() - 3600_000) return { found: old.found, partial: false };
    const answers = await Promise.allSettled([libris(asked, "swe"), libris(asked, "eng"), openLibrary(asked)]);
    const partial = answers.some((a) => a.status === "rejected");
    for (const a of answers) if (a.status === "rejected") console.warn(`catalogue: ${(a.reason as Error).message}`);
    const found = merge(answers.flatMap((a) => (a.status === "fulfilled" ? a.value : [])), question);
    if (!partial) {
      kept.set(q, { at: Date.now(), found });
      if (kept.size > 300) kept.delete(kept.keys().next().value!);
    }
    return { found, partial };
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

  return { search, cover, coverFor, coversOf };
}
export type Catalogue = ReturnType<typeof createCatalogue>;
/** For the demo: it calls nobody. */
export const noCatalogue: Catalogue = { search: async () => ({ found: [], partial: false }), cover: async () => null, coverFor: async () => null, coversOf: async () => [] };
