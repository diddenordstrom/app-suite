import { describe, expect, it } from "vitest";
import { forgetGang, migrateGangCode, readGangs, rememberGang } from "./gangs";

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

  it("moves a gang and its code-keyed data to a new code", () => {
    const data: Record<string, string> = {
      "pil.gangs": JSON.stringify([{ code: "BBBBB", name: "B" }, { code: "AAAAA", name: "A" }, { code: "CCCCC", name: "C" }]),
      "pil.active.AAAAA": "m", "pil.setup.AAAAA": "s", "pil.training.active.AAAAA": "ta", "pil.training.setup.AAAAA": "ts",
      "pil.matches.AAAAA": "mc", "pil.trainings.AAAAA": "tc", "pil.statPlayer.AAAAA": "p", "pil.active.BBBBB": "other",
    };
    const store = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; }, removeItem: (k: string) => { delete data[k]; } };
    expect(migrateGangCode("AAAAA", "ZZZZZ", store)).toEqual([{ code: "BBBBB", name: "B" }, { code: "ZZZZZ", name: "A" }, { code: "CCCCC", name: "C" }]);
    expect(Object.keys(data).filter((k) => k.endsWith("AAAAA"))).toEqual([]);
    expect(data["pil.active.ZZZZZ"]).toBe("m");
    expect(data["pil.training.setup.ZZZZZ"]).toBe("ts");
    expect(data["pil.statPlayer.ZZZZZ"]).toBe("p");
    expect(data["pil.matches.ZZZZZ"]).toBe("mc");
    expect(data["pil.active.BBBBB"]).toBe("other");
  });
});
