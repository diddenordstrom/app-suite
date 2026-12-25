import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { PushMessage } from "@homelab/server-kit";
import type { NotesResponse, Prefs } from "../shared/api";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { oauthClients, oauthTokens, users } from "./db/schema";
import { createNotes, type Notes } from "./notes";
import { createNudge } from "./nudge";
import { createPeople, type People } from "./people";

let db: Db, notes: Notes, people: People, app: ReturnType<typeof createApp>, clock: number;
const now = () => clock;
const call = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const all = async () => (await (await call("GET", "/notes")).json()) as NotesResponse;
const write = async (text: string, tags: string[] = [], createdAt = clock) => { const id = crypto.randomUUID(); await call("PUT", `/notes/${id}`, { text, tags, createdAt }); return id; };

beforeEach(async () => {
  // A Sunday, 18:00 in Stockholm.
  clock = Date.UTC(2027, 2, 7, 17);
  db = createDb(":memory:");
  notes = createNotes(db);
  people = createPeople(db);
  app = createApp(db, notes, loadConfig({}), { now });
  await call("GET", "/notes");
});

describe("people", () => {
  it("change only what is sent, and are found by their other names", async () => {
    expect((await call("PUT", "/people/@Karl", { town: "Umeå", also: ["Kalle"] })).status).toBe(200);
    await call("PUT", "/people/@karl", { birthday: "1980-05-14" });
    await write("Kalle ringde");
    const { people: list, notes: [n] } = await all();
    expect(list).toMatchObject([{ tag: "@Karl", town: "Umeå", also: ["Kalle"], birthday: "1980-05-14", every: null }]);
    expect(n.tags).toEqual(["@Karl"]);
  });
  it("refuse nonsense", async () => {
    for (const [tag, body] of [["%23x", {}], ["@K", { every: -1 }], ["@K", { birthday: "2020-13-45" }], ["@K", { phone: "ring mig" }], ["@K", { also: "x" }], ["@K", { days: [{ id: "x", label: "a", date: "2020-01-01", yearly: true }] }], ["@K", { days: [{ id: crypto.randomUUID(), label: " ", date: "2020-01-01", yearly: true }] }], ["@K", { outside: "ja" }], ["@K", { contactAt: "nu" }]] as const)
      expect((await call("PUT", `/people/${tag}`, body)).status, JSON.stringify(body)).toBe(400);
    expect((await all()).people).toEqual([]);
  });
  it("need a signed-in user", async () => {
    for (const path of ["/people/@K", "/prefs", "/mcp/connections"]) expect((await app.request(`/api${path}`, { method: "GET", headers: { cookie: "dev_anon=1" } })).status, path).toBe(401);
  });
});

it("a family is found by its last name, without those outside it", async () => {
  await call("PUT", "/people/@Eva%20Andersson", {});
  await call("PUT", "/people/@Nils%20Andersson", { outside: true });
  await write("Middag hos Anderssons med Nils");
  expect((await all()).notes[0].tags).toEqual(["@Nils Andersson", "@Andersson"]);
  await call("PUT", "/people/@Eva%20Andersson", { outside: true });
  await write("Middag hos Anderssons med Eva");
  expect((await all()).people.map((p) => p.outside)).toEqual([true, true]);
});

describe("the weekly nudge", () => {
  beforeEach(async () => { await call("PUT", "/people/@Karin", { every: 90 }); });
  function nudge() {
    const sent: PushMessage[] = [];
    const push = { subscribedUsers: () => [1], sendTo: async (_: number, m: PushMessage | ((l: "sv" | "en") => PushMessage)) => { sent.push(typeof m === "function" ? m("sv") : m); return { sent: 1, removed: 0, failed: 0 }; } };
    return { sent, tick: createNudge(notes, people, push, now).tick };
  }
  const HOUR = 3_600_000;

  it("says who and what about, once", async () => {
    await write("Karin har börjat spela padel med grannen", ["@Karin"], clock - 100 * 24 * HOUR);
    const { sent, tick } = nudge();
    await tick();
    clock += HOUR;
    await tick();
    expect(sent).toEqual([{ title: "Hör av dig till Karin", body: "Sist pratade ni om: “Karin har börjat spela padel med grannen”", url: "/folk/Karin", tag: "notis-nudge" }]);
  });
  it("keeps to its day and time, except on a birthday", async () => {
    await write("Karin har börjat spela padel med grannen", ["@Karin"], clock - 100 * 24 * HOUR);
    clock += 24 * HOUR;
    const { sent, tick } = nudge();
    await tick();
    expect(sent).toEqual([]);
    clock += 24 * HOUR;
    await call("PUT", "/people/@Bo", { birthday: "1970-03-09" });
    await tick();
    expect(sent.map((m) => m.title)).toEqual(["Bo fyller år i dag"]);
  });
  it("tells of a day a week ahead and when it comes", async () => {
    await call("PUT", "/people/@Bo", { every: 0, days: [{ id: crypto.randomUUID(), label: "Bröllopsdag", date: "2017-03-14", yearly: true }] });
    const { sent, tick } = nudge();
    for (let i = 0; i < 8; i++) { await tick(); clock += 24 * HOUR; }
    expect(sent.map((m) => m.title)).toEqual(["Bo: Bröllopsdag, 10 år, om en vecka", "Bo: Bröllopsdag, 10 år, i dag"]);
  });
  it("is silent when turned off or when nobody is due", async () => {
    const { sent, tick } = nudge();
    await tick();
    expect(((await (await call("PATCH", "/prefs", { nudgeDay: null })).json()) as Prefs).nudgeDay).toBeNull();
    await write("Något om någon för länge sen", ["@Karin"], clock - 300 * 24 * HOUR);
    clock += 7 * 24 * HOUR;
    await tick();
    expect(sent).toEqual([]);
  });
});

describe("mcp", () => {
  /** A connected client's token, as the OAuth server would have stored it. */
  function connect() {
    db.insert(oauthClients).values({ id: "c", name: "Claude", redirectUris: "[]", createdAt: 1 }).run();
    db.insert(oauthTokens).values({ hash: crypto.createHash("sha256").update("t").digest("hex"), kind: "access", clientId: "c", userId: 1, expiresAt: Date.now() + 1e6 }).run();
  }
  const rpc = async (method: string, params: unknown, token = "t") => {
    const r = await app.request("/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: r.status, body: (await r.json()) as { result?: { isError?: boolean; content: { text: string }[]; tools: { name: string; annotations: unknown }[] } } };
  };
  const tool = async (name: string, args: unknown = {}) => { const { result } = (await rpc("tools/call", { name, arguments: args })).body; return result!.isError ? result!.content[0].text : JSON.parse(result!.content[0].text); };

  it("needs a token, and says which tools write", async () => {
    expect((await rpc("tools/list", {}, "wrong")).status).toBe(401);
    connect();
    const { tools } = (await rpc("tools/list", {})).body.result!;
    expect(tools.filter((t) => (t.annotations as { readOnlyHint: boolean }).readOnlyHint).map((t) => t.name)).toEqual(["search_notes", "list_tags"]);
  });
  it("adds, finds and adds to notes", async () => {
    connect();
    const added = await tool("add_note", { text: "Visa skornas km på hemskärmen", tags: ["#fartlek", "Idé"] });
    expect(added.tags).toEqual(["#fartlek", "#idé"]);
    expect((await tool("add_tags", { id: added.id, tags: ["#skor", "#Fartlek"] })).tags).toEqual(["#fartlek", "#idé", "#skor"]);
    await tool("append_to_note", { id: added.id, text: "Gärna med en varning vid 700" });
    expect(await tool("search_notes", { query: "skornas varning", tag: "#Fartlek" })).toMatchObject({ found: 1, notes: [{ text: "Visa skornas km på hemskärmen\nGärna med en varning vid 700" }] });
    expect(await tool("list_tags")).toEqual([{ tag: "#fartlek", notes: 1 }, { tag: "#idé", notes: 1 }, { tag: "#skor", notes: 1 }]);
    expect(await tool("add_note", { text: " " })).toBe("text is required");
  });
  it("keeps notes about people to itself until told otherwise", async () => {
    connect();
    const id = await write("Karin byter jobb", ["@Karin"]);
    expect(await tool("search_notes")).toEqual({ found: 0, notes: [] });
    expect(await tool("list_tags")).toEqual([]);
    expect(await tool("append_to_note", { id, text: "x" })).toBe("There is no such note");
    await call("PATCH", "/prefs", { sharePeople: true });
    expect(await tool("search_notes")).toMatchObject({ found: 1 });
  });
  it("reaches only the user's own notes", async () => {
    connect();
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    const id = crypto.randomUUID();
    notes.createText(other.id, id, { text: "hemligt", tags: [], createdAt: 1 }, 1);
    expect(await tool("search_notes")).toEqual({ found: 0, notes: [] });
    expect(await tool("append_to_note", { id, text: "x" })).toBe("There is no such note");
  });
  it("is gone when turned off", async () => {
    const off = createApp(db, notes, loadConfig({ MCP_ENABLED: "false" }), { now });
    expect((await off.request("/mcp", { method: "POST" })).status).toBe(404);
  });
});
