import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openDb } from "@homelab/server-kit";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { createKitchen } from "./kitchen";

/** The database as the first release (0000) left it, opened by this version. */
it("keeps what the first release had, and sets the tags that stand in titles", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recept-"));
  try {
    fs.cpSync("drizzle", path.join(dir, "first"), { recursive: true });
    const journal = path.join(dir, "first/meta/_journal.json");
    const all = JSON.parse(fs.readFileSync(journal, "utf8")) as { entries: unknown[] };
    fs.writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, 1) }));
    const file = path.join(dir, "app.db");
    const first = openDb(file, schema, path.join(dir, "first")).$client;
    const row = (title: string, tags: string) => `insert into recipes (household_id, title, servings, tags, ingredients, steps, created_at, updated_at) values (1, '${title}', 4, '${tags}', '[]', '[]', 1, 1);`;
    first.exec(`insert into users (id, sub, created_at) values (1, 'a', 1); insert into households (id, invite_code, created_at) values (1, 'x', 1); insert into members (user_id, household_id, joined_at) values (1, 1, 1);
      ${row("Krämig tomatpasta", "[]")} ${row("Fisksoppa", '["fisk","helg"]')} ${row("Scones", '["kvällsfika"]')} ${row("Toast", '["enkel","ost"]')}`);
    first.close();
    const kitchen = createKitchen(createDb(file));
    expect(kitchen.list(1).map((r) => r.tags)).toEqual([["pasta"], ["fisk", "helg", "soppa"], ["kvällsfika"], ["ost"]]);
    expect(kitchen.list(1).map((r) => r.difficulty)).toEqual([null, null, null, "easy"]);
    expect(kitchen.notesOf(1)).toEqual([]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
