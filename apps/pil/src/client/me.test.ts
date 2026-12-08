import { describe, expect, it } from "vitest";
import { mePlayer, readMe, shouldAsk, writeMe } from "./me";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const players = [{ id: "a", archived: false }, { id: "b", archived: true }];

describe("me", () => {
  it("is remembered per gang", () => {
    const s = memory();
    expect(readMe("ABCDE", s)).toBeNull();
    writeMe("ABCDE", "a", s);
    expect(readMe("ABCDE", s)).toBe("a");
    expect(readMe("FGHJK", s)).toBeNull();
  });

  it("asks until answered, and again when the player is gone or archived", () => {
    expect(shouldAsk(null, players)).toBe(true);
    expect(shouldAsk("a", players)).toBe(false);
    expect(shouldAsk("skip", players)).toBe(false);
    expect(shouldAsk("b", players)).toBe(true);
    expect(shouldAsk("gone", players)).toBe(true);
    expect(mePlayer("a", players)?.id).toBe("a");
    expect(mePlayer("b", players)).toBeNull();
  });
});
