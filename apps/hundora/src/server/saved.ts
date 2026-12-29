/** What the catalogues have answered before, so that they needn't be asked again. */
import { eq, inArray } from "drizzle-orm";
import type { Catalogue } from "./catalogue";
import type { Db } from "./db";
import { foundBooks, foundCovers } from "./db/schema";
import { bookKey, words } from "../shared/bookkey";
import type { Found } from "../shared/api";

const SHOWN = 12;

export function saveFound(db: Db, found: Found[], q: string) {
  const rows = new Map(found.map((f) => [bookKey(f.title, f.author), f]));
  if (!rows.size) return;
  const old = new Map(db.select().from(foundBooks).where(inArray(foundBooks.key, [...rows.keys()])).all().map((r) => [r.key, r]));
  db.transaction((tx) => {
    for (const [key, f] of rows) {
      const was = old.get(key);
      // Whether it is a translation depends on the question, so that isn't kept with the book.
      const { translated, ...book } = f;
      const row = { found: { ...book, coverId: book.coverId ?? was?.found.coverId ?? null, work: book.work ?? was?.found.work ?? null }, also: translated ? words(q).join(" ") : was?.also ?? null };
      tx.insert(foundBooks).values({ key, ...row }).onConflictDoUpdate({ target: foundBooks.key, set: row }).run();
    }
  });
}

/** Those that have every word that was typed, or the beginning of it. The one that is called just that first. */
export function savedFor(db: Db, q: string): Found[] {
  const asked = words(q);
  if (!asked.length) return [];
  const all = (list: string[]) => asked.every((a) => list.some((w) => w.startsWith(a)));
  const hits = db.select().from(foundBooks).all().flatMap(({ found, also }) => {
    const title = words(found.title);
    const own = all([...title, ...words(found.author)]);
    if (!own && !(also && all(also.split(" ")))) return [];
    const unasked = (list: string[]) => list.filter((w) => !asked.some((a) => w.startsWith(a))).length;
    const extra = own ? unasked(title) : unasked(also!.split(" ")) + 0.5;
    return [{ f: own ? found : { ...found, translated: true as const }, s: extra - (found.language === "swe" ? 0.2 : 0) - (found.coverId ? 0.1 : 0) }];
  }).sort((a, b) => a.s - b.s);
  // A translation goes right after the book it is of, as in the catalogues' own answer.
  const by = (f: Found) => words(f.author).at(-1);
  const [translations, rest] = [hits.filter((x) => x.f.translated), hits.filter((x) => !x.f.translated)];
  const at = rest.findIndex((x) => translations.some((t) => by(t.f) === by(x.f))) + 1;
  return [...rest.slice(0, at), ...translations, ...rest.slice(at)].slice(0, SHOWN).map((x) => x.f);
}

export async function savedCover(db: Db, catalogue: Catalogue, id: number) {
  const here = db.select().from(foundCovers).where(eq(foundCovers.id, id)).get();
  if (here) return here;
  const p = await catalogue.cover(id, "M");
  if (p) db.insert(foundCovers).values({ id, ...p }).onConflictDoNothing().run();
  return p;
}
