import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { subscribers } from "./db/schema";

const config = { port: 3900, databasePath: ":memory:", coffeeUrl: null };
function setup() {
  const db = createDb(":memory:"), app = createApp(db, config);
  const post = (path: string, body: unknown, ip = "1.1.1.1") => app.request(`/api/newsletter/${path}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "cf-connecting-ip": ip } });
  return { app, post, all: () => db.select().from(subscribers).all() };
}

describe("newsletter", () => {
  it("keeps an address once, whatever its case, and answers the same", async () => {
    const { post, all } = setup();
    expect((await post("join", { email: " Anna@Example.se ", lang: "en" })).status).toBe(200);
    expect(await (await post("join", { email: "anna@example.se" })).json()).toEqual({ ok: true });
    expect(all()).toHaveLength(1);
    expect(all()[0]).toMatchObject({ email: "anna@example.se", lang: "en" });
  });
  it("turns down what isn't an address", async () => {
    const { post, all } = setup();
    for (const email of ["", "anna", "anna@example", "a b@example.se", `${"a".repeat(250)}@example.se`, 7, null]) expect((await post("join", { email })).status).toBe(400);
    expect((await post("join", "x")).status).toBe(400);
    expect(all()).toHaveLength(0);
  });
  it("deletes the address of one who leaves, and only theirs", async () => {
    const { post, all } = setup();
    await post("join", { email: "a@example.se" });
    await post("join", { email: "b@example.se" });
    expect((await post("leave", { token: all()[0].token })).status).toBe(200);
    expect(all().map((s) => s.email)).toEqual(["b@example.se"]);
    expect((await post("leave", { token: "%" })).status).toBe(400);
  });
  it("stops one who sends in a lot of addresses", async () => {
    const { post } = setup();
    for (let i = 0; i < 10; i++) await post("join", { email: `a${i}@example.se` });
    expect((await post("join", { email: "one@more.se" })).status).toBe(429);
    expect((await post("join", { email: "one@more.se" }, "2.2.2.2")).status).toBe(200);
  });
});

it("has a coffee only when there is an address for it", async () => {
  const { app } = setup();
  expect(await (await app.request("/api/config")).json()).toEqual({ coffeeUrl: null });
  expect(loadConfig({ COFFEE_URL: "" } as NodeJS.ProcessEnv).coffeeUrl).toBeNull();
  expect(loadConfig({ COFFEE_URL: "https://example.com/x" } as NodeJS.ProcessEnv).coffeeUrl).toBe("https://example.com/x");
  expect(() => loadConfig({ COFFEE_URL: "javascript:alert(1)" } as NodeJS.ProcessEnv)).toThrow();
  expect((await app.request("/api/health")).status).toBe(200);
});
