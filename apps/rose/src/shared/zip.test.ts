import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { crc32, zipOf } from "./zip";

const text = (s: string) => new TextEncoder().encode(s);

it("reckons the sum that every ZIP is checked against", () => expect(crc32(text("123456789"))).toBe(0xcbf43926));

it("packs files that another program can take out again", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rose-zip-")), file = path.join(dir, "kit.zip");
  try {
    writeFileSync(file, zipOf([{ name: "städjan.jpg", data: text("a picture") }, { name: "tom.jpg", data: text("") }, { name: "c.jpg", data: text("another") }]));
    const said = execFileSync("python3", ["-I", "-c", "import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps([z.testzip(), {n: z.read(n).decode() for n in z.namelist()}]))", file], { encoding: "utf8" });
    expect(JSON.parse(said)).toEqual([null, { "städjan.jpg": "a picture", "tom.jpg": "", "c.jpg": "another" }]);
  } finally { rmSync(dir, { recursive: true }); }
});
