/**
 * Whether a book is in at somebody's library. Three are asked, and only when a reader looks at a book:
 *
 * - the library database (bibdb.libris.kb.se) for the library's two addresses: how to ask about copies, and its own search;
 * - Libris for which editions of the book the library has, as a book here is one row for all its editions;
 * - the library itself, about each of those editions.
 *
 * They are told the title and the author, or a number of an edition, and never anything about the reader. The addresses
 * are written by others, so they are only asked over https, on the open internet, and never sent on. What was tried is
 * in docs/decisions/hundora.md.
 */
import { createOutside, type Outside } from "@homelab/server-kit";
import type { Fetch } from "./catalogue";
import { bookKey, personName, words } from "../shared/bookkey";
import type { LibraryAnswer, LibraryChoice, LibraryFound, OtherVersion } from "../shared/api";

const HEADERS = { "user-agent": "hundora-book-club" };
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
/** So many editions are asked about: the ones that count first, the newest of them before the old. */
const EDITIONS_MAX = 10;
const AT_ONCE = 6;

export interface Library extends LibraryChoice { status: string | null; link: string | null }
interface Row { sigel?: string; name?: string; alive?: boolean; url?: string | null; address?: { address_type?: string; city?: string | null }[]; ils?: { name?: string | null; item_status_url?: string | null; opacsyntax_isbn?: string | null; catalogue_url?: string | null }[] }

/** An address for a phone to open: nothing but the web. */
const webLink = (s: string | null | undefined) => { try { const u = new URL((s ?? "").trim()); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? s!.trim() : null; } catch { return null; } };
/** An address for the server to ask. Those written as http are tried as https; without a place for a number it is only a web page. */
function askable(s: string | null | undefined): string | null {
  const url = webLink(s)?.replace(/^http:/i, "https:");
  return url && /%(ISBN|BIB_?ID)&?%/i.test(url) && !new URL(url).port ? url : null;
}

/**
 * Links that are written in the database in a way that is known not to lead to the book, by the library's system. In
 * quria `/search?isbn=` gives everything with the same title at best; its own search takes the number as any other word,
 * and that was seen to open the right edition.
 */
const BETTER: Record<string, (link: URL) => string | null> = {
  quria: (u) => (u.pathname === "/search" && u.searchParams.has("isbn") ? `${u.origin}/web/arena/search?p_p_state=normal&p_p_lifecycle=1&p_p_action=1&p_p_id=searchResult_WAR_arenaportlets&p_p_mode=view&search_query=%ISBN%` : null),
};
const byIsbn = (link: string) => /%ISBN%/i.test(link);

export function fromLibraryDatabase(rows: Row[]): Library[] {
  return rows.flatMap((r) => {
    if (r.alive === false || !r.name?.trim() || !r.sigel || !/^[\p{L}\p{N}]{1,12}$/u.test(r.sigel)) return [];
    const first = <T>(of: (i: NonNullable<Row["ils"]>[number]) => T | null) => (r.ils ?? []).map(of).find((x) => x !== null) ?? null;
    const status = first((i) => askable(i.item_status_url));
    const link = first((i) => { const l = webLink(i.opacsyntax_isbn); return l && byIsbn(l) ? BETTER[i.name?.toLowerCase() ?? ""]?.(new URL(l)) ?? l : null; }) ?? first((i) => webLink(i.catalogue_url)) ?? webLink(r.url);
    const city = r.address?.map((a) => a.city?.trim()).find(Boolean) ?? "";
    // Some write their town in capitals.
    const town = city === city.toUpperCase() ? city.charAt(0) + city.slice(1).toLowerCase() : city;
    return status || link ? [{ id: r.sigel, name: r.name.trim().slice(0, 100), town: town.slice(0, 40), shows: status !== null, status, link }] : [];
  });
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
  .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, d?: string, x?: string, name?: string) => { const n = d ? Number(d) : x ? parseInt(x, 16) : 0; return name ? ENTITIES[name] ?? all : n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; })
  .replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

export type Kind = "book" | OtherVersion["kind"];
export interface Edition { id: string; isbn: string | null; kind: Kind; language: string; year: number; pages: number | null; by: string | null }

/** What Libris says a library has of a book, sorted: an easy version and a comic often share their title with the novel. */
export function editionsOf(marc: string, book: { title: string; author: string }): Edition[] {
  const title = bookKey(book.title, "");
  const wrote = words(book.author).at(-1) ?? "";
  return (marc.match(/<record>.*?<\/record>/gs) ?? []).flatMap((r) => {
    const fields = (tag: string) => [...r.matchAll(new RegExp(`<datafield[^>]*tag="${tag}"[^>]*>(.*?)</datafield>`, "gs"))].map((m) => m[1]);
    const sub = (field: string, code: string) => [...field.matchAll(new RegExp(`<subfield code="${code}">(.*?)</subfield>`, "gs"))].map((m) => plain(m[1]));
    const all = (tag: string, code: string) => fields(tag).flatMap((f) => sub(f, code));
    const names = [...all("100", "a"), ...all("700", "a")];
    if (bookKey((all("245", "a")[0] ?? "").replace(/[\s/:=]+$/, ""), "") !== title || !names.some((n) => words(n).includes(wrote))) return [];
    const id = r.match(/<controlfield tag="001">([\w-]{1,40})</)?.[1];
    const fixed = r.match(/<controlfield tag="008">(.*?)</s)?.[1] ?? "";
    const genres = all("655", "a").join("|");
    const rest = [...all("245", "b"), ...all("245", "a"), ...all("250", "a")].join(" ");
    const adapter = fields("700").find((f) => sub(f, "4").includes("adp"));
    const language = all("041", "a")[0] ?? fixed.slice(35, 38);
    const kind: Kind = /lättläst/i.test(`${genres} ${rest}`) ? "easy"
      : fixed.slice(24, 28).includes("6") || /tecknad|seriealbum|serieroman|grafisk[a]? roman|graphic novel|manga|comics/i.test(`${genres} ${rest}`) ? "comic"
        : adapter || /dramatik|ljudböcker|punktskrift/i.test(genres) || fixed[23] === "f" ? "other"
          // Libris knows some that haven't come yet, with neither language nor much else.
          : /^(swe|eng|\W*)$/.test(language) ? "book" : "language";
    const isbn = all("020", "a").map((i) => i.replace(/[^\dX]/gi, "").toUpperCase()).find((i) => /^(\d{9}[\dX]|\d{13})$/.test(i)) ?? null;
    return id ? [{ id, isbn, kind, language, year: Number(fixed.slice(7, 11)) || 0, pages: Number(all("300", "a")[0]?.match(/(\d+)\]?\s*(?:s\b|sid|pages)/)?.[1]) || null, by: adapter ? personName(sub(adapter, "a")[0] ?? "") || null : null }] : [];
  });
}

export interface Copy { id: string | null; place: string; state: "in" | "out" | "away" | "stays" }
/** A library's own words for its copies, in the form Libris asked for. The words differ, and so do the letters they come in. */
export function copiesFrom(data: Buffer): Copy[] | null {
  const utf8 = () => { try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return null; } };
  // Some say that it is ISO-8859-1 and mean it, and some say so and send UTF-8.
  const xml = utf8() ?? new TextDecoder("iso-8859-1").decode(data);
  if (!/<Item_Information[\s/>]/i.test(xml)) return null;
  return [...xml.matchAll(/<Item>(.*?)<\/Item>/gis)].slice(0, 300).map((m) => {
    const of = (tag: string) => plain(m[1].match(new RegExp(`<${tag}(?:\\s[^>]*)?>(.*?)</${tag}>`, "is"))?.[1] ?? "");
    const [status, policy, place] = [of("Status"), of("Loan_Policy"), of("Location")];
    const there = /^(tillgänglig|available|ej utlånad|inne\b|på plats|på hyllan|hyllan|in\b)/i.test(status) && !/unavailable/i.test(place);
    const state = there ? (/ej (heml|utlån)|inte heml|referens|läsesal|läses på|not for loan|in-library/i.test(policy) ? "stays" : "in") : /^(utlån|lånad|on loan|checked out|loaned)/i.test(status) ? "out" : "away";
    return { id: of("UniqueItem_?ID") || null, place: place.replace(/^[\s,.-]+|[\s,.-]+$/g, "").slice(0, 80), state };
  });
}

const count = (copies: Copy[], state: Copy["state"]) => copies.filter((c) => c.state === state).length;

/** The answers put together. Null when nobody said anything about any copy. */
export function putTogether(asked: { edition: Edition; copies: Copy[] | null }[], more: boolean): LibraryFound | null {
  const seen = new Set<string>();
  // An edition can be answered for by a neighbour's number: a copy is counted once.
  const each = asked.map(({ edition, copies }) => ({ edition, copies: (copies ?? []).filter((c) => c.id === null || (!seen.has(c.id) && seen.add(c.id))) }));
  if (!each.some((e) => e.copies.length)) return null;
  const of = (kind: Kind) => each.filter((e) => e.edition.kind === kind && e.copies.length);
  const main = of("book").flatMap((e) => e.copies);
  const places = new Map<string, number>();
  for (const c of main) if (c.state === "in") places.set(c.place, (places.get(c.place) ?? 0) + 1);
  const versions = (["easy", "comic", "other", "language"] as const).flatMap((kind): OtherVersion[] => {
    const e = of(kind);
    const copies = e.flatMap((x) => x.copies);
    return e.length ? [{ kind, editions: e.length, languages: [...new Set(e.map((x) => x.edition.language))].filter(Boolean), pages: e.length === 1 ? e[0].edition.pages : null, by: e.map((x) => x.edition.by).find(Boolean) ?? null, in: count(copies, "in"), out: count(copies, "out") }] : [];
  });
  const languages = [...new Set(of("book").map((e) => (e.edition.language === "eng" ? "eng" as const : "swe" as const)))].sort().reverse().map((language) => {
    const copies = of("book").filter((e) => (e.edition.language === "eng") === (language === "eng")).flatMap((e) => e.copies);
    return { language, in: count(copies, "in"), out: count(copies, "out") };
  });
  return {
    in: count(main, "in"), out: count(main, "out"), away: count(main, "away"), stays: count(main, "stays"),
    stored: main.filter((c) => c.state === "in" && /magasin/i.test(c.place)).length,
    places: [...places].map(([place, n]) => ({ place, in: n })).sort((a, b) => b.in - a.in).slice(0, 12), languages, versions,
    more: more || asked.some((a) => a.copies === null),
  };
}

export function createLibraries(get: Fetch = fetch, outside: Outside = createOutside()) {
  const fetched = async (url: string, ms: number) => {
    const r = await get(url, { headers: HEADERS, signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
    return r;
  };
  const database = async (query: string) => fromLibraryDatabase(((await (await fetched(`https://bibdb.libris.kb.se/api/lib?level=full&${query}`, 20_000)).json()) as { libraries?: Row[] }).libraries ?? []);

  /** Kept for a while, and asked once however many wait. What failed is forgotten. */
  const kept = new Map<string, { until: number; value: Promise<unknown> }>();
  const keep = <T>(key: string, ms: number, make: () => Promise<T>): Promise<T> => {
    const old = kept.get(key);
    if (old && old.until > Date.now()) return old.value as Promise<T>;
    const value = make();
    kept.delete(key);
    kept.set(key, { until: Date.now() + ms, value });
    value.catch(() => { if (kept.get(key)?.value === value) kept.delete(key); });
    if (kept.size > 1000) kept.delete(kept.keys().next().value!);
    return value;
  };

  let running = 0;
  const waiting: (() => void)[] = [];
  /** A few at a time, for everybody together. */
  const inTurn = async <T>(job: () => Promise<T>): Promise<T> => {
    if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go)); else running++;
    try { return await job(); } finally { const next = waiting.shift(); if (next) next(); else running--; }
  };

  /** The public libraries and the universities', once a week: the database can't be searched by name, only gone through. */
  const everyone = () => keep("libraries", 7 * DAY, async () => {
    const all: Library[] = [];
    for (const type of ["folkbib", "univbib"]) {
      for (let start = 0; start < 2000; start += 200) {
        const r = (await (await fetched(`https://bibdb.libris.kb.se/api/lib?level=full&library_type=${type}&start=${start}`, 20_000)).json()) as { libraries?: Row[] };
        all.push(...fromLibraryDatabase(r.libraries ?? []));
        if ((r.libraries?.length ?? 0) < 200) break;
      }
    }
    return all;
  });

  async function search(q: string): Promise<LibraryChoice[]> {
    const asked = words(q);
    if (!asked.length) return [];
    return (await everyone()).filter((l) => { const w = words(`${l.name} ${l.town}`); return asked.every((a) => w.some((x) => x.startsWith(a))); })
      .sort((a, b) => Number(b.shows) - Number(a.shows) || a.name.localeCompare(b.name, "sv")).slice(0, 20)
      .map(({ id, name, town, shows }) => ({ id, name, town, shows }));
  }
  /** One library, with its addresses as they are now. */
  const one = (id: string) => keep(`library ${id}`, DAY, async () => (await database(`sigel=${encodeURIComponent(id)}`)).find((l) => l.id === id) ?? null);

  async function copies(address: string, e: Edition): Promise<Copy[] | null> {
    const needsIsbn = !/%BIB_?ID&?%/i.test(address);
    if (needsIsbn && !e.isbn) return [];
    const url = address.replace(/%ISBN&?%/gi, e.isbn ?? "").replace(/%BIB_?ID&?%/gi, e.id).replace(/%(ONR|ISSN)%/gi, "");
    try {
      const r = await inTurn(() => outside(url, { headers: { ...HEADERS, accept: "application/xml, text/xml" }, maxBytes: 500_000, timeoutMs: 6000 }));
      return r.status === 200 ? copiesFrom(r.data) : null;
    } catch { return null; }
  }

  async function look(library: Library, book: { title: string; author: string }): Promise<LibraryAnswer> {
    const about = { name: library.name, town: library.town, at: Date.now() };
    /** To the edition, when the library's search takes a number. Otherwise to its front page, with the number to take along. */
    const linkTo = (isbn: string | null) => {
      const direct = !!library.link && !!isbn && byIsbn(library.link);
      return { isbn, direct, link: direct ? library.link!.replace(/%ISBN%/gi, isbn).replace(/%[A-Z_]+%/gi, "") : library.link && (byIsbn(library.link) ? new URL(library.link).origin : library.link) };
    };
    const editions = await keep(`editions ${library.id} ${bookKey(book.title, book.author)}`, DAY, async () => {
      const q = `${words(`${book.title} ${book.author}`).filter((w) => !/^(and|or|not)$/.test(w)).join(" ")} mat:bok bib:${library.id}`;
      return editionsOf(await (await inTurn(() => fetched(`https://libris.kb.se/xsearch?format=marcxml&n=50&query=${encodeURIComponent(q)}`, 10_000))).text(), book);
    }).catch((e: unknown) => { console.warn(`library: ${(e as Error).message}`); return null; });
    if (!editions) return { ...about, ...linkTo(null), has: null, found: null };
    const rank = (e: Edition) => (e.kind === "book" ? 0 : 1);
    const first = [...editions].sort((a, b) => rank(a) - rank(b) || b.year - a.year);
    if (!library.status || !editions.length) return { ...about, ...linkTo(first.find((e) => e.isbn)?.isbn ?? null), has: editions.length > 0, found: null };
    const asked = await Promise.all(first.slice(0, EDITIONS_MAX).map(async (edition) => ({ edition, copies: await copies(library.status!, edition) })));
    // To the novel before anything else, and to an edition that is in before one that is lent.
    const last = ({ edition, copies: c }: (typeof asked)[number]) => (edition.kind === "book" ? 0 : 3) + (c?.some((x) => x.state === "in") ? 0 : c?.length ? 1 : 2);
    const best = asked.filter((a) => a.edition.isbn).sort((x, y) => last(x) - last(y))[0];
    return { ...about, ...linkTo(best?.edition.isbn ?? null), has: true, found: putTogether(asked, first.length > EDITIONS_MAX) };
  }

  /** The answer about a book, kept for a quarter of an hour, or for a few minutes when the library said nothing. */
  async function ask(id: string, book: { title: string; author: string }): Promise<LibraryAnswer | null> {
    const library = await one(id);
    if (!library) return null;
    const key = `answer ${id} ${bookKey(book.title, book.author)}`;
    const answer = await keep(key, 15 * MINUTE, () => look(library, book));
    const row = kept.get(key);
    if (row && !answer.found) row.until = Math.min(row.until, answer.at + 3 * MINUTE);
    return answer;
  }

  return { search, one, ask };
}
export type Libraries = Pick<ReturnType<typeof createLibraries>, "search" | "ask"> & { one: (id: string) => Promise<LibraryChoice | null> };

/** For the demo: a made-up town with answers of its own. It calls nobody. */
export function demoLibraries(): Libraries {
  const all: LibraryChoice[] = [
    { id: "Demo1", name: "Lindby stadsbibliotek", town: "Lindby", shows: true },
    { id: "Demo2", name: "Lindby högskolebibliotek", town: "Lindby", shows: false },
  ];
  const found = (more: Partial<LibraryFound>): LibraryFound => ({ in: 0, out: 0, away: 0, stays: 0, stored: 0, places: [], languages: [], versions: [], more: false, ...more });
  const shelves: Record<string, LibraryFound> = {
    kallocain: found({ in: 3, out: 3, places: [{ place: "Vuxen, Klassiker", in: 2 }, { place: "Dystopier", in: 1 }], languages: [{ language: "swe", in: 3, out: 3 }], versions: [{ kind: "easy", editions: 1, languages: ["swe"], pages: 90, by: null, in: 5, out: 1 }] }),
    aniara: found({ in: 4, out: 1, stored: 2, places: [{ place: "Magasin", in: 2 }, { place: "Vuxen, Poesi", in: 2 }], languages: [{ language: "swe", in: 4, out: 1 }] }),
    dune: found({ out: 3, languages: [{ language: "swe", in: 0, out: 1 }, { language: "eng", in: 0, out: 2 }], versions: [{ kind: "comic", editions: 2, languages: ["eng"], pages: null, by: null, in: 0, out: 2 }] }),
    "sista taget hem": found({ in: 1, out: 1, places: [{ place: "Vuxen, Romaner", in: 1 }], languages: [{ language: "swe", in: 1, out: 1 }] }),
  };
  return {
    search: async (q) => { const asked = words(q); return asked.length ? all.filter((l) => asked.every((a) => words(`${l.name} ${l.town}`).some((w) => w.startsWith(a)))) : []; },
    one: async (id) => all.find((l) => l.id === id) ?? null,
    ask: async (id, book) => {
      const l = all.find((x) => x.id === id);
      if (!l) return null;
      const answer = l.shows ? shelves[bookKey(book.title, "").slice(0, -1)] : undefined;
      return { name: l.name, town: l.town, at: Date.now(), link: "https://example.com/bibliotek", isbn: null, direct: l.shows, has: l.shows ? !!answer : null, found: answer ?? null };
    },
  };
}
