import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createRateLimiter } from "@homelab/server-kit";
import type { Catalogue } from "../catalogue";
import type { Db } from "../db";
import { readGoodreads } from "../goodreads";
import { ApiError, badRequest, readBody } from "../http";
import { dressImported, sortOut, take } from "../import";
import { me, today, type AppEnv } from "../viewer";
import type { Import } from "../../shared/api";

/** A few thousand books with long reviews. */
const FILE_MAX = 12_000_000;
const BOOKS_MAX = 5000;

export function importRoutes(db: Db, catalogue: Catalogue) {
  const app = new Hono<AppEnv>();
  const asks = createRateLimiter({ max: 30, windowMs: 3600_000 });
  app.use("*", bodyLimit({ maxSize: FILE_MAX, onError: () => { throw badRequest("the file is too big"); } }));

  const fileIn = async (c: Context<AppEnv>) => {
    const reader = me(c);
    if (!asks.hit(String(reader.id), Date.now())) throw new ApiError(409, "slow down");
    const { csv } = await readBody(c);
    const file = typeof csv === "string" ? readGoodreads(csv, today()) : null;
    if (!file) throw badRequest("not a file from Goodreads");
    if (file.books.length > BOOKS_MAX) throw badRequest("too many books");
    return { reader, file, ...sortOut(db, reader.id, file.books) };
  };
  const told = ({ file, take: list, already }: Awaited<ReturnType<typeof fileIn>>): Import => ({
    books: list.map((b) => ({ title: b.title, author: b.author, year: b.year, status: b.status, rating: b.rating, endedOn: b.endedOn, times: b.times, note: b.note !== null, rounded: b.rounded })),
    already: already.map((b) => b.title), not: file.not,
  });

  /** What is in it, and what can't be taken. Nothing is saved. */
  app.post("/goodreads/look", async (c) => c.json(told(await fileIn(c))));
  app.post("/goodreads", async (c) => {
    const asked = await fileIn(c);
    const made = take(db, asked.reader.id, asked.take);
    void dressImported(db, catalogue, made).catch((e: unknown) => console.warn(`import: ${(e as Error).message}`));
    return c.json(told(asked));
  });

  return app;
}
