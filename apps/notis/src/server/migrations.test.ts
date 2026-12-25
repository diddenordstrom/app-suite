import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openDb } from "@homelab/server-kit";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { createNotes } from "./notes";
import { createPeople } from "./people";

/** The database as the first release (0000) left it, opened by this version. */
it("keeps everything from the first release, and the rhythm people had", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notis-"));
  try {
    fs.cpSync("drizzle", path.join(dir, "first"), { recursive: true });
    const journal = path.join(dir, "first/meta/_journal.json");
    const all = JSON.parse(fs.readFileSync(journal, "utf8")) as { entries: unknown[] };
    fs.writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, 1) }));
    const file = path.join(dir, "app.db");
    const first = openDb(file, schema, path.join(dir, "first")).$client;
    first.exec(`insert into users (id, sub, created_at) values (1, 'a', 1);
      insert into notes (id, user_id, text, created_at, updated_at) values ('n1', 1, 'Hej @Karin', 5, 5), ('n2', 1, 'Bo', 7, 7), ('n3', 1, 'Bo', 6, 6);
      insert into note_tags (note_id, key, label, position) values ('n1', '@karin', '@Karin', 0), ('n1', '#x', '#x', 1), ('n2', '@bo', '@Bo', 0), ('n3', '@bo', '@Bo', 0);
      insert into people (user_id, key, tag, every, town, phone, also, added_at) values (1, '@karin', '@Karin', null, 'Umeå', '', '["Kajsa"]', 3), (1, '@eva', '@Eva', 0, '', '', '[]', 3);`);
    first.close();

    const db = createDb(file);
    expect(createNotes(db).list(1).map((n) => [n.text, n.tags, n.remindAt])).toEqual([["Bo", ["@Bo"], null], ["Bo", ["@Bo"], null], ["Hej @Karin", ["@Karin", "#x"], null]]);
    expect(createPeople(db).list(1).map((p) => [p.tag, p.every, p.town, p.also, p.days, p.outside, p.addedAt]).sort()).toEqual([
      ["@Bo", 90, "", [], [], false, 6], ["@Eva", 0, "", [], [], false, 3], ["@Karin", 90, "Umeå", ["Kajsa"], [], false, 3],
    ]);
    db.$client.close();
  } finally { fs.rmSync(dir, { recursive: true }); }
});
