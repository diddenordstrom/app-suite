import { describe, expect, it } from "vitest";
import { draw, problem, repair, type Draw, type Rules } from "./draw";

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const fits = (d: Draw, ids: string[], rules: Rules) => {
  expect([...d.keys()].sort()).toEqual([...ids].sort());
  expect([...d.values()].sort()).toEqual([...ids].sort());
  for (const [a, b] of d) {
    expect(a).not.toBe(b);
    for (const set of rules) expect(set.includes(a) && set.includes(b)).toBe(false);
  }
};
const mutual = (d: Draw) => [...d].filter(([a, b]) => d.get(b) === a).length;
const changes = (before: Draw, after: Draw) => [...after].filter(([a, b]) => before.has(a) && before.get(a) !== b).map(([a]) => a);

describe("draw", () => {
  it("gives everyone somebody else, keeps the rules and lets nobody have each other", () => {
    for (let n = 3; n <= 14; n++) for (let i = 0; i < 20; i++) {
      const ids = people(n), rules = n > 5 ? [["p0", "p1"], ["p2", "p3", "p4"]] : [];
      const d = draw(ids, rules)!;
      fits(d, ids, rules);
      expect(mutual(d)).toBe(0);
    }
  });
  it("lets chance decide", () => {
    const got = new Map<string, number>();
    for (let i = 0; i < 4000; i++) { const to = draw(people(5), [["p0", "p1"]])!.get("p0")!; got.set(to, (got.get(to) ?? 0) + 1); }
    expect([...got.keys()].sort()).toEqual(["p2", "p3", "p4"]);
    for (const n of got.values()) expect(n).toBeGreaterThan(1100);
  });
  it("finds the only way there is, also when two then have each other", () => {
    const d = draw(people(4), [["p0", "p1"], ["p2", "p3"], ["p0", "p2"], ["p1", "p3"]])!;
    expect([...d]).toEqual([["p0", "p3"], ["p1", "p2"], ["p2", "p1"], ["p3", "p0"]]);
  });
  it("handles two big households, and 40 people", () => {
    const ids = people(20), rules = [ids.slice(0, 10), ids.slice(10)];
    fits(draw(ids, rules)!, ids, rules);
    fits(draw(people(40), [])!, people(40), []);
  });
  it("says no when it can't be done", () => {
    expect(draw(people(3), [["p0", "p1"]])).toBeNull();
    expect(draw(people(5), [["p0", "p1", "p2"]])).toBeNull();
    expect(draw(["p0"], [])).toBeNull();
  });
});

describe("problem", () => {
  it("names the one who has nobody left, or says that it doesn't add up", () => {
    expect(problem(people(4), [["p0", "p1"]])).toBeNull();
    expect(problem(people(4), [["p0", "p1"], ["p0", "p2", "p3"]])).toEqual({ stuck: "p0" });
    expect(problem(people(5), [["p0", "p1", "p2"]])).toEqual({ stuck: null });
  });
});

describe("repair", () => {
  it("changes one slip when someone leaves, and it gets the one that they had", () => {
    for (let n = 4; n <= 12; n++) for (let i = 0; i < 20; i++) {
      const before = draw(people(n), [])!, ids = people(n).slice(1);
      const giver = [...before].find(([, b]) => b === "p0")![0];
      const after = repair(ids, [], before, new Set())!;
      fits(after, ids, []);
      expect(changes(before, after)).toEqual([giver]);
      expect(after.get(giver)).toBe(before.get("p0"));
    }
  });
  it("changes one slip when someone joins, by chance", () => {
    const before = draw(people(6), [])!, seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const after = repair(people(7), [], before, new Set())!;
      fits(after, people(7), []);
      const [who, ...rest] = changes(before, after);
      expect(rest).toEqual([]);
      expect(after.get(who)).toBe("p6");
      expect(after.get("p6")).toBe(before.get(who));
      seen.add(who);
    }
    expect(seen.size).toBe(6);
  });
  it("leaves those who have bought alone when someone joins", () => {
    const before = draw(people(6), [])!;
    for (let i = 0; i < 50; i++) expect(changes(before, repair(people(7), [], before, new Set(["p0", "p1", "p2", "p3", "p4"]))!)).toEqual(["p5"]);
  });
  it("changes several who haven't bought before one who has", () => {
    // p0 leaves, p5 had them and would get p1, but they don't give to each other.
    const before: Draw = new Map([["p0", "p1"], ["p1", "p2"], ["p2", "p3"], ["p3", "p4"], ["p4", "p5"], ["p5", "p0"]]);
    const rules = [["p5", "p1"]], ids = people(6).slice(1);
    const after = repair(ids, rules, before, new Set(["p2"]))!;
    fits(after, ids, rules);
    expect(changes(before, after)).not.toContain("p2");
    expect(changes(before, after)).toHaveLength(2);
  });
  it("says no when nobody can take over", () => {
    const before = draw(people(4), [["p0", "p1"]])!;
    expect(repair(["p0", "p1", "p2"], [["p0", "p1"]], before, new Set())).toBeNull();
  });
});
