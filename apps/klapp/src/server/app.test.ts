import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Slip, TomteView } from "../shared/api";
import { createApp, CREATE_LIMIT, KEEP_AFTER_DATE, KEEP_WITHOUT_DATE, sweep } from "./app";
import { createDb } from "./db";
import { draws, people } from "./db/schema";

const NOW = Date.parse("2026-12-01T12:00:00Z");
type Open = Extract<Slip, { sealed: false }>;

function setup() {
  let clock = NOW;
  const db = createDb(":memory:"), app = createApp(db, () => clock);
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json" } });
    return { status: res.status, body: await res.json(), headers: res.headers };
  };
  const NAMES = ["Moa", "Anna", "Per", "Kalle", "Inga"];
  const create = async (over: object = {}) => (await call("POST", "/draws", { names: NAMES, tomte: 0, rules: [[1, 2]], date: "2026-12-24", price: "300 kr", ...over })).body.token as string;
  const list = async (t: string) => ((await call("GET", `/draws/${t}`)).body as TomteView).people;
  const open = async (t: string) => (await call("POST", `/slips/${t}/open`)).body as Open;
  const rows = () => db.select().from(people).all();
  return { db, app, call, create, list, open, rows, NAMES, at: (t: number) => { clock = t; } };
}

describe("a draw", () => {
  it("gives everyone a slip, and tells the tomte nothing of who has whom", async () => {
    const { call, create, open, rows, list } = setup();
    const t = await create();
    const res = await call("GET", `/draws/${t}`);
    expect(res.body.people.map((p: { name: string }) => p.name)).toEqual(["Moa", "Anna", "Per", "Kalle", "Inga"]);
    expect(res.body.people.map((p: { tomte: boolean }) => p.tomte)).toEqual([true, false, false, false, false]);
    expect(Object.keys(res.body.people[0]).sort()).toEqual(["id", "name", "opened", "token", "tomte"]);
    const to = await Promise.all((await list(t)).map(async (p) => (await open(p.token)).to.name));
    expect([...to].sort()).toEqual(["Anna", "Inga", "Kalle", "Moa", "Per"]);
    expect(to[1]).not.toBe("Per");
    expect(to[2]).not.toBe("Anna");
    expect(new Set(rows().map((p) => p.token)).size).toBe(5);
  });
  it("turns down what can't be drawn", async () => {
    const { call, rows } = setup();
    const post = async (over: object) => { const r = await call("POST", "/draws", { names: ["A", "B", "C", "D"], tomte: null, rules: [], date: null, price: null, ...over }); return [r.status, r.body.error]; };
    expect(await post({ names: ["A", "B"] })).toEqual([400, "few"]);
    expect(await post({ names: Array.from({ length: 41 }, (_, i) => `N${i}`) })).toEqual([400, "many"]);
    expect(await post({ names: ["Åsa", "B", " åsa "] })).toEqual([400, "duplicate"]);
    expect(await post({ rules: [[0, 1, 2, 3]] })).toEqual([409, "impossible"]);
    for (const over of [{ names: ["A", "B", ""] }, { names: ["A", "B", 3] }, { rules: [[0, 9]] }, { rules: [[1, 1]] }, { rules: [3] }, { tomte: 4 }, { date: "2026-02-31" }, { date: "2020-12-24" }, { date: "2030-12-24" }, { price: "x".repeat(31) }]) expect(await post(over)).toEqual([400, "invalid"]);
    expect(rows()).toHaveLength(0);
  });
  it("stops one who makes a lot of them", async () => {
    const { call, create } = setup();
    for (let i = 0; i < CREATE_LIMIT.max; i++) await create();
    expect((await call("POST", "/draws", { names: ["A", "B", "C"], rules: [] })).status).toBe(429);
  });
  it("is deleted with everything in it when its time is up", async () => {
    const { db, call, create, rows, at, list } = setup();
    const dated = await create(), undated = await create({ date: null });
    const slip = (await list(dated))[0].token;
    at(Date.parse("2026-12-24T00:00:00Z") + KEEP_AFTER_DATE);
    expect((await call("GET", `/draws/${dated}`)).status).toBe(404);
    expect((await call("GET", `/slips/${slip}`)).status).toBe(404);
    sweep(db, Date.parse("2026-12-24T00:00:00Z") + KEEP_AFTER_DATE);
    expect((await call("GET", `/draws/${undated}`)).status).toBe(200);
    expect(rows()).toHaveLength(5);
    sweep(db, NOW + KEEP_WITHOUT_DATE);
    expect(rows()).toHaveLength(0);
    expect(db.select().from(draws).all()).toHaveLength(0);
  });
});

describe("a slip", () => {
  it("is not opened by being read, and says nothing until it is opened", async () => {
    const { call, create, list, open } = setup();
    const t = await create(), kalle = (await list(t))[3];
    for (let i = 0; i < 2; i++) {
      const { body } = await call("GET", `/slips/${kalle.token}`);
      expect(body).toEqual({ name: "Kalle", wishes: [], date: "2026-12-24", price: "300 kr", sealed: true, again: false, gone: null });
    }
    expect((await list(t))[3].opened).toBe(false);
    expect((await open(kalle.token)).sealed).toBe(false);
    expect((await call("GET", `/slips/${kalle.token}`)).body.to.name).toBeTruthy();
    expect((await list(t))[3].opened).toBe(true);
  });
  it("shows the giver what the other one wishes for", async () => {
    const { call, create, list, open, rows } = setup();
    const t = await create(), all = await list(t);
    await call("PUT", `/slips/${all[3].token}/wishes`, { wishes: ["Tofflor", "  ", "En bok  om fåglar"] });
    const giver = rows().find((p) => p.recipientId === all[3].id)!;
    expect((await open(giver.token)).to).toEqual({ name: "Kalle", wishes: ["Tofflor", "En bok om fåglar"] });
    for (const wishes of ["x", [1], ["x".repeat(301)], Array(21).fill("x")]) expect((await call("PUT", `/slips/${all[3].token}/wishes`, { wishes })).status).toBe(400);
  });
  it("answers the same for a link that is wrong", async () => {
    const { call, create } = setup();
    const t = await create();
    for (const bad of ["x", "A".repeat(22), "%00", t]) expect((await call("GET", `/slips/${bad}`)).status).toBe(404);
  });
});

describe("someone leaves", () => {
  it("changes the slip of the one who had them, and nobody else's", async () => {
    const { call, create, list, open, rows } = setup();
    const t = await create({ rules: [] }), kalle = (await list(t))[3];
    for (const p of rows()) await open(p.token);
    const before = rows(), giver = before.find((p) => p.recipientId === kalle.id)!;
    expect((await call("POST", `/draws/${t}/people/${kalle.id}/leave`, { dry: true })).body).toEqual({ changes: 1 });
    expect(rows()).toEqual(before);
    expect((await call("POST", `/draws/${t}/people/${kalle.id}/leave`, {})).body).toEqual({ changes: 1 });
    const after = rows();
    expect(after).toHaveLength(4);
    for (const p of after) if (p.id !== giver.id) expect(p).toEqual(before.find((q) => q.id === p.id));
    expect((await call("GET", `/slips/${giver.token}`)).body).toMatchObject({ sealed: true, again: true, gone: "Kalle" });
    // The list must not tell whose slip it was.
    expect((await list(t)).every((p) => p.opened)).toBe(true);
    expect((await call("GET", `/slips/${kalle.token}`)).status).toBe(404);
    expect((await open(giver.token)).to.name).not.toBe("Kalle");
  });
  it("stops at three, and when the rules are in the way", async () => {
    const { call, create, list } = setup();
    const three = await create({ names: ["A", "B", "C"], rules: [] });
    expect((await call("POST", `/draws/${three}/people/${(await list(three))[0].id}/leave`, {})).body.error).toBe("few");
    const four = await create({ names: ["A", "B", "C", "D"], rules: [[0, 1]] });
    const r = await call("POST", `/draws/${four}/people/${(await list(four))[2].id}/leave`, {});
    expect([r.status, r.body.error]).toEqual([409, "impossible"]);
    expect(await list(four)).toHaveLength(4);
  });
});

describe("someone joins", () => {
  it("gives them a slip, changes one other, and keeps to their rules", async () => {
    const { call, create, list, open, rows } = setup();
    for (let i = 0; i < 15; i++) {
      const t = await create({ rules: [] }), all = await list(t), mine = () => rows().filter((p) => all.some((q) => q.id === p.id) || p.name === "Ester");
      const before = new Map(mine().map((p) => [p.id, p.recipientId]));
      const r = await call("POST", `/draws/${t}/people`, { name: "Ester", apart: [all[3].id] });
      expect(r.body.changes).toBe(1);
      const now = await list(t), ester = now.find((p) => p.id === r.body.id)!;
      expect(now).toHaveLength(6);
      expect((await open(ester.token)).to.name).not.toBe("Kalle");
      expect(rows().find((p) => p.id === all[3].id)!.recipientId).not.toBe(ester.id);
      expect(all.filter((p) => rows().find((q) => q.id === p.id)!.recipientId !== before.get(p.id))).toHaveLength(1);
    }
  });
  it("turns down a name that is there, and people of another draw", async () => {
    const { call, create, list } = setup();
    const t = await create(), other = await list(await create());
    expect((await call("POST", `/draws/${t}/people`, { name: "kalle", apart: [] })).body.error).toBe("duplicate");
    expect((await call("POST", `/draws/${t}/people`, { name: "Ester", apart: [other[0].id] })).status).toBe(400);
    expect((await call("POST", `/draws/${t}/people/${other[0].id}/leave`, {})).status).toBe(404);
    expect(await list(t)).toHaveLength(5);
  });
});

describe("bought", () => {
  it("keeps the slip when someone joins, and can be taken back", async () => {
    const { call, create, open, rows, list } = setup();
    const t = await create({ rules: [] });
    const [last, ...others] = rows();
    for (const p of others) { await open(p.token); await call("PUT", `/slips/${p.token}/bought`, { bought: true }); }
    await call("POST", `/draws/${t}/people`, { name: "Ester", apart: [] });
    for (const p of others) expect(rows().find((q) => q.id === p.id)!.recipientId).toBe(p.recipientId);
    expect(rows().find((q) => q.id === last.id)!.recipientId).not.toBe(last.recipientId);
    expect(JSON.stringify(await list(t))).not.toContain("bought");
    expect((await call("PUT", `/slips/${others[0].token}/bought`, { bought: false })).body.bought).toBe(false);
  });
  it("needs an open slip", async () => {
    const { call, create, list } = setup();
    const p = (await list(await create()))[0];
    for (const [m, path] of [["PUT", "bought"], ["PUT", "helper"], ["POST", "paid"]]) expect((await call(m, `/slips/${p.token}/${path}`, { bought: true, name: "X" })).body.error).toBe("changed");
  });
});

describe("someone bought for them", () => {
  it("says what is owed on both slips until it is paid", async () => {
    const { call, create, open, rows } = setup();
    await create({ rules: [] });
    const inga = rows()[4], slip = await open(inga.token), helper = rows().find((p) => p.id === slip.helpers[0].id)!;
    expect(slip.helpers.map((h) => h.name)).not.toContain(slip.to.name);
    expect(slip.helpers).toHaveLength(3);
    const res = await call("PUT", `/slips/${inga.token}/helper`, { id: helper.id, owes: 250 });
    expect(res.body).toMatchObject({ bought: true, helper: { name: helper.name, owes: 250, paid: false } });
    expect((await open(helper.token)).owed).toEqual([{ name: "Inga", owes: 250 }]);
    expect((await call("POST", `/slips/${inga.token}/paid`)).body.helper.paid).toBe(true);
    expect((await open(helper.token)).owed).toEqual([]);
  });
  it("takes any name, but never the one who gets the gift", async () => {
    const { call, create, open, rows } = setup();
    await create({ rules: [] });
    const inga = rows()[4];
    await open(inga.token);
    expect((await call("PUT", `/slips/${inga.token}/helper`, { name: "Grannen", owes: null })).body.helper).toEqual({ name: "Grannen", owes: null, paid: false });
    for (const b of [{ id: inga.recipientId }, { id: inga.id }, { id: "x" }, {}, { name: "A", owes: 0 }, { name: "A", owes: 1.5 }, { name: "A", owes: "9" }]) expect((await call("PUT", `/slips/${inga.token}/helper`, b)).status).toBe(400);
  });
  it("keeps the debt when the slip changes, and the name when the helper leaves", async () => {
    const { db, call, create, open, rows, list } = setup();
    const t = await create({ rules: [] });
    const inga = rows()[4], slip = await open(inga.token), helper = rows().find((p) => p.id === slip.helpers[0].id)!;
    await call("PUT", `/slips/${inga.token}/helper`, { id: helper.id, owes: 250 });
    await call("POST", `/draws/${t}/people/${inga.recipientId}/leave`, {});
    expect(await open(inga.token)).toMatchObject({ bought: false, helper: { name: helper.name, owes: 250, paid: false } });
    await call("POST", `/draws/${t}/people`, { name: "Ester", apart: [] });
    await call("POST", `/draws/${t}/people/${helper.id}/leave`, {});
    expect((await open(inga.token)).helper?.name).toBe(helper.name);
    expect(await list(t)).toHaveLength(4);
    expect(db.select().from(people).where(eq(people.id, helper.id)).all()).toHaveLength(0);
  });
});

it("has a shortcut for one page only, and keeps addresses to itself", async () => {
  const { call, app } = setup();
  const start = `/l/${"a".repeat(22)}`;
  expect((await call("GET", `/manifest?start=${start}`)).body.start_url).toBe(start);
  for (const bad of ["https://example.com", "//example.com", "/l/x", "/x"]) expect((await call("GET", `/manifest?start=${encodeURIComponent(bad)}`)).status).toBe(400);
  const { headers } = await app.request(start);
  expect(headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(headers.get("X-Robots-Tag")).toContain("noindex");
});
