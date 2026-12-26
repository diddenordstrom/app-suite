import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { items, lists } from "./db/schema";

const KEY = "k".repeat(32);
let app: ReturnType<typeof createApp>;
let db: Db;
let household: number;

const call = async (path: string, body: unknown, headers: Record<string, string> = { authorization: `Bearer ${KEY}` }) => {
  const r = await app.request(`/api${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const list = (over: object = {}) => ({ sub: "dev-user", householdId: household, title: "Vecka 53", items: [{ text: "Grädde", quantity: "2 dl", note: "Tomatsoppa" }], ...over });

beforeEach(async () => {
  db = createDb(":memory:");
  app = createApp(db, loadConfig({ AUTH_MODE: "dev", RECEPT_KEY: KEY } as NodeJS.ProcessEnv));
  await call("/households", { name: "Hemma" }, {});
  household = ((await call("/recept/households", { sub: "dev-user" })).body.households as { id: number }[])[0]!.id;
});

describe("the door for Recept", () => {
  it("needs the key, and is closed without one", async () => {
    expect((await call("/recept/households", { sub: "dev-user" }, {})).status).toBe(401);
    expect((await call("/recept/list", list(), { authorization: "Bearer wrong" })).status).toBe(401);
    app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    expect((await call("/recept/households", { sub: "dev-user" }, { authorization: "Bearer " })).status).toBe(404);
  });
  it("makes a list, and adds to it while it is open", async () => {
    const first = await call("/recept/list", list());
    const second = await call("/recept/list", list({ items: [{ text: "Lax", quantity: null, note: null }] }));
    expect(second.body.listId).toBe(first.body.listId);
    expect(db.select().from(items).all().map((i) => [i.text, i.quantity, i.note, i.status, i.position])).toEqual([["Grädde", "2 dl", "Tomatsoppa", "open", 1], ["Lax", null, null, "open", 2]]);
    db.update(lists).set({ archivedAt: 1 }).run();
    expect((await call("/recept/list", list())).body.listId).not.toBe(first.body.listId);
  });
  it("only reaches households the person is in", async () => {
    expect((await call("/recept/households", { sub: "someone-else" })).body).toEqual({ households: [] });
    expect((await call("/recept/list", list({ sub: "someone-else" }))).status).toBe(403);
    expect((await call("/recept/list", list({ items: [] }))).status).toBe(400);
  });
  it("wants a real key in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production", SESSION_SECRET: KEY, OIDC_ISSUER: "https://x", OIDC_CLIENT_ID: "x", RECEPT_KEY: "short" } as NodeJS.ProcessEnv)).toThrow("RECEPT_KEY");
  });
});
