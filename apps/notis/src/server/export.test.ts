import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Note } from "../shared/api";
import { newPerson } from "../shared/people";
import { exportFiles, exportZip } from "./export";

const note = (text: string, tags: string[] = []): Note => ({ id: text, text, tags, links: [], recordings: [], createdAt: new Date(2027, 0, 5, 9, 7).getTime(), updatedAt: 0 });

describe("export", () => {
  it("writes one readable file per note, with names that never clash", () => {
    const files = exportFiles([note("Köp däck / fälgar till bilen i vår snart", ["#bilen", "@Karin"]), note("Hej"), note("hej"), note("")]);
    expect(files.map((f) => f.name)).toEqual(["2027-01-05 0907 Köp däck  fälgar till bilen.md", "2027-01-05 0907 Hej.md", "2027-01-05 0907 hej 2.md", "2027-01-05 0907 utan text.md"]);
    expect(files[0].content).toContain('tags: ["bilen"]\npeople: ["Karin"]');
    expect(files[0].content.endsWith("\nKöp däck / fälgar till bilen i vår snart\n")).toBe(true);
  });

  it("writes links the way Obsidian reads them", () => {
    const [a] = exportFiles([{ ...note("Ett"), links: ["Två", "borta"] }, note("Två")]);
    expect(a.content.endsWith("\nEtt\n\n[[2027-01-05 0907 Två]]\n")).toBe(true);
  });

  it("makes a zip other programs open", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notis-"));
    try {
      fs.writeFileSync(path.join(dir, "n.zip"), exportZip([note("Åäö"), note("Två")], [{ ...newPerson("@Karin", 0), town: "Umeå" }], new Date()));
      const read = "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))";
      const out = JSON.parse(execFileSync("python3", ["-c", read, path.join(dir, "n.zip")], { encoding: "utf8" })) as Record<string, string>;
      expect(Object.keys(out)).toEqual(["2027-01-05 0907 Åäö.md", "2027-01-05 0907 Två.md", "People.md"]);
      expect(out["People.md"]).toBe("# Karin\n- town: Umeå\n");
      expect(out["2027-01-05 0907 Åäö.md"]).toContain("Åäö");
    } finally { fs.rmSync(dir, { recursive: true }); }
  });
});
