import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../shared/api";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { oauthClients, oauthTokens, pushKeys, pushSubscriptions, sessions, users } from "./db/schema";
import { ApiError } from "./http";
import type { Ica } from "./ica";
import type { Kvitt } from "./kvitt";
import { type Get, recipeIn } from "./link";
import { createPush, type Push } from "@homelab/server-kit";
import { serializeSigned } from "hono/utils/cookie";

const SECRET = "s".repeat(32);
const config = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://sso.example", OIDC_CLIENT_ID: "x", SESSION_SECRET: SECRET, PUBLIC_URL: "https://recept.example" } as NodeJS.ProcessEnv);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const now = () => new Date("2026-12-26T12:00:00Z");

let db: Db;
let app: ReturnType<typeof createApp>;
const send = vi.fn<Kvitt["send"]>();
const fetchPage = vi.fn<Get>();
const kvitt: Kvitt = { on: true, households: async (sub) => (sub === "anna" ? [{ id: 7, name: "Hemma" }] : []), send };

const icaSend = vi.fn<Ica["send"]>(), connect = vi.fn<Ica["connect"]>();
const ica: Ica = { on: true, connected: (id) => id === 1, connect, disconnect: () => {}, send: icaSend };

/** A signed-in person with a session of their own. */
async function person(sub: string, groups?: string[]) {
  const u = db.insert(users).values({ sub, name: sub, createdAt: 1 }).returning().get();
  db.insert(sessions).values({ id: `sid-${sub}`, userId: u.id, expiresAt: Date.now() + 1e8 }).run();
  const signed = async (name: string, value: string) => (await serializeSigned(name, value, SECRET)).split(";")[0]!;
  const cookie = [await signed("sid", `sid-${sub}`), ...(groups ? [await signed("grp", JSON.stringify({ sub, groups }))] : [])].join("; ");
  const call = async (method: string, path: string, body?: unknown) => {
    const raw = body instanceof Uint8Array;
    const r = await app.request(`/api${path}`, { method, headers: { cookie, ...(body !== undefined && !raw && { "content-type": "application/json" }) }, body: raw ? new Blob([new Uint8Array(body)]) : body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: r.headers.get("content-type")?.includes("json") ? ((await r.json()) as Record<string, unknown>) : null };
  };
  return { id: u.id, cookie, call, state: async () => (await call("GET", "/state")).body as unknown as State };
}
type Person = Awaited<ReturnType<typeof person>>;
const soup = { title: "Tomatsoppa", minutes: 25, servings: 4, tags: ["soppa"], ingredients: [{ amount: 2, unit: "dl", name: "grädde", step: 1 }, { amount: null, unit: "", name: "salt", step: null }], steps: ["Hacka.", "Koka."] };
const add = async (p: Person, r: object = soup) => (await p.call("POST", "/recipes", r)).body!.id as number;

let anna: Person, bo: Person;
beforeEach(async () => {
  db = createDb(":memory:");
  send.mockReset().mockResolvedValue({ listId: 1 });
  fetchPage.mockReset().mockRejectedValue(new ApiError(424, "unreachable"));
  icaSend.mockReset().mockResolvedValue(); connect.mockReset().mockRejectedValue(new ApiError(400, "ica refused"));
  app = createApp(db, config, { now, kvitt, fetchPage, ica });
  [anna, bo] = [await person("anna"), await person("bo")];
});

describe("recipes", () => {
  it("need a sign-in", async () => {
    for (const path of ["/state", "/kvitt", "/mcp/connections", "/recipes/1/picture"]) expect((await app.request(`/api${path}`)).status, path).toBe(401);
    expect((await app.request("/api/health")).status).toBe(200);
  });
  it("are saved, changed and removed", async () => {
    const id = await add(anna);
    expect((await anna.state()).recipes).toMatchObject([{ id, ...soup, source: "", picture: null, excluded: false, remarks: [] }]);
    await anna.call("PUT", `/recipes/${id}`, { steps: ["Koka.", "Hacka.", "Ät."] });
    expect((await anna.state()).recipes[0]!.ingredients[0]!.step).toBe(0);
    await anna.call("PUT", `/recipes/${id}`, { steps: ["Allt på en gång."] });
    expect((await anna.state()).recipes[0]!.ingredients[0]!.step).toBeNull();
    await anna.call("DELETE", `/recipes/${id}`);
    expect((await anna.state()).recipes).toEqual([]);
  });
  it.each([{ title: " " }, { servings: 0 }, { ingredients: [{ name: "x", step: 9 }] }, { ingredients: [{ name: "x", amount: -1 }] }, { tags: ["a,b"] }, { sourceUrl: "javascript:alert(1)" }, { steps: "Koka" }, { minutes: 1.5 }, { difficulty: "enkel" }])("are refused with %j", async (wrong) => {
    expect((await anna.call("POST", "/recipes", { ...soup, ...wrong })).status).toBe(400);
  });
  it("are everyone's to read, correct and plan, but not to remove", async () => {
    const id = await add(anna);
    await anna.call("PUT", `/recipes/${id}/picture`, JPEG);
    expect((await bo.state()).recipes).toMatchObject([{ id, mine: false, title: "Tomatsoppa" }]);
    expect((await bo.call("GET", `/recipes/${id}/picture`)).status).toBe(200);
    expect((await bo.call("PUT", `/recipes/${id}`, { title: "Tomatsoppa med grädde" })).status).toBe(200);
    expect((await anna.state()).recipes).toMatchObject([{ mine: true, title: "Tomatsoppa med grädde" }]);
    expect((await bo.call("DELETE", `/recipes/${id}`)).status).toBe(403);
    expect((await bo.call("POST", "/meals", { recipeId: id, date: "2026-12-26", servings: 4 })).status).toBe(200);
    expect(await anna.call("DELETE", `/recipes/${id}`)).toMatchObject({ status: 409, body: { error: "planned by another household" } });
    expect((await anna.state()).recipes).toHaveLength(1);
    await bo.call("DELETE", `/meals/${(await bo.state()).meals[0]!.id}`);
    await bo.call("POST", "/meals", { recipeId: id, date: "2026-12-25", servings: 4 });
    expect((await anna.call("DELETE", `/recipes/${id}`)).status).toBe(200);
  });
  it("can all be removed by an admin, also when planned", async () => {
    const id = await add(anna), root = await person("root", ["admin"]), other = await person("other", ["users"]);
    await bo.call("POST", "/meals", { recipeId: id, date: "2026-12-28", servings: 4 });
    expect([(await root.state()).rights, (await other.state()).rights]).toEqual([{ guest: false, admin: true }, { guest: false, admin: false }]);
    expect((await other.call("DELETE", `/recipes/${id}`)).status).toBe(403);
    expect((await root.call("DELETE", `/recipes/${id}`)).status).toBe(200);
    expect(await bo.state()).toMatchObject({ recipes: [], meals: [] });
  });
  it("leave weeks, remarks, what is left out, notes and settings within the household", async () => {
    const id = await add(anna);
    const { body } = await anna.call("POST", "/meals", { recipeId: id, date: "2026-12-28", servings: 4 });
    await anna.call("PUT", `/recipes/${id}/remark`, { comment: "Trist" });
    await anna.call("PUT", `/recipes/${id}/excluded`, { excluded: true });
    await anna.call("PUT", "/days/2026-12-30", { kind: "out" });
    await anna.call("PUT", "/prefs", { people: 7, lunches: false });
    const s = await bo.state();
    expect(s).toMatchObject({ recipes: [{ excluded: false, remarks: [] }], meals: [], notes: [], periods: [] });
    expect([s.prefs.people, s.members.map((m) => m.name)]).toEqual([2, ["bo"]]);
    expect((await bo.call("DELETE", `/meals/${String(body!.id)}`)).status).toBe(404);
    expect((await bo.call("POST", "/kvitt", { from: "2026-12-27", to: "2027-01-02", mealIds: [body!.id], skip: [], householdId: 7, title: "x" })).status).toBe(409);
    await bo.call("PUT", `/recipes/${id}/excluded`, { excluded: false });
    expect((await anna.state()).recipes[0]).toMatchObject({ excluded: true, remarks: [{ userId: anna.id, comment: "Trist" }] });
    expect((await anna.call("PUT", `/recipes/${id}/excluded`, { excluded: "ja" })).status).toBe(400);
    await anna.call("PUT", `/recipes/${id}/excluded`, { excluded: false });
    expect((await anna.state()).recipes[0]!.excluded).toBe(false);
  });
  it("have a heart from each household, which can't be together with a no", async () => {
    const id = await add(anna), heart = async (p: Person) => { const r = (await p.state()).recipes[0]!; return [r.favourite, r.excluded]; };
    const put = (what: string, on: unknown) => anna.call("PUT", `/recipes/${id}/${what}`, { [what]: on });
    await put("excluded", true); await put("favourite", true);
    expect([await heart(anna), await heart(bo)]).toEqual([[true, false], [false, false]]);
    await put("excluded", true);
    expect(await heart(anna)).toEqual([false, true]);
    await put("favourite", false);
    expect(await heart(anna)).toEqual([false, true]);
    expect((await put("favourite", 1)).status).toBe(400);
    expect((await anna.call("PUT", "/recipes/999/favourite", { favourite: true })).status).toBe(404);
  });
  it("have a picture, and only a picture", async () => {
    const id = await add(anna);
    expect((await anna.call("PUT", `/recipes/${id}/picture`, new TextEncoder().encode("<svg/>"))).status).toBe(400);
    await anna.call("PUT", `/recipes/${id}/picture`, JPEG);
    expect((await anna.state()).recipes[0]!.picture).toBeTypeOf("number");
    expect((await anna.call("GET", `/recipes/${id}/picture`)).headers.get("content-type")).toBe("image/jpeg");
  });
  it("come from a link, with the picture, and are not saved before that is asked for", async () => {
    const ld = { "@type": "Recipe", name: "Linsgryta", recipeIngredient: ["3 dl linser"], recipeInstructions: ["Koka."], image: "https://mat.example/b.jpg" };
    fetchPage.mockImplementation(async (url) => (url.endsWith(".jpg") ? { url, type: "", data: JPEG } : { url, type: "text/html", data: Buffer.from(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`) }));
    const draft = (await anna.call("POST", "/link", { url: "https://mat.example/linsgryta" })).body!;
    expect(draft).toMatchObject({ title: "Linsgryta", imageUrl: "https://mat.example/b.jpg" });
    expect((await anna.state()).recipes).toEqual([]);
    await add(anna, draft);
    expect((await anna.state()).recipes[0]!.picture).not.toBeNull();
    fetchPage.mockResolvedValue({ url: "https://mat.example/", type: "text/html", data: Buffer.from("<p>Hej") });
    expect(await anna.call("POST", "/link", { url: "https://mat.example/" })).toMatchObject({ status: 424, body: { error: "no recipe" } });
  });
});

describe("the export", () => {
  it("has every recipe, with only the household's own remarks, in a form a cookbook reads back", async () => {
    const id = await add(anna, { ...soup, title: "Soppa/../<b>", minutes: 75, sourceUrl: "https://mat.example/x" });
    await add(anna, { ...soup, title: "soppab" });
    await bo.call("PUT", `/recipes/${id}/remark`, { comment: "Hemlig" });
    await anna.call("PUT", `/recipes/${id}/picture`, JPEG);
    await anna.call("PUT", `/recipes/${id}/remark`, { comment: "Mer lime" });
    await anna.call("POST", "/meals", { recipeId: id, date: "2026-12-01", servings: 4 });
    const r = await app.request("/api/export", { headers: { cookie: anna.cookie } });
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="recept-2026-12-26.zip"');
    const text = Buffer.from(await r.arrayBuffer()).toString("utf8");
    expect([...new Set(text.match(/[\w ]+\/(?:recipe\.json|full\.jpg)/g))]).toEqual(["Soppab/recipe.json", "Soppab/full.jpg", "soppab 2/recipe.json"]);
    expect(text).not.toContain("Hemlig");
    const first = JSON.parse(text.slice(text.indexOf('{\n  "@context"'), text.indexOf("\n}") + 2)) as Record<string, unknown>;
    expect(first).toMatchObject({ "@type": "Recipe", totalTime: "PT1H15M", recipeYield: 4, recipeIngredient: ["2 dl grädde", "salt"], recipeInstructions: ["Hacka.", "Koka."], recept: { cookedOn: ["2026-12-01"], excluded: false, comments: [{ by: "anna", comment: "Mer lime" }] } });
    expect(recipeIn(`<script type="application/ld+json">${JSON.stringify(first)}</script>`, "https://a.example/")).toMatchObject({ minutes: 75, servings: 4, steps: ["Hacka.", "Koka."] });
    expect((await app.request("/api/export")).status).toBe(401);
  });
});

describe("a household", () => {
  const code = async (p: Person) => String((await p.call("GET", "/household")).body!.inviteUrl).split("/").at(-1)!;
  it("is joined with what one had, and each has their own remark", async () => {
    const id = await add(anna);
    await add(bo, { ...soup, title: "Tacos" });
    await bo.call("PUT", `/recipes/${id}/excluded`, { excluded: true });
    await anna.call("PUT", "/days/2026-12-30", { kind: "out" });
    for (const day of ["30", "31"]) await bo.call("PUT", `/days/2026-12-${day}`, { kind: "leftovers" });
    const invite = await code(anna);
    expect((await bo.call("GET", `/guest/${invite}`)).body).toEqual({ members: [{ id: anna.id, name: "anna", guest: false }], inside: false });
    await bo.call("POST", `/join/${invite}`);
    await bo.call("PUT", `/recipes/${id}/remark`, { comment: "Mer salt" });
    await anna.call("PUT", `/recipes/${id}/remark`, { comment: "Gott" });
    const s = await anna.state();
    expect(s.members.map((m) => m.name)).toEqual(["anna", "bo"]);
    expect(s.recipes.map((r) => r.title)).toEqual(["Tomatsoppa", "Tacos"]);
    expect(s.notes.map((n) => n.kind)).toEqual(["out", "leftovers"]);
    // What was left out by who comes along still is.
    expect(s.recipes.map((r) => r.excluded)).toEqual([true, false]);
    expect(s.recipes[0]!.remarks).toEqual([{ userId: anna.id, comment: "Gott" }, { userId: bo.id, comment: "Mer salt" }]);
    await anna.call("PUT", `/recipes/${id}/remark`, {});
    expect((await anna.state()).recipes[0]!.remarks).toHaveLength(1);
  });
  it("is joined with one's hearts, but has the word about its own", async () => {
    const [a, b, c] = [await add(anna), await add(anna), await add(anna)];
    for (const id of [a, b]) await bo.call("PUT", `/recipes/${id}/favourite`, { favourite: true });
    await bo.call("PUT", `/recipes/${c}/excluded`, { excluded: true });
    await anna.call("PUT", `/recipes/${b}/excluded`, { excluded: true });
    await anna.call("PUT", `/recipes/${c}/favourite`, { favourite: true });
    await bo.call("POST", `/join/${await code(anna)}`);
    expect((await anna.state()).recipes.map((r) => [r.favourite, r.excluded])).toEqual([[true, false], [false, true], [true, false]]);
  });
  it("is joined with one's own tags, but has the word itself", async () => {
    const [a, b, c] = [await add(anna), await add(bo), await add(bo)];
    await bo.call("PUT", `/recipes/${a}`, { tags: ["soppa", "helg"] });
    await anna.call("PUT", `/recipes/${b}`, { tags: ["soppa", "storkok"] });
    const eva = await person("eva"), third = await add(eva);
    await bo.call("PUT", `/recipes/${third}`, { tags: ["soppa", "vardag"] });
    await bo.call("POST", `/join/${await code(anna)}`);
    const tags = async (p: Person) => Object.fromEntries((await p.state()).recipes.map((r) => [r.id, r.tags]));
    expect(await tags(anna)).toEqual({ [a]: ["soppa"], [b]: ["soppa", "storkok"], [c]: ["soppa"], [third]: ["soppa", "vardag"] });
    expect((await bo.state()).recipes.map((r) => r.mine)).toEqual([true, true, true, false]);
    await anna.call("PUT", `/recipes/${b}`, { tags: ["soppa"] });
    expect((await tags(bo))[b]).toEqual(["soppa"]);
  });
  it("keeps what it added when someone leaves", async () => {
    const id = await add(anna);
    const invite = await code(anna);
    await bo.call("POST", `/join/${invite}`);
    await bo.call("PUT", `/recipes/${id}/remark`, { comment: "Mer salt" });
    await bo.call("PUT", `/recipes/${id}/excluded`, { excluded: true });
    await bo.call("DELETE", `/household/members/${bo.id}`);
    // What one wrote comes along; what is left out is the household's.
    expect((await bo.state()).recipes).toMatchObject([{ mine: false, excluded: false, remarks: [{ comment: "Mer salt" }] }]);
    expect((await anna.state()).recipes).toMatchObject([{ mine: true, excluded: true, remarks: [] }]);
    expect((await anna.call("DELETE", `/household/members/${anna.id}`)).status).toBe(409);
    expect((await anna.call("DELETE", `/household/members/${bo.id}`)).status).toBe(404);
  });
});

describe("a guest", () => {
  /** A phone without an account, keeping its cookies. */
  function phone() {
    let cookie = "";
    const call = async (method: string, path: string, body?: unknown) => {
      const r = await app.request(`/api${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0]!;
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };
    return { call, cookie: () => cookie, state: async () => (await call("GET", "/state")).body as unknown as State };
  }
  const link = async (p: Person) => String((await p.call("GET", "/household")).body!.inviteUrl).split("/").at(-1)!;

  it("gets in by the link and shares recipes and week, with remarks of their own", async () => {
    const id = await add(anna);
    const eva = phone();
    expect((await eva.call("GET", "/state")).status).toBe(401);
    expect((await eva.call("POST", "/guest/fel", { name: "Eva" })).status).toBe(404);
    expect((await eva.call("POST", `/guest/${await link(anna)}`, { name: " Eva " })).status).toBe(200);
    expect((await eva.call("GET", "/me")).body).toMatchObject({ user: { name: "Eva", guest: true } });
    await eva.call("PUT", `/recipes/${id}/remark`, { comment: "Gott" });
    expect((await eva.call("POST", "/meals", { recipeId: id, date: "2026-12-28", servings: 4 })).status).toBe(200);
    const s = await anna.state();
    expect(s.members.map((m) => [m.name, m.guest])).toEqual([["anna", false], ["Eva", true]]);
    expect(s.recipes[0]!.remarks).toEqual([{ userId: s.members[1]!.id, comment: "Gott" }]);
    expect(s.meals).toHaveLength(1);
  });
  it("changes only what the household has added", async () => {
    const own = await add(anna), other = await add(bo), eva = phone();
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "Eva" });
    expect(await eva.state()).toMatchObject({ rights: { guest: true, admin: false }, recipes: [{ mine: true }, { mine: false }] });
    for (const [m, path, body] of [["PUT", `/recipes/${other}`, soup], ["DELETE", `/recipes/${other}`], ["DELETE", `/recipes/${other}/picture`], ["POST", "/tags", { from: "soppa", to: null }]] as const) expect((await eva.call(m, path, body)).status, `${m} ${path}`).toBe(403);
    for (const [m, path, body] of [["PUT", `/recipes/${other}/remark`, { comment: "ok" }], ["PUT", `/recipes/${other}/excluded`, { excluded: true }], ["POST", "/meals", { recipeId: other, date: "2026-12-28", servings: 2 }], ["PUT", `/recipes/${own}`, soup], ["DELETE", `/recipes/${own}`]] as const) expect((await eva.call(m, path, body)).status, `${m} ${path}`).toBe(200);
  });
  it("is out when the link is changed, and the same person again by the new one", async () => {
    const eva = phone();
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "Eva" });
    const me = (await eva.state()).me;
    await anna.call("POST", "/household/invite");
    expect((await eva.call("GET", "/state")).status).toBe(401);
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "eva" });
    expect((await eva.state()).me).toBe(me);
    expect((await anna.state()).members).toHaveLength(2);
  });
  it("can't touch the household, Kvitt or Claude, and shows Kvitt as off", async () => {
    const eva = phone();
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "Eva" });
    expect(await eva.state()).toMatchObject({ kvitt: false, ica: "off" });
    for (const [m, path] of [["GET", "/kvitt"], ["POST", "/kvitt"], ["POST", "/ica/account"], ["POST", "/ica/list"], ["POST", "/household/invite"], ["DELETE", `/household/members/${anna.id}`], ["POST", `/join/${await link(bo)}`], ["GET", "/mcp/connections"]] as const) expect((await eva.call(m, path, m === "GET" ? undefined : {})).status, path).toBe(403);
    app = createApp(db, { ...config, mcpEnabled: true }, { now, kvitt });
    const uri = "https://claude.example/cb";
    const { client_id } = (await (await app.request("/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [uri] }) })).json()) as { client_id: string };
    const asked = await app.request(`/oauth/authorize?${new URLSearchParams({ client_id, redirect_uri: uri, response_type: "code", code_challenge: "x", code_challenge_method: "S256" })}`, { headers: { cookie: eva.cookie() } });
    expect(asked.headers.get("location")).toMatch(/^\/api\/auth\/login/);
  });
  it("can't be made up, nor point at someone with an account", async () => {
    const code = await link(anna);
    expect((await app.request("/api/state", { headers: { cookie: `gast=${anna.id}.${code}` } })).status).toBe(401);
    const signed = (await serializeSigned("gast", `${anna.id}.${code}`, SECRET)).split(";")[0]!;
    expect((await app.request("/api/state", { headers: { cookie: signed } })).status).toBe(401);
  });
  it("is gone when taken out, and does not keep an account from moving", async () => {
    const eva = phone();
    await add(anna);
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "Eva" });
    await anna.call("DELETE", `/household/members/${(await eva.state()).me}`);
    expect((await eva.call("GET", "/state")).status).toBe(401);
    await eva.call("POST", `/guest/${await link(anna)}`, { name: "Eva" });
    expect((await anna.call("DELETE", `/household/members/${anna.id}`)).status).toBe(409);
    await anna.call("POST", `/join/${await link(bo)}`);
    expect((await bo.state()).recipes).toHaveLength(1);
    expect((await eva.call("GET", "/state")).status).toBe(401);
  });
});

describe("the week", () => {
  const plan = async (date: string, over: object = {}) => (await anna.call("POST", "/meals", { recipeId: (await anna.state()).recipes[0]!.id, date, servings: 2, ...over })).body!.id as number;
  it("remembers what a dish is that day, and not when it is moved", async () => {
    const id = await plan("2026-12-28"), course = async () => (await anna.state()).meals[0]!.course;
    expect(await course()).toBeNull();
    expect((await anna.call("PATCH", `/meals/${id}`, { course: "brunch" })).status).toBe(400);
    await anna.call("PATCH", `/meals/${id}`, { course: "starter" });
    await anna.call("PATCH", `/meals/${id}`, { servings: 3 });
    expect(await course()).toBe("starter");
    await anna.call("PATCH", `/meals/${id}`, { date: "2026-12-29", course: "starter" });
    expect(await course()).toBe("starter");
    await anna.call("PATCH", `/meals/${id}`, { date: "2026-12-30" });
    expect(await course()).toBeNull();
  });
  it("puts a dish back as it was, with what was bought and thawed", async () => {
    await plan("2026-12-28", { was: { sent: true, freshSent: false, thawed: true } });
    expect((await anna.state()).meals).toMatchObject([{ sent: true, freshSent: false, thawed: true }]);
  });
  const shop = (mealIds: number[], skip: string[] = []) => anna.call("POST", "/kvitt", { from: "2026-12-26", to: "2027-01-01", mealIds, skip, householdId: 7, title: "Vecka 53" });
  beforeEach(async () => { await add(anna); });

  it("needs no shopping for what is cooked", async () => {
    await plan("2026-12-25"); await plan("2026-12-26", { cooked: true }); await plan("2026-12-26");
    expect((await anna.state()).meals.map((m) => m.sent)).toEqual([true, true, false]);
  });
  it("moves a dish, keeps that it was sent, and takes a dish over leftovers", async () => {
    const id = await plan("2026-12-28");
    await shop([id]);
    await anna.call("PUT", "/days/2026-12-30", { kind: "leftovers" });
    await anna.call("PUT", "/days/2026-12-31", { kind: "out" });
    expect((await anna.state()).notes).toEqual([{ date: "2026-12-30", kind: "leftovers" }, { date: "2026-12-31", kind: "out" }]);
    await anna.call("PATCH", `/meals/${id}`, { date: "2026-12-30" });
    await anna.call("PUT", "/days/2026-12-31", { kind: null });
    const s = await anna.state();
    expect([s.meals.map((m) => [m.date, m.sent]), s.notes]).toEqual([[["2026-12-30", true]], []]);
    expect((await bo.call("PATCH", `/meals/${id}`, { date: "2026-12-29" })).status).toBe(404);
    // Two dishes on each other's days, and never with a dish of another household.
    const other = Number((await anna.call("POST", "/meals", { recipeId: (await anna.state()).recipes[0]!.id, date: "2027-01-01", servings: 2 })).body!.id), mine = (await anna.state()).meals.find((m) => m.id === id)!;
    expect((await bo.call("POST", `/meals/${id}/trade`, { with: other })).status).toBe(404);
    expect((await anna.call("POST", `/meals/${id}/trade`, { with: 9999 })).status).toBe(404);
    expect((await anna.call("POST", `/meals/${id}/trade`, { with: other })).status).toBe(200);
    const after = (await anna.state()).meals;
    expect([after.find((m) => m.id === id)!.date, after.find((m) => m.id === other)!.date]).toEqual(["2027-01-01", mine.date]);
    await anna.call("DELETE", `/meals/${other}`);
    await anna.call("PATCH", `/meals/${id}`, { date: mine.date, servings: mine.servings });
    expect((await anna.call("PUT", "/days/2026-12-31", { kind: "fasta" })).status).toBe(400);
  });
  it("goes to Kvitt once, without what is at home", async () => {
    const id = await plan("2026-12-28");
    expect((await shop([id], ["salt|-"])).body).toEqual({ sent: 1 });
    expect(send.mock.calls).toEqual([["anna", 7, "Vecka 53", [{ text: "Grädde", quantity: "1 dl", note: "Tomatsoppa" }]]]);
    expect((await shop([id])).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("goes to ICA as text, and not to Kvitt as well", async () => {
    const id = await plan("2026-12-28"), week = { from: "2026-12-26", to: "2027-01-01", mealIds: [id], skip: ["salt|-"], title: "Vecka 53" };
    icaSend.mockRejectedValueOnce(new ApiError(424, "ica: add to the list (503)"));
    expect((await anna.call("POST", "/ica/list", week)).body).toEqual({ error: "ica: add to the list (503)" });
    expect((await anna.call("POST", "/ica/list", week)).body).toEqual({ sent: 1 });
    expect(icaSend.mock.lastCall).toEqual([anna.id, "Vecka 53", [{ text: "Grädde 1 dl" }]]);
    expect((await shop([id])).status).toBe(409);
  });
  it("lets nobody lock their ICA account by guessing", async () => {
    const tryPin = (number = "19121212-1212") => anna.call("POST", "/ica/account", { number, pin: "1" });
    expect((await tryPin("19121212-1213")).body).toEqual({ error: "ica number" });
    for (let i = 0; i < 3; i++) expect((await tryPin()).body).toEqual({ error: "ica refused" });
    expect((await tryPin()).body).toEqual({ error: "ica too many tries" });
    expect(connect).toHaveBeenCalledTimes(3);
    expect(connect.mock.lastCall).toEqual([anna.id, "191212121212", "1"]);
    expect((await bo.state()).ica).toBe("possible");
  });
  it("can be sent again when Kvitt was away", async () => {
    const id = await plan("2026-12-28");
    send.mockRejectedValueOnce(new ApiError(424, "kvitt can't be reached"));
    expect((await shop([id])).status).toBe(424);
    expect((await anna.state()).meals[0]!.sent).toBe(false);
    expect((await shop([id])).status).toBe(200);
  });
});

describe("what goes as well", () => {
  const or = { amount: 3, unit: "msk", name: "gelésocker", note: "koka 30 sekunder" };
  const pudding = { ...soup, title: "Pannacotta", ingredients: [{ amount: 4, unit: "", name: "gelatinblad", step: 0, or }, { amount: 2, unit: "dl", name: "grädde", step: 1 }] };
  const dish = async (over = {}) => { const id = await add(anna, pudding); return { id, meal: (await anna.call("POST", "/meals", { recipeId: id, date: "2026-12-28", servings: 4, ...over })).body!.id as number }; };
  const swap = (id: number, s: object, p = anna) => p.call("PATCH", `/meals/${id}`, { swap: s });
  const swapped = async (p = anna) => (await p.state()).meals.map((m) => m.swapped);

  it("is kept with the ingredient, also when only the steps are changed", async () => {
    const id = await add(anna, pudding);
    await anna.call("PUT", `/recipes/${id}`, { steps: ["Koka.", "Hacka."] });
    expect((await anna.state()).recipes[0]!.ingredients).toMatchObject([{ step: 1, or }, { name: "grädde" }]);
    expect((await anna.state()).recipes[0]!.ingredients[1]).not.toHaveProperty("or");
  });
  it.each([{ ...or, name: "" }, { ...or, name: "a: b" }, { ...or, amount: 0 }, { ...or, note: "x".repeat(501) }, "smör"])("is refused as %j", async (wrong) => {
    expect((await anna.call("POST", "/recipes", { ...soup, ingredients: [{ name: "gelatinblad", or: wrong }] })).status).toBe(400);
  });
  it("is folded to one line, since that is what it is in the editor", async () => {
    await add(anna, { ...soup, ingredients: [{ name: "gelatinblad", or: { ...or, unit: "matskedar", note: "koka\n\nlänge" } }] });
    expect((await anna.state()).recipes[0]!.ingredients[0]!.or).toEqual({ ...or, note: "koka länge" });
  });
  it("is chosen for one meal, seen by the household and gone the next time", async () => {
    const { id, meal } = await dish();
    expect((await swap(meal, { name: "gelatinblad", on: true })).status).toBe(200);
    await swap(meal, { name: "gelatinblad", on: true, home: true });
    await anna.call("PATCH", `/meals/${meal}`, { date: "2026-12-29", servings: 2 });
    await anna.call("POST", "/meals", { recipeId: id, date: "2026-12-31", servings: 4 });
    expect(await swapped()).toEqual([[{ name: "gelatinblad", home: true }], []]);
    await swap(meal, { name: "gelatinblad", on: false });
    expect(await swapped()).toEqual([[], []]);
  });
  it("has to be in the recipe, and the meal the household's own", async () => {
    const { meal } = await dish();
    expect([(await swap(meal, { name: "grädde", on: true })).status, (await swap(meal, { name: "gelatinblad" })).status, (await swap(meal, { name: "gelatinblad", on: true }, bo)).status]).toEqual([400, 400, 404]);
  });
  it("comes back with a dish that is put back", async () => {
    await dish({ swapped: [{ name: "gelatinblad", home: true }, { name: "borta", home: false }] });
    expect(await swapped()).toEqual([[{ name: "gelatinblad", home: true }]]);
  });
  it("is what is sent, or nothing of it when it is at home", async () => {
    const { meal } = await dish(), list = async () => { await anna.call("POST", "/shopping/again", { from: "2026-12-27", to: "2027-01-02" }); send.mockClear(); await anna.call("POST", "/kvitt", { from: "2026-12-27", to: "2027-01-02", mealIds: [meal], skip: [], householdId: 7, title: "Mat" }); return send.mock.calls[0]![3].map((x) => x.text); };
    expect(await list()).toEqual(["Gelatinblad", "Grädde"]);
    await swap(meal, { name: "gelatinblad", on: true });
    expect(await list()).toEqual(["Gelésocker", "Grädde"]);
    await swap(meal, { name: "gelatinblad", on: true, home: true });
    expect(await list()).toEqual(["Grädde"]);
  });
});

describe("mcp", () => {
  const rpc = async (method: string, params: unknown, token = "t") => {
    const r = await app.request("/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: r.status, result: ((await r.json()) as { result?: { isError?: boolean; content: { text: string }[]; tools: { name: string; annotations: { readOnlyHint: boolean } }[] } }).result };
  };
  const tool = async (name: string, args: unknown = {}) => { const { result } = await rpc("tools/call", { name, arguments: args }); return result!.isError ? result!.content[0]!.text : JSON.parse(result!.content[0]!.text); };
  const enabled = () => {
    app = createApp(db, { ...config, mcpEnabled: true }, { now, kvitt, fetchPage });
    db.insert(oauthClients).values({ id: "c", name: "Claude", redirectUris: "[]", createdAt: 1 }).run();
    db.insert(oauthTokens).values({ hash: crypto.createHash("sha256").update("t").digest("hex"), kind: "access", clientId: "c", userId: anna.id, expiresAt: Date.now() + 1e6 }).run();
  };
  const stew = { title: "Linsgryta", minutes: 35, tags: ["#Vego"], ingredients: [{ name: "röda linser", amount: 3, unit: "deciliter", step: 2 }, { name: "salt" }], steps: ["Hacka.", "Koka."] };
  beforeEach(enabled);

  it("needs a token, and says which tools write", async () => {
    expect((await rpc("tools/list", {}, "wrong")).status).toBe(401);
    expect((await rpc("tools/list", {})).result!.tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name)).toEqual(["add_recipes", "update_recipe", "review_recipe", "plan_meal", "move_meal", "mark_day", "unplan_meal"]);
  });
  it("lets the browser go back to the client after Allow", async () => {
    const uri = "https://claude.example/cb";
    const { client_id } = (await (await app.request("/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [uri] }) })).json()) as { client_id: string };
    const page = await app.request(`/oauth/authorize?${new URLSearchParams({ client_id, redirect_uri: uri, response_type: "code", code_challenge: "x", code_challenge_method: "S256" })}`, { headers: { cookie: anna.cookie } });
    expect(page.status).toBe(200);
    // Chrome checks the redirect after the form against this as well.
    expect(page.headers.get("content-security-policy")).toMatch(/form-action 'self' https:/);
  });
  it("saves many at once, steps counted from 1, and not the same twice", async () => {
    expect((await tool("add_recipes", { recipes: [stew, { ...stew, title: "Tacos" }] })).saved).toMatchObject([{ title: "Linsgryta", ingredients: ["3 dl röda linser", "salt"] }, { title: "Tacos" }]);
    const s = await anna.state();
    expect(s.recipes[0]).toMatchObject({ tags: ["vego"], servings: 4, ingredients: [{ amount: 3, unit: "dl", name: "röda linser", step: 1 }, { amount: null, step: null }] });
    expect(await tool("add_recipes", { recipes: [stew] })).toMatch(/^Nothing was saved\. Already there: Linsgryta \(id \d+\)$/);
    expect((await tool("get_recipe", { id: s.recipes[0]!.id })).ingredients[0].step).toBe(2);
    expect(await tool("get_kitchen")).toMatchObject({ recipes: 2, tags: [{ tag: "vego", count: 2 }], ingredients: { "röda linser": "dl" } });
  });
  it("sets a tag that stands in the title", async () => {
    await tool("add_recipes", { recipes: [{ ...stew, title: "Kycklingpasta", tags: ["helg"] }] });
    expect((await anna.state()).recipes[0]!.tags).toEqual(["helg", "pasta", "kyckling"]);
  });
  it("saves none when one is wrong, and says which", async () => {
    expect(await tool("add_recipes", { recipes: [stew, { ...stew, title: "Fel", ingredients: [{ name: "lök", step: 3 }] }] })).toBe("Nothing was saved. Recipe 2: lök points at a step that is not there");
    expect((await anna.state()).recipes).toEqual([]);
  });
  it("changes, reviews and plans", async () => {
    const id = await add(anna);
    expect(await tool("update_recipe", { id, tags: ["helg"], ingredients: [{ name: "grädde", amount: 2, unit: "dl", step: 1 }] })).toMatchObject({ title: "Tomatsoppa", tags: ["helg"], ingredients: [{ step: 1 }], steps: soup.steps });
    expect(await tool("review_recipe", { id, suggest: false })).toMatchObject({ excluded: true, comments: [] });
    expect([await tool("search_recipes"), await tool("search_recipes", { include_excluded: true })]).toMatchObject([{ found: 0 }, { found: 1 }]);
    expect(await tool("review_recipe", { id, suggest: true })).not.toHaveProperty("excluded");
    expect(await tool("review_recipe", { id, favourite: true })).toMatchObject({ favourite: true });
    expect(await tool("search_recipes", { favourites: true })).toMatchObject({ found: 1 });
    expect(await tool("review_recipe", { id, favourite: false })).not.toHaveProperty("favourite");
    expect(await tool("search_recipes", { favourites: true })).toMatchObject({ found: 0 });
    expect(await tool("review_recipe", { id, comment: "Mer lime" })).toMatchObject({ comments: [{ by: "anna", comment: "Mer lime" }] });
    await tool("plan_meal", { recipe_id: id, date: "2026-10-12" });
    const planned = await tool("plan_meal", { recipe_id: id, date: "2026-12-29", servings: 2 });
    expect(await tool("search_recipes", { tags: ["helg"] })).toMatchObject({ found: 1, recipes: [{ cooked: 1, last_cooked: "2026-10-12" }] });
    expect(await tool("get_meals")).toEqual({ today: "2026-12-26", meals: [{ id: planned.id, date: "2026-12-29", recipe_id: id, title: "Tomatsoppa", servings: 2, course: "main" }], no_dish_needed: [] });
    await tool("mark_day", { date: "2026-12-30", kind: "out" });
    await tool("move_meal", { id: planned.id, date: "2026-12-31" });
    expect(await tool("get_meals")).toMatchObject({ meals: [{ date: "2026-12-31" }], no_dish_needed: [{ date: "2026-12-30", kind: "out" }] });
    await tool("unplan_meal", { id: planned.id });
    expect((await tool("get_meals")).meals).toEqual([]);
  });
  it("reaches everyone's recipes, and only the user's own household otherwise", async () => {
    const id = await add(bo);
    await bo.call("PUT", `/recipes/${id}/remark`, { comment: "Hemlig" });
    await bo.call("POST", "/meals", { recipeId: id, date: "2026-12-20", servings: 2 });
    expect(await tool("search_recipes")).toMatchObject({ found: 1, recipes: [{ id, cooked: 0, comments: [] }] });
    expect(await tool("update_recipe", { id, title: "Vår" })).toMatchObject({ title: "Vår" });
    const or = { name: "havregrädde", amount: 2, unit: "dl", note: "" };
    expect(await tool("update_recipe", { id, ingredients: [{ name: "grädde", amount: 2, unit: "dl", step: 1, or }] })).toMatchObject({ ingredients: [{ name: "grädde", step: 1, or }] });
    expect(await tool("get_recipe", { id })).toMatchObject({ ingredients: [{ or }] });
    expect((await tool("get_meals", { from: "2026-12-01" })).meals).toEqual([]);
  });
  it("is gone when turned off", async () => {
    app = createApp(db, { ...config, mcpEnabled: false }, { now });
    expect((await app.request("/mcp", { method: "POST" })).status).toBe(404);
  });
});

describe("weeks and shopping", () => {
  const START = "2026-12-28", days = { from: START, to: "2027-01-10" }, shop = (p: Person, body: object) => p.call("POST", "/ica/list", { ...days, title: "Lista", skip: [], ...body });
  const stew = { ...soup, title: "Gryta", ingredients: [{ amount: 500, unit: "g", name: "nötfärs" }, { amount: 2, unit: "dl", name: "grädde" }], steps: [] };
  let early: number, late: number;
  beforeEach(async () => {
    const id = await add(anna, stew);
    expect((await anna.call("POST", "/periods", { start: START, meals: [{ recipeId: id, date: "2026-12-28", servings: 4 }, { recipeId: id, date: "2027-01-05", servings: 2 }] })).status).toBe(200);
    await anna.call("PUT", "/prefs", { people: 2, lunches: true, frozen: { mince: true } });
    [early, late] = (await anna.state()).meals.map((m) => m.id) as [number, number];
  });

  it("are saved as a whole or not at all, and leave a day that has a dish alone", async () => {
    const id = (await anna.state()).recipes[0]!.id;
    await anna.call("POST", "/periods", { start: START, meals: [{ recipeId: id, date: "2026-12-28", servings: 2 }] });
    expect((await anna.state()).meals).toHaveLength(2);
    for (const wrong of [{ start: "2026-12-27", meals: [] }, { start: START, meals: [{ recipeId: id, date: "2027-01-11", servings: 2 }] }]) expect((await anna.call("POST", "/periods", wrong)).status).toBe(400);
    expect((await anna.call("POST", "/periods", { start: "2027-01-11", meals: [{ recipeId: id, date: "2027-01-13", servings: 2 }, { recipeId: 999, date: "2027-01-12", servings: 2 }] })).status).toBe(404);
    expect(await anna.state()).toMatchObject({ periods: [START, "2027-01-04"], meals: [{ servings: 4 }, { servings: 2 }] });
  });
  it("are one to four at a time, as many as the last time", async () => {
    const id = (await anna.state()).recipes[0]!.id, start = "2027-01-25";
    for (const weeks of [0, 5, 1.5, "2"]) {
      // From one shop to the next, four weeks reach into a fifth.
      expect((await anna.call("POST", "/periods", { start, weeks: weeks === 5 ? 6 : weeks, meals: [] })).status).toBe(400);
      expect((await anna.call("PUT", "/prefs", { people: 2, lunches: true, weeks })).status).toBe(400);
    }
    expect((await anna.call("POST", "/periods", { start, weeks: 1, meals: [{ recipeId: id, date: "2027-02-01", servings: 2 }] })).status).toBe(400);
    await anna.call("POST", "/periods", { start, weeks: 3, meals: [{ recipeId: id, date: "2027-02-14", servings: 4 }] });
    expect((await anna.state()).periods).toEqual([START, "2027-01-04", "2027-01-25", "2027-02-01", "2027-02-08"]);
    await anna.call("PUT", "/prefs", { people: 2, lunches: true, weeks: 3 });
    await anna.call("PUT", "/prefs", { people: 2, lunches: true, lessWaste: false });
    await anna.call("PUT", "/prefs", { people: 3, lunches: true });
    expect([(await anna.state()).prefs, (await bo.state()).prefs]).toMatchObject([{ weeks: 3, people: 3, lessWaste: false }, { weeks: 2, lessWaste: true }]);
  });
  it("takes a week off to plan it anew, but not today's dish, another week or another household's", async () => {
    const id = await add(anna);
    for (const date of ["2026-12-22", "2026-12-26", "2026-12-27", "2027-01-03"]) await anna.call("POST", "/meals", { recipeId: id, date, servings: 2 });
    await bo.call("POST", "/meals", { recipeId: id, date: "2026-12-29", servings: 2 });
    const days = async (p: Person) => (await p.state()).meals.map((m) => m.date);
    expect((await anna.call("DELETE", "/periods/2026-12-29")).status).toBe(400);
    expect((await anna.call("DELETE", "/periods/2026-12-21")).status).toBe(200);
    expect(await days(anna)).toEqual(["2026-12-22", "2026-12-26", "2026-12-28", "2027-01-03", "2027-01-05"]);
    await anna.call("DELETE", "/periods/2026-12-28");
    expect([await days(anna), (await anna.state()).periods, await days(bo)]).toEqual([["2026-12-22", "2026-12-26", "2027-01-05"], ["2027-01-04"], ["2026-12-29"]]);
  });
  it("have a note on how they work, closed for the whole household", async () => {
    await anna.call("POST", "/intro");
    expect([(await anna.state()).prefs.introDone, (await bo.state()).prefs.introDone]).toEqual([true, undefined]);
  });
  it("are shopped for once, the fresh things when they are near, and again when a list was thrown away", async () => {
    expect((await shop(anna, { mealIds: [early] })).status).toBe(409);
    expect((await shop(anna, { mealIds: [early, late] })).body).toEqual({ sent: 2 });
    expect(icaSend.mock.lastCall![2].map((g) => g.text)).toEqual(["Nötfärs (fryst) 750 g", "Grädde 2 dl"]);
    expect((await anna.state()).meals.map((m) => [m.sent, m.freshSent])).toEqual([[true, true], [true, false]]);
    expect((await shop(anna, { mealIds: [early, late] })).status).toBe(409);
    expect((await shop(anna, { from: "2027-01-03", to: "2027-01-09", mealIds: [late] })).body).toEqual({ sent: 1 });
    await bo.call("POST", "/shopping/again", days);
    expect((await anna.state()).meals[0]!.sent).toBe(true);
    await anna.call("POST", "/shopping/again", { from: START, to: "2027-01-03" });
    expect((await anna.state()).meals.map((m) => [m.sent, m.freshSent])).toEqual([[false, false], [true, true]]);
    expect((await shop(anna, { from: "2027-01-03", to: "2027-01-02", mealIds: [] })).status).toBe(400);
  });
  it("can be shopped for with all the fresh things at once", async () => {
    expect((await shop(anna, { allFresh: true, mealIds: [early, late] })).body).toEqual({ sent: 2 });
    expect((await anna.state()).meals.every((m) => m.sent && m.freshSent)).toBe(true);
  });
  it("put a staple that is out on the list, until the list is sent", async () => {
    await anna.call("POST", "/staples", { name: "Smör", out: true });
    await anna.call("POST", "/staples", { name: "Miso", easy: false });
    await anna.call("POST", "/staples", { name: "ris", remove: true });
    const names = async (out: boolean) => (await anna.state()).prefs.staples.filter((s) => s.out === out).map((s) => s.name);
    expect([await names(true), (await names(false)).includes("miso"), (await names(false)).includes("ris")]).toEqual([["smör"], true, false]);
    icaSend.mockRejectedValueOnce(new ApiError(424, "ica: x"));
    await shop(anna, { mealIds: [early, late] });
    expect(await names(true)).toEqual(["smör"]);
    await shop(anna, { mealIds: [early, late] });
    expect(icaSend.mock.lastCall![2].map((g) => g.text)).toContain("Smör");
    expect(await names(true)).toEqual([]);
    expect((await bo.state()).prefs.staples.some((s) => s.name === "ris")).toBe(true);
  });
  it("change servings, and how many eat", async () => {
    await anna.call("PATCH", `/meals/${early}`, { servings: 6 });
    expect((await anna.state()).meals[0]).toMatchObject({ date: "2026-12-28", servings: 6 });
    expect([(await anna.call("PATCH", `/meals/${early}`, {})).status, (await anna.call("PATCH", `/meals/${early}`, { servings: 0 })).status]).toEqual([400, 400]);
    await anna.call("PUT", "/prefs", { people: 3, lunches: false });
    expect((await anna.state()).prefs).toMatchObject({ people: 3, lunches: false, frozen: { mince: true, chicken: true, meat: false } });
    expect((await anna.call("PUT", "/prefs", { people: 0 })).status).toBe(400);
  });

  describe("the evening before", () => {
    const sendTo = vi.fn<Push["sendTo"]>();
    let at = "2027-01-04T17:59:00Z";
    const evening = async (time: string) => { at = time; await app.tick(); return sendTo.mock.calls.map(([id, m]) => [id, typeof m === "function" ? m("sv").title : m.title]); };
    beforeEach(() => {
      sendTo.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
      const push = { ...createPush(db, config, { pushSubscriptions, pushKeys }), subscribedUsers: () => [anna.id, bo.id], sendTo };
      app = createApp(db, config, { now: () => new Date(at), kvitt, fetchPage, ica, push });
    });
    it("says once what to take out, at the time each wants, and only to that household", async () => {
      expect(await evening("2027-01-04T17:59:00Z")).toEqual([]);
      expect(await evening("2027-01-04T18:00:00Z")).toEqual([[anna.id, "Ta fram 250 g nötfärs"]]);
      expect(await evening("2027-01-04T18:01:00Z")).toHaveLength(1);
      await anna.call("PUT", "/reminder", { time: "20:30" });
      expect((await anna.call("GET", "/reminder")).body).toEqual({ time: "20:30" });
      expect((await anna.call("PUT", "/reminder", { time: "25:00" })).status).toBe(400);
    });
    it("says it for the first week too, and not when it is done", async () => {
      expect(await evening("2026-12-27T18:00:00Z")).toEqual([[anna.id, "Ta fram 500 g nötfärs"]]);
      sendTo.mockClear();
      await anna.call("PUT", `/meals/${late}/thawed`, { done: true });
      expect((await bo.call("PUT", `/meals/${late}/thawed`, { done: false })).status).toBe(404);
      expect(await evening("2027-01-04T18:00:00Z")).toEqual([]);
    });
    it("says when it is time to plan, two days before they shop, unless something is planned", async () => {
      expect((await anna.call("PUT", "/habits", { shopping: { from: "2027-02-06", every: 2 } })).status).toBe(200);
      expect((await anna.state()).prefs).toMatchObject({ shopping: { from: "2027-02-06", every: 2 }, weeks: 2 });
      expect(await evening("2027-02-03T18:00:00Z")).toEqual([]);
      expect(await evening("2027-02-04T18:00:00Z")).toEqual([[anna.id, "Dags att planera nästa matsedel"]]);
      expect(await evening("2027-02-04T18:01:00Z")).toHaveLength(1);
      for (const wrong of [{ from: "2027-02-06", every: 5 }, { from: "lördag", every: 1 }]) expect((await anna.call("PUT", "/habits", { shopping: wrong })).status).toBe(400);
    });
    it("keeps what a household doesn't eat to itself", async () => {
      const id = await add(anna, { title: "Laxpasta" }), unfit = async (p: Person) => (await p.state()).recipes.find((r) => r.id === id)!.unfit;
      await anna.call("PUT", "/habits", { avoid: ["fish", "Svamp", "svamp"], lactoseFree: true });
      expect((await anna.state()).prefs).toMatchObject({ avoid: ["fish", "svamp"], lactoseFree: true });
      expect([await unfit(anna), await unfit(bo)]).toEqual(["fish", null]);
      await anna.call("PUT", "/habits", { lactoseFree: false });
      expect((await anna.state()).prefs).toMatchObject({ avoid: ["fish", "svamp"], lactoseFree: false });
      expect((await anna.call("PUT", "/habits", { avoid: ["a"] })).status).toBe(400);
    });
    it("says nothing about what is bought fresh", async () => {
      await anna.call("PUT", "/prefs", { people: 2, lunches: true, frozen: { mince: false } });
      expect(await evening("2027-01-04T18:00:00Z")).toEqual([]);
    });
  });
});

describe("a timer", () => {
  const sendTo = vi.fn<Push["sendTo"]>(), said = () => sendTo.mock.calls.map(([id, m]) => { const x = typeof m === "function" ? m("sv") : m; return [id, x.title, x.body, x.url]; });
  const start = () => { app = createApp(db, config, { now, kvitt, fetchPage, ica, push: { ...createPush(db, config, { pushSubscriptions, pushKeys }), sendTo } }); };
  let id: number;
  const put = (key: string, left: unknown, p = anna) => p.call("PUT", `/timers/${key}`, { recipe: id, step: 1, left });
  beforeEach(async () => {
    sendTo.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    id = await add(anna);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    start();
  });
  afterEach(() => { vi.useRealTimers(); });
  it("is told of once when it runs out, to the one who set it", async () => {
    await put("1:1:0", 60_000); await put("1:2:0", 120_000, bo);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(said()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(said()).toEqual([[anna.id, "Steg 2: tiden är ute", "Tomatsoppa", `/recept/${id}?laga=1`]]);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(said().map(([who]) => who)).toEqual([anna.id, bo.id]);
  });
  it("can get another minute, and be stopped, only by oneself", async () => {
    await put("1:1:0", 60_000); await put("1:1:0", 120_000);
    await bo.call("DELETE", "/timers/1:1:0");
    await vi.advanceTimersByTimeAsync(119_000);
    expect(said()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(said()).toHaveLength(1);
    await put("1:1:0", 60_000); await anna.call("DELETE", "/timers/1:1:0");
    await vi.advanceTimersByTimeAsync(100_000);
    expect(said()).toHaveLength(1);
  });
  it("lives through a restart, and is not told of long after", async () => {
    await put("1:1:0", 60_000);
    vi.clearAllTimers();
    vi.setSystemTime(Date.now() + 90_000);
    start(); await vi.advanceTimersByTimeAsync(1);
    expect(said()).toHaveLength(1);
    await put("1:1:0", 60_000);
    vi.clearAllTimers();
    vi.setSystemTime(Date.now() + 3600_000);
    start(); await vi.advanceTimersByTimeAsync(1);
    expect(said()).toHaveLength(1);
  });
  it("has to make sense", async () => {
    const wrong = [await put("a", 1000), await put("1", 0), await put("1", 25 * 3600_000), await put("1", "x"), await anna.call("PUT", "/timers/1", { recipe: id, step: -1, left: 1000 })];
    expect(wrong.map((r) => r.status)).toEqual([400, 400, 400, 400, 400]);
    expect((await anna.call("PUT", "/timers/1", { recipe: 999, step: 0, left: 1000 })).status).toBe(404);
    for (let i = 0; i < 20; i++) expect((await put(String(i), 60_000)).status).toBe(200);
    expect([(await put("20", 60_000)).status, (await put("3", 60_000)).status]).toEqual([409, 200]);
  });
});

it("gives a tag another name in every recipe, joins two, and takes one away", async () => {
  const tags = async (p: Person) => (await p.state()).recipes.map((r) => r.tags);
  await add(anna, { ...soup, tags: ["soppa", "mustig"] }); await add(anna, { ...soup, tags: ["mustig"] }); await add(bo, { ...soup, tags: ["mustig"] });
  expect((await anna.call("POST", "/tags", { from: "mustig", to: "#Gryta" })).body).toEqual({ changed: 3 });
  expect(await tags(bo)).toEqual([["soppa", "gryta"], ["gryta"], ["gryta"]]);
  await anna.call("POST", "/tags", { from: "gryta", to: "soppa" });
  expect(await tags(anna)).toEqual([["soppa"], ["soppa"], ["soppa"]]);
  await anna.call("POST", "/tags", { from: "soppa", to: null });
  expect(await tags(anna)).toEqual([[], [], []]);
  for (const wrong of [{ from: "soppa", to: "a,b" }, { from: "snabb", to: "x" }, { from: "soppa", to: "snabb" }, { from: "soppa" }]) expect((await anna.call("POST", "/tags", wrong)).status).toBe(400);
});

describe("the tags the plan goes by", () => {
  const tags = async (p: Person) => (await p.state()).recipes.map((r) => r.tags);
  it("are each household's own, from those of the one that added the recipe", async () => {
    const id = await add(anna, { ...soup, tags: ["soppa", "nödrätt"] });
    expect(await tags(bo)).toEqual([["soppa", "nödrätt"]]);
    // A change to something else is no word about the tags.
    await bo.call("PUT", `/recipes/${id}`, { ...soup, title: "Soppa", tags: ["soppa", "nödrätt"] });
    await anna.call("PUT", `/recipes/${id}`, { tags: ["soppa", "nödrätt", "vardag"] });
    expect(await tags(bo)).toEqual([["soppa", "nödrätt", "vardag"]]);
    await bo.call("PUT", `/recipes/${id}`, { tags: ["soppa", "grekisk", "storkok"] });
    expect([await tags(anna), await tags(bo)]).toEqual([[["soppa", "grekisk", "nödrätt", "vardag"]], [["soppa", "grekisk", "storkok"]]]);
    await anna.call("PUT", `/recipes/${id}`, { tags: ["grekisk", "färskt"] });
    expect(await tags(bo)).toEqual([["grekisk", "storkok"]]);
    await bo.call("PUT", `/recipes/${id}`, { tags: ["grekisk"] });
    expect([await tags(anna), await tags(bo)]).toEqual([[["grekisk", "färskt"]], [["grekisk"]]]);
  });
  it("are renamed and removed for the household alone", async () => {
    await add(anna, { ...soup, tags: ["helg"] });
    expect((await bo.call("POST", "/tags", { from: "helg", to: "vardag" })).body).toEqual({ changed: 1 });
    expect([await tags(anna), await tags(bo)]).toEqual([[["helg"]], [["vardag"]]]);
    await bo.call("POST", "/tags", { from: "vardag", to: null });
    expect([await tags(anna), await tags(bo)]).toEqual([[["helg"]], [[]]]);
  });
  it("are never in the way of a full set of the others", async () => {
    const many = Array.from({ length: 12 }, (_, i) => `tagg${i}`), id = await add(anna, { ...soup, tags: many });
    expect((await bo.call("PUT", `/recipes/${id}`, { tags: [...many, "helg"] })).status).toBe(200);
    expect((await bo.call("PUT", `/recipes/${id}`, { tags: [...many, "en-till"] })).status).toBe(400);
  });
});
