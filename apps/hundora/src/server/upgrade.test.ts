import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openDb } from "@homelab/server-kit";
import { createApp } from "./app";
import { createDb, type Db } from "./db";
import * as schema from "./db/schema";
import { browser, config, type Browser } from "./testing";
import type { BookPage, Club, Ending, GoalPage, Lists } from "../shared/api";

// The month in the rows below: a club's queue moves on with the months, so its order depends on the day.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-15T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const TABLES = ["users", "readers", "clubs", "memberships", "books", "readings", "progress", "slips", "lists", "list_books", "goals", "goal_clubs", "club_goals", "series", "series_parts", "picks", "reviews"]
  .map((name) => `select * from ${name} order by 1, 2, 3`);

/** The one stamp a book had is the first of two now, in a column of its own. */
const asNow = (rows: object[]) => rows.map((r) => { if (!("feel" in r)) return r; const { feel, ...rest } = r as { feel: string | null }; return { ...rest, stamps: JSON.stringify(feel ? [{ key: feel }] : []) }; });

/** A database as it was after the first `n` migrations, with `sql` in it, and then opened by the app of today. */
async function upgraded(n: number, sql: string, check: (now: { db: Db; b: Browser; before: (q: string) => unknown[] }) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hundora-"));
  try {
    const old = path.join(dir, "drizzle");
    fs.cpSync("drizzle", old, { recursive: true });
    const journal = path.join(old, "meta", "_journal.json");
    const all = JSON.parse(fs.readFileSync(journal, "utf8")) as { entries: { tag: string }[] };
    fs.writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, n) }));
    const file = path.join(dir, "app.db");
    const before = openDb(file, schema, old).$client;
    before.exec(sql);
    const there = new Set(before.prepare("select name from sqlite_master").pluck().all());
    const had = new Map(TABLES.filter((q) => there.has(q.split(" ")[3])).map((q) => [q, before.prepare(q).all()]));
    before.close();

    const db = createDb(file);
    expect(db.$client.pragma("foreign_key_check")).toEqual([]);
    await check({ db, b: browser(createApp(db, config)), before: (q) => had.get(q)! });
    db.$client.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

it("keeps everything from the first version, and gives its clubs what is new", () => upgraded(2, `insert into users values (1, 'dev-user', null, 'Dev', 1);
      insert into readers values (1, 'Dev', 't', 1, 1), (2, 'Vera', 'u', null, 1);
      insert into clubs values (1, 'Torsdagsklubben', 'kod', '2026-12', 1);
      insert into memberships values (1, 1, 1, 0, 1), (1, 2, 0, 1, 2);
      insert into books (id, key, title, author, source, chapters, created_at, placard) values (1, 'glas|s', 'Glas', 'H S', 'manual', 9, 1, 'Ond.');
      insert into readings (reader_id, book_id, status, pos, ended_on, ended_at, updated_at, rating) values (1, 1, 'finished', 9, '2026-12-01', 1, 1, 8);
      insert into slips (reader_id, book_id, pos, text, created_at) values (2, 1, 3, 'hej', 1);`, async ({ b }) => {
  expect(await b.get<BookPage>("/books/1")).toMatchObject({ placard: "Ond.", mine: { rating: 8 }, slips: [{ text: "hej" }], series: null });
  expect(await b.get<Club>("/clubs/1")).toMatchObject({ goal: null, shelves: [], members: [{ name: "Dev" }, { name: "Vera" }] });
  expect((await b.get<Lists>("/lists")).clubs[0]).toMatchObject({ kind: "next", count: 0 });
  expect((await b.get<GoalPage>("/goals/2026")).books).toMatchObject([{ book: { title: "Glas" } }]);
}));

it("keeps every row from the version with reviews", () => upgraded(6, `insert into users values (1, 'dev-user', null, 'Dev', 1);
  insert into readers values (1, 'Dev', 't', 1, 1), (2, 'Vera', 'u', null, 1), (3, 'Sixten', 'v', null, 1);
  insert into clubs values (1, 'Torsdagsklubben', 'kod', '2026-12', 1);
  insert into memberships values (1, 1, 1, 0, 1), (1, 2, 0, 1, 2), (1, 3, 0, 2, 3);
  insert into books (id, key, title, author, source, chapters, created_at, added_by, world_rating, world_count, world_at) values (1, 'glas|s', 'Glas', 'H S', 'manual', 9, 1, 2, 7.8, 214, 5), (2, 'aniara|m', 'Aniara', 'H M', 'libris', null, 1, null, null, 0, null);
  insert into reviews values (1, 1, 2, 'Bladet', 'G H', 8, 'Obehaglig.', 0, 'https://example.com/a', 3), (2, 1, 3, 'Bloggen', null, null, 'Slutet!', 1, 'https://example.com/b', 4);
  insert into readings values
    (1, 1, 'finished', 9, 4, '2026-11-01', '2026-12-01', 8, 'chill', 'end', 'Kort och ond.', 0, 1000, 1000),
    (2, 1, 'reading', 4, null, '2026-12-01', null, null, null, null, null, 0, null, 5),
    (3, 1, 'given_up', 2, null, null, '2026-12-05', 3, null, null, 'Inte nu.', 1, 900, 900),
    (1, 2, 'want', 0, null, null, null, null, null, null, null, 0, null, 7);
  insert into progress values (1, 1, '2026-11-01', 3), (1, 1, '2026-12-01', 9), (2, 1, '2026-12-01', 4);
  insert into slips (reader_id, book_id, pos, text, folded, created_at) values (2, 1, 3, 'hej', 0, 1), (1, 1, 2, 'vikt', 1, 2);
  insert into lists values (1, 1, null, 'Bra', 'all', null, 1, 1, 1, 1), (2, null, 1, '', 'club', null, 1, 0, 1, 1);
  insert into list_books values (1, 1, 1, 2, 'Läs!', 0, 1, 1, 1);
  insert into goals values (1, 2026, 12); insert into goal_clubs values (1, 2026, 1); insert into club_goals values (1, 2026, 40);
  insert into series values (1, 'Serien', 1); insert into series_parts values (1, 1, 1);
  insert into picks values (1, 1, '2026-12', 2, 1, 'Ond.', 'Därför.');`, async ({ db, b, before }) => {
  for (const q of TABLES) {
    const now = db.$client.prepare(q).all() as object[];
    expect(now, q).toHaveLength(before(q).length);
    // Everything that was there is there, with what is new beside it.
    expect(now, q).toMatchObject(asNow(before(q) as object[]));
  }
  expect((db.$client.prepare("select nth from progress").all())).toEqual([{ nth: 1 }, { nth: 1 }, { nth: 1 }]);
  expect(await b.get<BookPage>("/books/1")).toMatchObject({ mine: { rating: 8, line: "Kort och ond.", again: false, earlier: [] }, slips: [{ text: "vikt" }, { text: "hej" }], series: { name: "Serien" }, world: { count: 214 }, reviews: [{ quote: "Obehaglig." }, { quote: "Slutet!" }] });
  expect(await b.get<Ending>("/books/1/ending")).toMatchObject({ from: "2026-11-01", hidden: [{ text: "vikt" }] });
  await b.post("/books/1/again");
  expect((await b.get<BookPage>("/books/1")).mine).toMatchObject({ status: "reading", pos: 0, rating: 8, earlier: [{ endedOn: "2026-12-01", rating: 8 }] });
}));

it("keeps every stamp, text and heart from the version with Audiobookshelf", () => upgraded(12, `insert into users values (1, 'dev-user', null, 'Dev', 1);
  insert into readers (id, name, token, user_id, created_at) values (1, 'Dev', 't', 1, 1), (2, 'Vera', 'u', null, 1);
  insert into clubs values (1, 'Torsdagsklubben', 'kod', '2026-12', 1);
  insert into memberships values (1, 1, 1, 0, 1), (1, 2, 0, 1, 2);
  insert into books (id, key, title, author, source, created_at) values ${[1, 2, 3, 4, 5, 6, 7].map((i) => `(${i}, 'k${i}', 'Bok ${i}', 'A', 'manual', 1)`).join(", ")};
  insert into readings (reader_id, book_id, status, nth, pos, ended_on, rating, feel, guess, line, line_spoils, note, ended_at, updated_at) values
    ${["chill", "fooled", "sleepless", "empty", "relieved", "talk"].map((f, i) => `(2, ${i + 1}, 'finished', 1, 100, '2026-12-0${i + 1}', ${i + 1}, '${f}', 'end', 'Rad ${i}', ${i % 2}, 'Från Goodreads ${i}', ${i + 1}, 1)`).join(", ")},
    (2, 7, 'reading', 2, 30, null, null, null, null, null, 0, null, null, 1), (1, 1, 'given_up', 1, 10, '2026-12-09', null, 'empty', null, null, 0, null, 9, 1);
  insert into past_readings (reader_id, book_id, nth, status, rating) values (2, 7, 1, 'finished', 8);
  insert into hearts values (2, 1, 1); insert into favourites values (2, 1, 3);`, async ({ db, b, before }) => {
  for (const q of TABLES) expect(db.$client.prepare(q).all(), q).toMatchObject(asNow(before(q) as object[]));
  for (const table of ["hearts", "past_readings", "favourites"]) expect(db.$client.prepare(`select * from ${table}`).all(), table).toHaveLength(1);
  expect(db.$client.prepare("select stamps from readings where reader_id = 2 order by book_id").pluck().all()).toEqual(["chill", "fooled", "sleepless", "empty", "relieved", "talk"].map((key) => JSON.stringify([{ key }])).concat("[]"));
  const page = await b.get<BookPage>("/books/1");
  expect(page).toMatchObject({ mine: { stamps: [{ key: "empty" }], longer: null }, loans: [], stamps: { of: 2 } });
  expect(page.verdicts).toMatchObject([{ stamps: [{ key: "empty" }] }, { by: { name: "Vera" }, line: "Rad 0", stamps: [{ key: "chill" }], longer: null, hearts: 1, hearted: true }]);
  // What came from Goodreads is still only its reader's.
  expect(JSON.stringify(page)).not.toContain("Goodreads");
}));
