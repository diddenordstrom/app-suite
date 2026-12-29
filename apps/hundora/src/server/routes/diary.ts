/** What is only for the reader: their numbers, their diary and the hearts they got. And what the world reads. */
import { Hono } from "hono";
import { inArray } from "drizzle-orm";
import type { Catalogue } from "../catalogue";
import type { Db } from "../db";
import { books } from "../db/schema";
import { diaryOf, likedOf, numbersOf } from "../diary";
import { readingOf } from "../reading";
import type { Tips } from "../tips";
import type { Trending } from "../trending";
import { me, type AppEnv } from "../viewer";
import { briefs } from "../views";
import { fillPages, statisticsOf } from "../statistics";
import { bookKey } from "../../shared/bookkey";
import type { BookTip, Hot } from "../../shared/api";

export function diaryRoutes(db: Db, catalogue: Catalogue, trending: Trending, tips: Tips) {
  const app = new Hono<AppEnv>();

  app.get("/numbers", (c) => c.json(numbersOf(db, me(c).id)));
  app.get("/diary", (c) => c.json(diaryOf(db, me(c).id)));
  app.get("/statistics", (c) => { const { id } = me(c); void fillPages(db, catalogue, id); return c.json(statisticsOf(db, id)); });
  app.get("/hearts", (c) => c.json(likedOf(db, me(c).id)));

  app.get("/trending", async (c) => {
    me(c);
    const found = await trending();
    const keys = found.map((f) => bookKey(f.title, f.author));
    const here = new Map(keys.length ? db.select({ id: books.id, key: books.key }).from(books).where(inArray(books.key, keys)).all().map((b) => [b.key, b.id]) : []);
    const by = briefs(db, here.values());
    return c.json(found.map((f, i): Hot => ({ found: f, here: by.get(here.get(keys[i]) ?? 0) ?? null })));
  });

  app.get("/tip", (c) => {
    const reader = me(c);
    const { tip } = tips();
    if (!tip) return c.json(null);
    const { found, ...rest } = tip;
    const keys = [bookKey(tip.title, tip.author), ...(found ? [bookKey(found.title, found.author)] : [])];
    const id = db.select({ id: books.id }).from(books).where(inArray(books.key, keys)).get()?.id;
    const answer: BookTip = { ...rest, found, here: id === undefined ? null : briefs(db, [id]).get(id) ?? null, status: id === undefined ? null : readingOf(db, reader.id, id)?.status ?? null };
    return c.json(answer);
  });

  return app;
}
