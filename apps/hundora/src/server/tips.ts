/**
 * Today's book from the magazine Vi Läser, the same for everybody. Their text is theirs: kept here are the title, who wrote
 * it, who gives the tip, one short sentence and the address, for the day's book and no more. The rest is read at their place.
 */
import { desc, eq } from "drizzle-orm";
import type { Catalogue, Fetch } from "./catalogue";
import type { Db } from "./db";
import { tips } from "./db/schema";
import { today } from "./viewer";
import { bookKey } from "../shared/bookkey";
import type { Found } from "../shared/api";

const SITE = "https://vilaser.se";
const HEADERS = { "user-agent": "hundora-book-club" };
const TIMEOUT = 10_000;
const RETRY = 3600_000;
/** So many tries at one that hasn't been here, and that has a writer. */
const TRIES = 4;
export const QUOTE_MAX = 130;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "" };
export const plain = (html: string) => html.replace(/<\/(p|h\d|div)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&(#x?[\da-f]+|\w+);/gi, (all, c: string) => (c[0] !== "#" ? NAMED[c.toLowerCase()] ?? all : String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1)))))
  .replace(/\u00ad/g, "").replace(/[^\S\n]+/g, " ").replace(/ *\n+ */g, "\n").trim();

/** One whole sentence, and the last that is short enough: that is where they say what they think. */
export function quoteFrom(text: string): string | null {
  const own = text.split("\n").filter((line) => !/^(tips|översättning|förlag|uppläsare|inläsare)\b/i.test(line.trim())).join(" ");
  const sentences = own.match(/[^.!?…]+[.!?…]+[”"»]?(?=\s|$)/g)?.map((s) => s.trim()) ?? [];
  return sentences.filter((s) => s.length >= 30 && s.length <= QUOTE_MAX && /^[\p{Lu}”"»]/u.test(s) && !/\b(bl\.?a|t\.?ex|dvs|m\.?m|s\.?k)\.$/i.test(s)).at(-1) ?? null;
}
export const byFrom = (text: string) => text.match(/^tips(?: av)?:\s*(.{2,60})$/im)?.[1].trim() ?? null;
/** What the interface leaves out is on the page. */
export const authorFrom = (html: string) => { const m = html.match(/<p class="author">([\s\S]*?)<\/p>/); return m ? plain(m[1]).replace(/\s+/g, " ") || null : null; };

/** All of them in an order that is nobody's, a step a day. */
export const placeOf = (day: string, total: number, again = 0) => ((Math.floor(Date.parse(day) / 86_400_000) + again * 5003) * 577) % total;

interface Post { link?: string; title?: { rendered?: string }; content?: { rendered?: string } }

export function createTips(db: Db, catalogue: Catalogue, get: Fetch = fetch) {
  let next = 0;
  let asking: Promise<void> | null = null;
  const ask = async (url: string) => {
    const r = await get(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) throw new Error(`vilaser.se ${r.status}`);
    return r;
  };
  const post = async (offset: number) => {
    // The oldest first, so that a new one moves none of the others.
    const r = await ask(`${SITE}/wp-json/wp/v2/vil-booktips?per_page=1&order=asc&offset=${offset}&_fields=link,title,content`);
    return { total: Number(r.headers.get("x-wp-total")), post: ((await r.json()) as Post[])[0] };
  };
  const find = async (title: string, author: string): Promise<Found | null> => {
    const { found } = await catalogue.search(`${title} ${author}`);
    return found.find((f) => bookKey(f.title, f.author) === bookKey(title, author)) ?? null;
  };
  async function fetchFor(day: string) {
    const { total } = await post(0);
    if (!Number.isInteger(total) || total < 1) throw new Error("vilaser.se: no tips");
    for (let i = 0; i < TRIES; i++) {
      const { post: p } = await post(placeOf(day, total, i));
      const url = p?.link ?? "";
      const title = plain(p?.title?.rendered ?? "");
      if (!url.startsWith(`${SITE}/boktips/`) || !title || title.length > 200 || db.select().from(tips).where(eq(tips.url, url)).get()) continue;
      const author = authorFrom(await (await ask(url)).text());
      if (!author || author.length > 120) continue;
      const text = plain(p!.content?.rendered ?? "");
      const found = await find(title, author).catch(() => null);
      db.insert(tips).values({ day, url, title, author, by: byFrom(text), quote: quoteFrom(text), found }).onConflictDoNothing().run();
      return;
    }
    throw new Error("vilaser.se: none to use");
  }
  const newest = () => db.select().from(tips).orderBy(desc(tips.day)).limit(1).get() ?? null;
  /** Today's, or the last there was while they don't answer. Nobody waits for it. */
  return () => {
    const day = today();
    const kept = newest();
    if (kept?.day !== day && !asking && Date.now() >= next) {
      asking = fetchFor(day).catch((e: unknown) => { console.warn(`tips: ${(e as Error).message}`); next = Date.now() + RETRY; }).finally(() => { asking = null; });
    }
    return { tip: kept, asked: asking ?? Promise.resolve() };
  };
}
export type Tips = ReturnType<typeof createTips>;
/** For the demo and the tests: nobody is called. */
export const noTips: Tips = () => ({ tip: null, asked: Promise.resolve() });
