/** What is only for the reader: their numbers, their diary and the hearts they got. And what the world reads. */
import { Hono } from "hono";
import { inArray } from "drizzle-orm";
import type { Db } from "../db";
import { books } from "../db/schema";
import { diaryOf, likedOf, numbersOf } from "../diary";
import type { Trending } from "../trending";
import { me, type AppEnv } from "../viewer";
import { briefs } from "../views";
import { bookKey } from "../../shared/bookkey";
import type { Hot } from "../../shared/api";

export function diaryRoutes(db: Db, trending: Trending) {
  const app = new Hono<AppEnv>();

  app.get("/numbers", (c) => c.json(numbersOf(db, me(c).id)));
  app.get("/diary", (c) => c.json(diaryOf(db, me(c).id)));
  app.get("/hearts", (c) => c.json(likedOf(db, me(c).id)));

  app.get("/trending", async (c) => {
    me(c);
    const found = await trending();
    const keys = found.map((f) => bookKey(f.title, f.author));
    const here = new Map(keys.length ? db.select({ id: books.id, key: books.key }).from(books).where(inArray(books.key, keys)).all().map((b) => [b.key, b.id]) : []);
    const by = briefs(db, here.values());
    return c.json(found.map((f, i): Hot => ({ found: f, here: by.get(here.get(keys[i]) ?? 0) ?? null })));
  });

  return app;
}
