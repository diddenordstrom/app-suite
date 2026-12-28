import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openDb } from "@homelab/server-kit";
import { createApp } from "./app";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { browser, config } from "./testing";
import type { BookPage, Club, GoalPage, Lists } from "../shared/api";

it("keeps everything from the first version, and gives its clubs what is new", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hundora-"));
  try {
    // The database as it was before there were lists: only the first two migrations.
    const old = path.join(dir, "drizzle");
    fs.cpSync("drizzle", old, { recursive: true });
    const journal = path.join(old, "meta", "_journal.json");
    const all = JSON.parse(fs.readFileSync(journal, "utf8")) as { entries: { tag: string }[] };
    fs.writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, 2) }));
    const file = path.join(dir, "app.db");
    const before = openDb(file, schema, old).$client;
    before.exec(`insert into users values (1, 'dev-user', null, 'Dev', 1);
      insert into readers values (1, 'Dev', 't', 1, 1), (2, 'Vera', 'u', null, 1);
      insert into clubs values (1, 'Torsdagsklubben', 'kod', '2026-12', 1);
      insert into memberships values (1, 1, 1, 0, 1), (1, 2, 0, 1, 2);
      insert into books (id, key, title, author, source, chapters, created_at, placard) values (1, 'glas|s', 'Glas', 'H S', 'manual', 9, 1, 'Ond.');
      insert into readings (reader_id, book_id, status, pos, ended_on, ended_at, updated_at, rating) values (1, 1, 'finished', 9, '2026-12-01', 1, 1, 8);
      insert into slips (reader_id, book_id, pos, text, created_at) values (2, 1, 3, 'hej', 1);`);
    before.close();

    const db = createDb(file);
    const b = browser(createApp(db, config));
    expect(await b.get<BookPage>("/books/1")).toMatchObject({ placard: "Ond.", mine: { rating: 8 }, slips: [{ text: "hej" }], series: null });
    expect(await b.get<Club>("/clubs/1")).toMatchObject({ goal: null, shelves: [], members: [{ name: "Dev" }, { name: "Vera" }] });
    expect((await b.get<Lists>("/lists")).clubs[0]).toMatchObject({ kind: "next", count: 0 });
    expect((await b.get<GoalPage>("/goals/2026")).books).toMatchObject([{ book: { title: "Glas" } }]);
    db.$client.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
