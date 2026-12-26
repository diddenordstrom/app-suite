import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openDb } from "@homelab/server-kit";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { createKitchen } from "./kitchen";

/** A database as the release with the first `n` migrations left it, filled with `sql` and opened by this version. */
function upgraded(n: number, sql: string, check: (kitchen: ReturnType<typeof createKitchen>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recept-"));
  try {
    fs.cpSync("drizzle", path.join(dir, "old"), { recursive: true });
    const journal = path.join(dir, "old/meta/_journal.json");
    const all = JSON.parse(fs.readFileSync(journal, "utf8")) as { entries: unknown[] };
    fs.writeFileSync(journal, JSON.stringify({ ...all, entries: all.entries.slice(0, n) }));
    const file = path.join(dir, "app.db"), old = openDb(file, schema, path.join(dir, "old")).$client;
    old.exec(sql);
    old.close();
    check(createKitchen(createDb(file)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const HOME = "insert into users (id, sub, name, created_at) values (1, 'a', 'A', 1); insert into households (id, invite_code, created_at) values (1, 'x', 1); insert into members (user_id, household_id, joined_at) values (1, 1, 1);";

it("keeps recipes, tags, pictures, reviews and weeks when the cookbook becomes everyone's", () => upgraded(5, `${HOME}
  insert into recipes (id, household_id, title, servings, tags, ingredients, steps, created_at, updated_at) values (1, 1, 'Gryta', 4, '["nödrätt","gryta"]', '[]', '[]', 1, 1);
  insert into pictures (recipe_id, mime, data, updated_at) values (1, 'image/jpeg', x'ffd8', 5);
  insert into reviews (recipe_id, user_id, verdict, comment, updated_at) values (1, 1, 'again', 'Gott', 1);
  insert into meals (household_id, recipe_id, date, servings) values (1, 1, '2026-12-28', 4);
  insert into periods (household_id, start) values (1, '2026-12-28'), (1, '2026-12-13');`, (kitchen) => {
  expect(kitchen.list(1)).toMatchObject([{ mine: true, title: "Gryta", tags: ["nödrätt", "gryta"], picture: 5, excluded: false, remarks: [{ comment: "Gott" }] }]);
  expect(kitchen.picture(1).data).toEqual(Buffer.from([0xff, 0xd8]));
  expect(kitchen.periodsOf(1)).toEqual(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
  expect(kitchen.mealsOf(1)).toMatchObject([{ recipeId: 1, date: "2026-12-28" }]);
}));

const row = (title: string, tags: string) => `insert into recipes (household_id, title, servings, tags, ingredients, steps, created_at, updated_at) values (1, '${title}', 4, '${tags}', '[]', '[]', 1, 1);`;
it("keeps what the first release had, and sets the tags that stand in titles", () => upgraded(1, `${HOME}
  ${row("Krämig tomatpasta", "[]")} ${row("Fisksoppa", '["fisk","helg"]')} ${row("Scones", '["kvällsfika"]')} ${row("Toast", '["enkel","ost"]')}`, (kitchen) => {
  expect(kitchen.list(1).map((r) => r.tags)).toEqual([["pasta"], ["fisk", "helg", "soppa"], ["kvällsfika"], ["ost"]]);
  expect(kitchen.list(1).map((r) => r.difficulty)).toEqual([null, null, null, "easy"]);
  expect(kitchen.notesOf(1)).toEqual([]);
}));

it("leaves out what a household had hidden, and nobody in it wanted again", () => upgraded(7, `${HOME}
  insert into users (id, sub, name, created_at) values (2, 'b', 'B', 1), (3, 'c', 'C', 1); insert into households (id, invite_code, created_at) values (2, 'y', 1);
  insert into members (user_id, household_id, joined_at) values (2, 1, 1), (3, 2, 1); ${["Nej", "Delad", "Okej", "Annans"].map((x) => row(x, "[]")).join(" ")}
  insert into reviews (recipe_id, user_id, verdict, comment, updated_at) values (1, 1, 'no', 'Trist', 1), (1, 2, 'ok', '', 1), (2, 1, 'no', '', 1), (2, 2, 'again', '', 1), (3, 1, 'ok', '', 1), (4, 3, 'no', '', 1), (1, 3, null, 'Hm', 1);`, (kitchen) => {
  const out = (hid: number) => kitchen.list(hid).filter((r) => r.excluded).map((r) => r.title);
  expect([out(1), out(2)]).toEqual([["Nej"], ["Annans"]]);
  expect(kitchen.list(1).map((r) => r.remarks)).toEqual([[{ userId: 1, comment: "Trist" }], [], [], []]);
}));
