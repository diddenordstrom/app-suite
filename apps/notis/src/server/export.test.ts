import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Note, Person } from "../shared/api";
import { newPerson } from "../shared/people";
import { exportFiles } from "./export";
import { zip } from "@homelab/server-kit";

const note = (text: string, tags: string[] = []): Note => ({ id: text, text, tags, links: [], recordings: [], pictures: [], remindAt: null, happenedOn: null, createdAt: new Date(2027, 0, 5, 9, 7).getTime(), updatedAt: 0 });
const files = (notes: Note[], people: Person[] = []) => [...exportFiles(notes, people, new Date(), (n, p) => Buffer.from(`${n}/${p}`))].map((f) => ({ name: f.name, content: f.content().toString() }));

describe("export", () => {
  it("writes one readable file per note, with names that never clash", () => {
    const out = files([note("Köp däck / fälgar till bilen i vår snart", ["#bilen", "@Karin"]), note("# Hej\nmer"), note("hej"), note("")]);
    expect(out.map((f) => f.name)).toEqual(["2027-01-05 0907 Köp däck  fälgar till bilen.md", "2027-01-05 0907 Hej.md", "2027-01-05 0907 hej 2.md", "2027-01-05 0907 utan text.md"]);
    expect(out[0].content).toContain('tags: ["bilen"]\npeople: ["Karin"]');
    expect(out[0].content.endsWith("\nKöp däck / fälgar till bilen i vår snart\n")).toBe(true);
  });

  it("names a note after the day it happened, and tells both", () => {
    const [f] = files([{ ...note("Vi åt ute"), happenedOn: "2026-12-12" }]);
    expect(f.name).toBe("2026-12-12 Vi åt ute.md");
    expect(f.content).toMatch(/created: 2027-01-05T.*\nhappened: 2026-12-12\n/);
  });

  it("writes links and pictures the way Obsidian reads them", () => {
    const out = files([{ ...note("Ett"), links: ["Två", "borta"], pictures: [{ id: "p", width: 1, height: 1 }] }, note("Två")]);
    expect(out[0].content.endsWith("\nEtt\n\n![[Bilder/2027-01-05 0907 Ett.jpg]]\n[[2027-01-05 0907 Två]]\n")).toBe(true);
    expect(out[1]).toEqual({ name: "Bilder/2027-01-05 0907 Ett.jpg", content: "Ett/p" });
  });

  it("makes a zip other programs open", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notis-"));
    try {
      const all = exportFiles([note("Åäö"), note("Två")], [{ ...newPerson("@Karin", 0), town: "Umeå" }], new Date(), () => Buffer.alloc(0));
      fs.writeFileSync(path.join(dir, "n.zip"), Buffer.concat([...zip(all)]));
      const read = "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))";
      const out = JSON.parse(execFileSync("python3", ["-c", read, path.join(dir, "n.zip")], { encoding: "utf8" })) as Record<string, string>;
      expect(Object.keys(out)).toEqual(["2027-01-05 0907 Åäö.md", "2027-01-05 0907 Två.md", "People.md"]);
      expect(out["2027-01-05 0907 Åäö.md"]).toContain("Åäö");
      expect(out["People.md"]).toBe("# Karin\n- town: Umeå\n");
    } finally { fs.rmSync(dir, { recursive: true }); }
  });
});
