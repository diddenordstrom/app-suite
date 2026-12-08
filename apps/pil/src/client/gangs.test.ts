import { describe, expect, it } from "vitest";
import { forgetGang, readGangs, rememberGang } from "./gangs";

const memory = (initial?: string) => {
  let v = initial ?? null;
  return { getItem: () => v, setItem: (_: string, s: string) => { v = s; } };
};

describe("remembered gangs", () => {
  it("starts empty and survives garbage", () => {
    expect(readGangs(memory())).toEqual([]);
    expect(readGangs(memory("not json"))).toEqual([]);
    expect(readGangs(memory('{"a":1}'))).toEqual([]);
  });
  it("keeps the most recent first without duplicates", () => {
    const s = memory();
    rememberGang({ code: "AAAAA", name: "A" }, s);
    rememberGang({ code: "BBBBB", name: "B" }, s);
    rememberGang({ code: "AAAAA", name: "A2" }, s);
    expect(readGangs(s)).toEqual([{ code: "AAAAA", name: "A2" }, { code: "BBBBB", name: "B" }]);
  });
  it("forgets a gang", () => {
    const s = memory();
    rememberGang({ code: "AAAAA", name: "A" }, s);
    expect(forgetGang("AAAAA", s)).toEqual([]);
    expect(readGangs(s)).toEqual([]);
  });
});
