import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";

const apply = (db: Database.Database, file: string) => {
  for (const s of fs.readFileSync(path.resolve("drizzle", file), "utf8").split("--> statement-breakpoint")) db.exec(s);
};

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

describe("0001 trainings", () => {
  it("adds the trainings table, deleted with its gang but not with its player's absence", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    apply(db, "0000_init.sql");
    apply(db, fs.readdirSync(path.resolve("drizzle")).find((f) => /^0001_.*\.sql$/.test(f)) as string);
    const tables = db.prepare("select name from sqlite_master where type = 'table' order by name").all();
    expect(tables).toEqual([{ name: "gangs" }, { name: "matches" }, { name: "players" }, { name: "trainings" }]);
    db.exec("insert into gangs values ('g1', 'AAAAA', 'A', 0)");
    db.exec("insert into players values ('p1', 'g1', 'Anna', 0, 0)");
    db.exec("insert into trainings values ('t1', 'g1', 'p1', 'clock', '{}', '[]', 0, 0, null, null)");
    expect(() => db.exec("insert into trainings values ('t2', 'g1', 'nobody', 'clock', '{}', '[]', 0, 0, null, null)")).toThrow(/FOREIGN KEY/);
    db.exec("delete from gangs where id = 'g1'");
    // the gang's players are removed first by cascade, then its trainings
    expect(db.prepare("select count(*) as n from trainings").get()).toEqual({ n: 0 });
  });
});
