import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./db";
import { icaAccounts, users } from "./db/schema";
import { createIca, fullNumber } from "./ica";

// The well-known made-up number.
const NUMBER = "191212121212", PIN = "4711";
interface Call { method: string; url: URL; form: URLSearchParams; json: Record<string, unknown> | null; headers: Headers }

/** As much of ICA as is used, as strict as the real one is said to be. */
function fakeIca() {
  const s = { calls: [] as Call[], lists: [] as { offlineId: string; title: string; rows: { productName: string }[] }[], challenge: "", refresh: "r1", access: "a1", gone: false, down: false, away: "" };
  const reply = (status: number, body: unknown = "", headers: Record<string, string> = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  const fetcher = (async (address: string, init: RequestInit) => {
    const url = new URL(address), headers = new Headers(init.headers), body = String(init.body ?? "");
    const call: Call = { method: init.method!, url, headers, form: new URLSearchParams(body), json: body.startsWith("{") ? (JSON.parse(body) as Record<string, unknown>) : null };
    s.calls.push(call);
    const { form } = call;
    if (url.host === "ims.icagruppen.se") switch (`${call.method} ${url.pathname}`) {
      case "POST /oauth/v2/token":
        if (form.get("grant_type") === "client_credentials") return form.get("client_secret") === "app" ? reply(200, { access_token: "boot" }) : reply(401, {});
        if (form.get("grant_type") === "authorization_code") return form.get("code") === "c1" && crypto.createHash("sha256").update(form.get("code_verifier")!).digest("base64url") === s.challenge ? reply(200, { access_token: s.access, refresh_token: s.refresh, expires_in: 900 }) : reply(400, {});
        if (s.gone || form.get("refresh_token") !== s.refresh || headers.get("authorization") !== `Basic ${Buffer.from("cid:cs").toString("base64")}`) return reply(400, {});
        s.refresh = `r${Number(s.refresh.slice(1)) + 1}`; s.access = `a${Number(s.access.slice(1)) + 1}`;
        return reply(200, { access_token: s.access, refresh_token: s.refresh, expires_in: 900 });
      case "POST /register": return headers.get("authorization") === "Bearer boot" ? reply(201, { client_id: "cid", client_secret: "cs", scope: "openid" }) : reply(401);
      case "GET /oauth/v2/authorize":
        if (s.away) return reply(302, "", { location: s.away });
        s.challenge = url.searchParams.get("code_challenge")!;
        return reply(302, "", { location: "/authn/authenticate/IcaCustomers?state=st1", "set-cookie": "sess=1; Path=/; HttpOnly" });
      case "GET /authn/authenticate/IcaCustomers": return reply(200, '<form><input type="hidden" name="csrf" value="x&amp;y"><input name="userName"><input type="password" name="password"></form>');
      case "POST /authn/authenticate/IcaCustomers":
        if (headers.get("cookie") !== "sess=1" || form.get("csrf") !== "x&y") return reply(500);
        return form.get("userName") === NUMBER && form.get("password") === PIN ? reply(200, '<form action="/oauth/v2/authorize"><input name="token" value="tk"/><input name="state" value="st1"/></form>') : reply(400, "<form><input name='userName'></form>");
      case "POST /oauth/v2/authorize": return form.get("token") === "tk" && form.get("state") === "st1" ? reply(303, "", { location: "icacurity://app?code=c1&state=st1" }) : reply(400);
    }
    if (s.down) return reply(503);
    if (url.host === "apim-pub.gw.ica.se" && s.away === "old") return reply(404);
    if (headers.get("authorization") !== `Bearer ${s.access}`) return reply(401);
    const path = url.pathname.split("/v1/shoppinglists")[1]!;
    if (call.method === "GET") return reply(200, { shoppingLists: s.lists });
    if (!path) { s.lists.push(call.json as unknown as (typeof s.lists)[number]); return reply(200, {}); }
    const list = s.lists.find((l) => path === `/${l.offlineId}/sync`);
    if (!list) return reply(404);
    list.rows.push(...(call.json!.createdRows as { productName: string }[]));
    return reply(200, {});
  }) as unknown as typeof fetch;
  return { s, fetcher };
}

let db: Db, fake: ReturnType<typeof fakeIca>, ica: ReturnType<typeof createIca>;
const config = { sessionSecret: "s".repeat(32), icaAppSecret: "app" };
beforeEach(() => {
  db = createDb(":memory:");
  db.insert(users).values([{ sub: "a", createdAt: 1 }, { sub: "b", createdAt: 1 }]).run();
  fake = fakeIca();
  ica = createIca(db, config, fake.fetcher);
});
const rows = () => fake.s.lists.map((l) => [l.title, l.rows.map((r) => r.productName)]);

it("reads a personnummer the ways it is written", () => {
  expect(["19121212-1212", "121212-1212", "1212121212", "121212-1213", "12", ""].map((n) => fullNumber(n, 2012))).toEqual([NUMBER, "201212121212", "201212121212", null, null, null]);
  expect(fullNumber("121212-1212", 2011)).toBe(NUMBER);
});

describe("signing in", () => {
  it("goes the whole way, and keeps neither number nor PIN", async () => {
    await ica.connect(1, NUMBER, PIN);
    expect([ica.connected(1), ica.connected(2)]).toEqual([true, false]);
    const kept = JSON.stringify(db.select().from(icaAccounts).all());
    for (const secret of [NUMBER, PIN, "r1", "a1"]) expect(kept).not.toContain(`"${secret}"`);
    expect(createIca(db, { ...config, sessionSecret: "other".repeat(8) }).connected(1)).toBe(false);
    ica.disconnect(1);
    expect(ica.connected(1)).toBe(false);
  });
  it("says so when ICA refuses, and tries once only", async () => {
    await expect(ica.connect(1, NUMBER, "0000")).rejects.toMatchObject({ status: 400, message: "ica refused" });
    expect(fake.s.calls.filter((c) => c.form.has("password"))).toHaveLength(1);
    expect(ica.connected(1)).toBe(false);
  });
  it("does not take the PIN anywhere else", async () => {
    fake.s.away = "https://evil.example/login";
    await expect(ica.connect(1, NUMBER, PIN)).rejects.toMatchObject({ message: "ica: open (sent elsewhere)" });
    expect(fake.s.calls.some((c) => c.url.host === "evil.example")).toBe(false);
  });
  it("tells the step that failed", async () => {
    await expect(createIca(db, { ...config, icaAppSecret: "wrong" }, fake.fetcher).connect(1, NUMBER, PIN)).rejects.toMatchObject({ status: 424, message: "ica: start (401)" });
  });
});

describe("sending", () => {
  beforeEach(() => ica.connect(1, NUMBER, PIN));
  it("makes the week's list, and adds to it the next time", async () => {
    await ica.send(1, "Vecka 53", [{ text: "Grädde 2 dl" }, { text: "Salt" }]);
    await ica.send(1, "Vecka 53", [{ text: "Lax 600 g" }]);
    expect(rows()).toEqual([["Vecka 53", ["Grädde 2 dl", "Salt", "Lax 600 g"]]]);
  });
  it("renews the key when it is old, once for two at a time, and when ICA says it is", async () => {
    fake.s.access = "a7";
    await Promise.all([ica.send(1, "A", [{ text: "x" }]), ica.send(1, "B", [{ text: "y" }])]);
    expect(rows().map((r) => r[0]).sort()).toEqual(["A", "B"]);
    expect(fake.s.calls.filter((c) => c.form.get("grant_type") === "refresh_token")).toHaveLength(1);
    await createIca(db, config, fake.fetcher).send(1, "C", [{ text: "z" }]);
    expect(rows()).toHaveLength(3);
  });
  it("lets go of the account when ICA has", async () => {
    fake.s.access = "a7"; fake.s.gone = true;
    await expect(ica.send(1, "A", [{ text: "x" }])).rejects.toMatchObject({ status: 409, message: "ica signed out" });
    expect(ica.connected(1)).toBe(false);
  });
  it("finds the other address, and stays connected through trouble", async () => {
    fake.s.away = "old";
    await ica.send(1, "A", [{ text: "x" }]);
    expect(rows()).toHaveLength(1);
    fake.s.down = true;
    await expect(ica.send(1, "A", [{ text: "y" }])).rejects.toMatchObject({ status: 424, message: "ica: read the lists (503)" });
    expect(ica.connected(1)).toBe(true);
  });
  it("is each user's own", async () => { await expect(ica.send(2, "A", [{ text: "x" }])).rejects.toMatchObject({ status: 409 }); });
});
