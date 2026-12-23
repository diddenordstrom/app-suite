import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, describe, expect, it } from "vitest";
import { createDb } from "./db";

/** Swimrun's migration (docs/decisions/fartlek-swimrun.md) on a database that already holds a runner's data: additions only. */
const FOLDER = path.resolve(process.cwd(), "drizzle");
const LAST_BEFORE = 59;
const TOUCHED = ["activities", "workouts", "session_templates", "races", "user_settings"] as const;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

interface Column { name: string; type: string }
type Row = Record<string, unknown>;

describe("migration 0060", () => {
  it("adds its columns and changes no value", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fartlek-mig-"));
    dirs.push(dir);
    const old = path.join(dir, "drizzle"), file = path.join(dir, "app.db");
    fs.cpSync(FOLDER, old, { recursive: true });
    const journalFile = path.join(old, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalFile, "utf8")) as { entries: { idx: number }[] };
    fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= LAST_BEFORE) }));
    const before = new Database(file);
    migrate(drizzle(before), { migrationsFolder: old });
    before.prepare("insert into users (id, sub, created_at) values (1, 'a', 1)").run();
    const rows: Record<string, Row[]> = {};
    for (const table of TOUCHED) {
      const cols = before.prepare(`pragma table_info(${table})`).all() as Column[];
      const row = cols.map((c, i) => (c.name === "user_id" || c.name === "id" && c.type === "INTEGER" ? 1 : c.type === "TEXT" ? `${c.name}-1` : c.type === "REAL" ? i + 0.25 : i));
      before.prepare(`insert into ${table} (${cols.map((c) => `"${c.name}"`).join(",")}) values (${cols.map(() => "?").join(",")})`).run(...row);
      rows[table] = before.prepare(`select * from ${table}`).all() as Row[];
    }
    before.close();

    const db = createDb(file).$client;
    const added: string[] = [];
    for (const table of TOUCHED) {
      const after = db.prepare(`select * from ${table}`).all() as Row[];
      expect(after, table).toMatchObject(rows[table]);
      for (const k of Object.keys(after[0])) if (!(k in rows[table][0])) { added.push(`${table}.${k}`); expect(after[0][k]).toBeNull(); }
    }
    // `createDb` runs every migration there is: `planned_on` is 0061's.
    expect(added).toEqual(["activities.segments", "workouts.course", "workouts.planned_on", "session_templates.course"]);
    db.close();
  });
});
