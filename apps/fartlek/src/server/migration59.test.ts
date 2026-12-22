import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, describe, expect, it } from "vitest";
import { createDb } from "./db";
import * as repo from "./repo";

/** The three sports' migration (docs/decisions/fartlek-triathlon.md) on a database that already holds a runner's data. */
const FOLDER = path.resolve(process.cwd(), "drizzle");
const LAST_BEFORE = 58;
const TOUCHED = ["thresholds", "activities", "blocks", "hr_efforts", "power_efforts", "laps", "races", "session_templates", "user_settings", "workouts"] as const;
const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "fartlek-mig-")); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

interface Column { name: string; type: string; pk: number }
type Row = Record<string, unknown>;

/** A database as it was before: only the migrations up to 0058, with two rows per user in every touched table and a value in every column. */
function before() {
  const dir = tmp(), old = path.join(dir, "drizzle"), file = path.join(dir, "app.db");
  fs.cpSync(FOLDER, old, { recursive: true });
  const journalFile = path.join(old, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalFile, "utf8")) as { entries: { idx: number }[] };
  fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= LAST_BEFORE) }));
  const db = new Database(file);
  migrate(drizzle(db), { migrationsFolder: old });
  const rows: Record<string, Row[]> = {};
  db.prepare("insert into users (id, sub, created_at) values (1, 'a', 1), (2, 'b', 2)").run();
  for (const table of TOUCHED) {
    const cols = db.prepare(`pragma table_info(${table})`).all() as Column[];
    expect(cols.map((c) => c.name), table).not.toContain("sports");
    for (const user of [1, 2]) for (const n of table === "user_settings" ? [1] : [1, 2]) {
      const seed = user * 10 + n;
      const row = Object.fromEntries(cols.map((c, i): [string, unknown] => [c.name,
        c.name === "user_id" ? user : c.name === "id" && c.type === "INTEGER" ? seed
          : /date|week/.test(c.name) && c.type === "TEXT" ? `2026-0${n}-0${user}` : c.type === "TEXT" ? `${c.name}-${seed}` : c.type === "REAL" ? seed + i + 0.25 : seed + i]));
      db.prepare(`insert into ${table} (${cols.map((c) => `"${c.name}"`).join(",")}) values (${cols.map(() => "?").join(",")})`).run(...Object.values(row));
    }
    rows[table] = db.prepare(`select * from ${table} order by rowid`).all() as Row[];
  }
  db.close();
  return { file, rows };
}

describe("migration 0059", () => {
  it("keeps every row and every value, and makes what was there running", () => {
    const { file, rows } = before(), db = createDb(file), raw = db.$client;
    for (const table of TOUCHED) {
      const now = raw.prepare(`select * from ${table} order by rowid`).all() as Row[];
      expect(now.length, table).toBe(rows[table].length);
      now.forEach((r, i) => expect(r, table).toMatchObject(rows[table][i]));
    }
    for (const table of ["thresholds", "power_efforts", "hr_efforts"]) expect(raw.prepare(`select distinct sport from ${table}`).all(), table).toEqual([{ sport: "run" }]);
    expect(raw.prepare("select distinct kind, legs from races").all()).toEqual([{ kind: "run", legs: null }]);
    expect(raw.prepare("select distinct sports, sport_zones from user_settings").all()).toEqual([{ sports: "", sport_zones: null }]);
    expect(raw.prepare("select distinct effort, brick_of from workouts").all()).toEqual([{ effort: null, brick_of: null }]);
    expect(repo.listRunThresholds(db, 1)).toHaveLength(2);
    raw.close();
  });

  it("lets a date hold a threshold per sport, and still only one of each", () => {
    const { file } = before(), db = createDb(file), raw = db.$client;
    const add = (sport: string) => raw.prepare("insert into thresholds (user_id, effective_date, sport, hr) values (1, '2026-01-01', ?, 160)").run(sport);
    expect(() => add("run")).toThrow(/UNIQUE/);
    add("bike");
    add("swim");
    expect(() => add("bike")).toThrow(/UNIQUE/);
    raw.close();
  });

  it("only adds: no table is written over", () => {
    const sql = fs.readFileSync(path.join(FOLDER, fs.readdirSync(FOLDER).find((f) => f.startsWith("0059"))!), "utf8");
    expect(sql).not.toMatch(/DROP TABLE|RENAME|INSERT INTO|DELETE FROM|^UPDATE `/im);
  });
});
