import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

describe("0000_init", () => {
  it("creates the tables and keeps player names unique per gang, ignoring case", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    for (const s of fs.readFileSync(path.resolve("drizzle", "0000_init.sql"), "utf8").split("--> statement-breakpoint")) db.exec(s);
    const tables = db.prepare("select name from sqlite_master where type = 'table' order by name").all();
    expect(tables).toEqual([{ name: "gangs" }, { name: "matches" }, { name: "players" }]);
    db.exec("insert into gangs values ('g1', 'AAAAA', 'A', 0), ('g2', 'BBBBB', 'B', 0)");
    db.exec("insert into players values ('p1', 'g1', 'Anna', 0, 0)");
    expect(() => db.exec("insert into players values ('p2', 'g1', 'ANNA', 0, 0)")).toThrow(/UNIQUE/);
    db.exec("insert into players values ('p3', 'g2', 'anna', 0, 0)");
  });
});
