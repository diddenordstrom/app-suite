import { describe, expect, it } from "vitest";
import type { Note } from "@/shared/api";
import { newPerson } from "@/shared/people";
import { DEFAULT_RULES } from "@/shared/rules";
import { filterNotes } from "@/shared/search";
import { applyOp, type Op, type World } from "./ops";

const note = (id: string, text: string, tags: string[] = [], createdAt = 1): Note => ({ id, text, tags, links: [], recordings: [], pictures: [], remindAt: null, happenedOn: null, createdAt, updatedAt: 1 });
const run = (start: Note[], ...ops: Op[]) => ops.reduce<World>(applyOp, { notes: start, people: [], rules: DEFAULT_RULES }).notes;

describe("applyOp", () => {
  it("adds a written note on top, tagged, and only once", () => {
    const op: Op = { kind: "text", id: "b", text: "Karin ringde", tags: [], createdAt: 2 };
    const after = run([note("a", "Hej", ["@Karin"])], op, op);
    expect(after.map((n) => [n.id, n.tags])).toEqual([["b", ["@Karin"]], ["a", ["@Karin"]]]);
  });
  it("puts what was said in the note that is there, or a new one", () => {
    const voice = (id: string): Op => ({ kind: "voice", id, rec: `r-${id}`, tags: ["#x"], createdAt: 9, mime: "audio/mp4", data: new ArrayBuffer(1) });
    const after = run([note("a", "Hej")], voice("a"), voice("a"), voice("b"));
    expect(after).toMatchObject([{ id: "b", text: "", tags: ["#x"], recordings: [{ status: "waiting" }] }, { id: "a", text: "Hej", tags: [], recordings: [{ id: "r-a" }] }]);
    expect(after[1].recordings).toHaveLength(1);
  });
  it("moves a note to the day it is about, and back", () => {
    const start = [note("b", "Ny", [], Date.UTC(2026, 11, 26, 9)), note("a", "Gammal", [], Date.UTC(2026, 11, 20, 9))];
    const moved = run(start, { kind: "update", id: "b", happenedOn: "2026-12-12" });
    expect(moved.map((n) => [n.id, n.happenedOn])).toEqual([["a", null], ["b", "2026-12-12"]]);
    expect(run(moved, { kind: "update", id: "b", text: "Nyare" })[1].happenedOn).toBe("2026-12-12");
    expect(run(moved, { kind: "update", id: "b", happenedOn: null }).map((n) => n.id)).toEqual(["b", "a"]);
  });
  it("links both ways, and lets go both ways", () => {
    const linked = run([note("a", "1"), note("b", "2")], { kind: "update", id: "a", links: ["b", "gone"] });
    expect(linked.map((n) => n.links)).toEqual([["b"], ["a"]]);
    expect(run(linked, { kind: "remove", id: "b" }).map((n) => n.links)).toEqual([[]]);
    expect(run(linked, { kind: "update", id: "b", links: [] }).map((n) => n.links)).toEqual([[], []]);
  });
  it("adds a picture to a note or as one, and takes it away", () => {
    const picture = { id: "p", width: 4, height: 3 };
    const snap: Op = { kind: "picture", id: "a", picture, tags: ["#x"], createdAt: 5, data: new ArrayBuffer(1), small: new ArrayBuffer(1) };
    const after = run([], snap, snap);
    expect(after).toMatchObject([{ id: "a", text: "", tags: ["#x"], pictures: [picture] }]);
    const gone = run(after, { kind: "unpicture", id: "a", pic: "p" });
    expect(gone[0].pictures).toEqual([]);
    expect(run(gone, { kind: "repicture", id: "a", picture })[0].pictures).toEqual([picture]);
  });
  it("tags many at once, and takes it off again", () => {
    const start = [note("a", "1", ["#x"]), note("b", "2"), note("c", "3")];
    const tagged = run(start, { kind: "tagMany", tag: "@Karl", ids: ["a", "b"] });
    expect(tagged.map((n) => n.tags)).toEqual([["#x", "@Karl"], ["@Karl"], []]);
    expect(run(tagged, { kind: "tagMany", tag: "@Karl", ids: ["a", "b"], off: true })).toEqual(start);
  });
  it("splits in place and can be repeated", () => {
    const op: Op = { kind: "split", id: "b", pieces: [{ id: "b", text: "Ett." }, { id: "c", text: "Två #x" }] };
    const after = run([note("b", "Ett. Två #x", ["@Karin", "#x"], 10), note("a", "Hej", [], 1)], op);
    expect(after.map((n) => [n.id, n.tags, n.links])).toEqual([["b", ["@Karin"], ["c"]], ["c", ["@Karin", "#x"], ["b"]], ["a", [], []]]);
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

describe("people", () => {
  it("are added by the first detail and found by another name at once", () => {
    const world = ([{ kind: "person", tag: "@Karl", patch: { also: ["Kalle"] }, at: 5 }, { kind: "person", tag: "@karl", patch: { town: "Umeå" }, at: 9 }, { kind: "text", id: "a", text: "Kalle ringde", tags: [], createdAt: 1 }] satisfies Op[])
      .reduce<World>(applyOp, { notes: [], people: [], rules: DEFAULT_RULES });
    expect(world.people).toMatchObject([{ tag: "@Karl", town: "Umeå", also: ["Kalle"], addedAt: 5 }]);
    expect(world.notes[0].tags).toEqual(["@Karl"]);
    expect(applyOp(world, { kind: "forget", tag: "@Karl" }).people).toEqual([]);
  });
});

it("a renamed tag changes on notes, people and rules at once", () => {
  const own = [{ id: "r", words: ["x"], tags: ["@Karin"], linkTo: null }];
  const world = applyOp({ notes: [note("a", "Hej @Karin", ["@Karin"])], people: [{ ...newPerson("@Karin", 1), town: "Umeå" }], rules: { ...DEFAULT_RULES, own } }, { kind: "rename", from: "@Karin", to: "@Kajsa" });
  expect(world).toMatchObject({ notes: [{ text: "Hej @Kajsa", tags: ["@Kajsa"] }], people: [{ tag: "@Kajsa", town: "Umeå", also: ["Karin"] }], rules: { own: [{ tags: ["@Kajsa"] }] } });
});

it("a tag that is taken away goes from notes, people and rules", () => {
  const world = applyOp({ notes: [note("a", "Hej @Karin", ["@Karin", "#x"])], people: [newPerson("@Karin", 1)], rules: { ...DEFAULT_RULES, own: [{ id: "r", words: ["x"], tags: ["@Karin"], linkTo: null }] } }, { kind: "dropTag", tag: "@karin" });
  expect(world).toMatchObject({ notes: [{ text: "Hej Karin", tags: ["#x"] }], people: [], rules: { own: [] } });
});

describe("filterNotes", () => {
  const notes = [note("a", "Köp däck till våren", ["#bilen"]), note("b", "Karin har däck i garaget", ["@Karin"])];
  it("needs every word, in text or tags, and the tag", () => {
    const ids = (q: string, tag: string | null = null) => filterNotes(notes, q, tag ? [tag] : null).map((n) => n.id);
    expect(ids("DÄCK")).toEqual(["a", "b"]);
    expect(ids("däck bilen")).toEqual(["a"]);
    expect(ids("däck", "@karin")).toEqual(["b"]);
    expect(ids("cykel")).toEqual([]);
    expect(ids("januari 1970 däck köp")).toEqual(["a"]);
  });
});
