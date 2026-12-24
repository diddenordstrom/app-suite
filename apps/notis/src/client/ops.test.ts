import { describe, expect, it } from "vitest";
import type { Note } from "@/shared/api";
import { tagKey } from "@/shared/tags";
import { applyOp, filterNotes, type Op } from "./ops";

const note = (id: string, text: string, tags: string[] = [], createdAt = 1): Note => ({ id, text, tags, voice: false, status: "ready", hasAudio: false, createdAt, updatedAt: 1 });
const run = (start: Note[], ...ops: Op[]) => ops.reduce<Note[]>(applyOp, start);

describe("applyOp", () => {
  it("adds a written note on top, tagged, and only once", () => {
    const op: Op = { kind: "text", id: "b", text: "Karin ringde", tags: [], createdAt: 2 };
    const after = run([note("a", "Hej", ["@Karin"])], op, op);
    expect(after.map((n) => [n.id, n.tags])).toEqual([["b", ["@Karin"]], ["a", ["@Karin"]]]);
  });
  it("writing the text of a waiting memo settles it", () => {
    const [n] = run([], { kind: "voice", id: "a", tags: [], createdAt: 1, mime: "audio/mp4", data: new ArrayBuffer(1) }, { kind: "update", id: "a", text: "Själv" });
    expect(n).toMatchObject({ status: "ready", text: "Själv" });
  });
  it("splits in place and can be repeated", () => {
    const op: Op = { kind: "split", id: "b", pieces: [{ id: "b", text: "Ett." }, { id: "c", text: "Två #x" }] };
    const after = run([note("b", "Ett. Två #x", ["@Karin", "#x"], 10), note("a", "Hej", [], 1)], op);
    expect(after.map((n) => [n.id, n.tags])).toEqual([["b", ["@Karin"]], ["c", ["@Karin", "#x"]], ["a", []]]);
  });
  it("removes and brings back in the same place", () => {
    const start = [note("c", "3", [], 3), note("b", "2", [], 2), note("a", "1", [], 1)];
    const gone = run(start, { kind: "remove", id: "b" });
    expect(gone.map((n) => n.id)).toEqual(["c", "a"]);
    expect(run(gone, { kind: "restore", note: start[1] })).toEqual(start);
  });
  it("leaves the list it was given alone", () => {
    const start = Object.freeze([Object.freeze(note("a", "1"))]) as Note[];
    expect(() => run(start, { kind: "text", id: "b", text: "x", tags: [], createdAt: 5 }, { kind: "update", id: "a", text: "y" })).not.toThrow();
  });
});

describe("filterNotes", () => {
  const notes = [note("a", "Köp däck till våren", ["#bilen"]), note("b", "Karin har däck i garaget", ["@Karin"])];
  it("needs every word, in text or tags, and the tag", () => {
    const ids = (q: string, tag: string | null = null) => filterNotes(notes, q, tag, tagKey).map((n) => n.id);
    expect(ids("DÄCK")).toEqual(["a", "b"]);
    expect(ids("däck bilen")).toEqual(["a"]);
    expect(ids("däck", "@karin")).toEqual(["b"]);
    expect(ids("cykel")).toEqual([]);
  });
});
