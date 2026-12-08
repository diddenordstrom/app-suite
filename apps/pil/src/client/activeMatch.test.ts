import { describe, expect, it } from "vitest";
import type { MatchConfig } from "@/shared/api";
import { clearActive, DEFAULT_SETUP, readActive, readSetup, saveActive, saveSetup, type Setup } from "./activeMatch";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

const match: MatchConfig = {
  id: "7b0c8f3e-0000-4000-8000-000000000001",
  game: "501",
  out: "double",
  legsToWin: 2,
  players: [{ playerId: "p1" }, { guest: "Robin" }],
  events: [],
  startedAt: 1,
};

describe("active match", () => {
  it("round-trips per gang and clears", () => {
    const s = memory();
    expect(readActive("AAAAA", s)).toBeNull();
    saveActive("AAAAA", match, s);
    expect(readActive("AAAAA", s)).toEqual(match);
    expect(readActive("BBBBB", s)).toBeNull();
    clearActive("AAAAA", s);
    expect(readActive("AAAAA", s)).toBeNull();
  });
  it("ignores garbage and malformed matches", () => {
    const s = memory();
    s.setItem("pil.active.AAAAA", "nope");
    expect(readActive("AAAAA", s)).toBeNull();
    s.setItem("pil.active.AAAAA", JSON.stringify({ ...match, legsToWin: 4 }));
    expect(readActive("AAAAA", s)).toBeNull();
  });
});

describe("remembered setup", () => {
  it("defaults, round-trips and repairs bad fields", () => {
    const s = memory();
    expect(readSetup("AAAAA", s)).toEqual(DEFAULT_SETUP);
    const setup: Setup = { playerIds: ["a", "b"], game: "cricket", out: "master", legs: 3, start: "bull" };
    saveSetup("AAAAA", setup, s);
    expect(readSetup("AAAAA", s)).toEqual(setup);
    s.setItem("pil.setup.AAAAA", JSON.stringify({ playerIds: ["a", 5], game: "701", legs: 4 }));
    expect(readSetup("AAAAA", s)).toEqual({ ...DEFAULT_SETUP, playerIds: ["a"] });
  });
});
