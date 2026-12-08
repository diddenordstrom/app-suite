import { describe, expect, it } from "vitest";
import { ANONYMOUS, lastActiveText, loginHref, parseMe } from "./session";

describe("parseMe", () => {
  it("treats garbage as signed out", () => {
    expect(parseMe(null)).toEqual(ANONYMOUS);
    expect(parseMe("x")).toEqual(ANONYMOUS);
    expect(parseMe({ admin: true })).toEqual(ANONYMOUS);
  });
  it("reads a signed-in admin and a signed-in non-admin", () => {
    expect(parseMe({ user: { name: "A", email: "a@example.com" }, admin: true, authMode: "oidc" })).toEqual({ user: { name: "A", email: "a@example.com" }, admin: true, authMode: "oidc" });
    expect(parseMe({ user: { name: null, email: "b@example.com" }, admin: false, authMode: "dev" }).admin).toBe(false);
  });
  it("never grants admin without a user or with a non-true flag", () => {
    expect(parseMe({ user: null, admin: true }).admin).toBe(false);
    expect(parseMe({ user: { name: "A", email: null }, admin: "yes" }).admin).toBe(false);
  });
});

describe("loginHref", () => {
  it("encodes the return path", () => {
    expect(loginHref("/admin")).toBe("/api/auth/login?returnTo=%2Fadmin");
  });
});

describe("lastActiveText", () => {
  const now = new Date(2026, 11, 8, 15).getTime();
  const words = { today: "i dag", yesterday: "i går" };
  it("says today and yesterday, otherwise a short date", () => {
    expect(lastActiveText(new Date(2026, 11, 8, 1).getTime(), now, "sv-SE", words)).toBe("i dag");
    expect(lastActiveText(new Date(2026, 11, 7, 23).getTime(), now, "sv-SE", words)).toBe("i går");
    expect(lastActiveText(new Date(2026, 10, 2).getTime(), now, "en-GB", words)).toBe("2 Nov");
    expect(lastActiveText(new Date(2025, 10, 2).getTime(), now, "en-GB", words)).toContain("2025");
  });
});
