import { describe, expect, it } from "vitest";
import { isCode, normalizeCode } from "./codes";

describe("normalizeCode", () => {
  it("uppercases and drops ambiguous and other characters", () => {
    expect(normalizeCode("kx7qp")).toBe("KX7QP");
    expect(normalizeCode("k0o1il-x7")).toBe("KX7");
  });
  it("caps at five characters", () => expect(normalizeCode("abcdefgh")).toBe("ABCDE"));
});

describe("isCode", () => {
  it("accepts only full valid codes", () => {
    expect(isCode("KX7QP")).toBe(true);
    expect(isCode("KX7Q")).toBe(false);
    expect(isCode("KX7Q0")).toBe(false);
  });
});
