import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Note } from "../shared/api";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { notes as notesTable, prefs, users } from "./db/schema";
import { createNotes, KEEP_AUDIO_MS, KEEP_DELETED_MS, MAX_ATTEMPTS, type Notes } from "./notes";
import { DEFAULT_PREFS } from "./people";
import { createReminders } from "./reminders";
import { createTranscriber } from "./transcriber";
import type { PushMessage } from "@homelab/server-kit";

let db: Db;
let notes: Notes;
let app: ReturnType<typeof createApp>;
let clock: number;
const now = () => clock;
const id = () => crypto.randomUUID();

beforeEach(() => {
  clock = Date.UTC(2027, 0, 10, 12);
  db = createDb(":memory:");
  notes = createNotes(db);
  app = createApp(db, notes, loadConfig({}), { now });
});

const call = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const list = async () => ((await (await call("GET", "/notes")).json()) as { notes: Note[] }).notes;
async function write(text: string, tags: string[] = []) {
  const noteId = id();
  expect((await call("PUT", `/notes/${noteId}`, { text, tags, createdAt: ++clock })).status).toBe(200);
  return noteId;
}
async function speak(tags: string[] = [], noteId = id()) {
  const rec = id();
  const query = new URLSearchParams([["createdAt", String(++clock)], ...tags.map((t) => ["tag", t])]);
  const r = await app.request(`/api/notes/${noteId}/audio/${rec}?${query}`, { method: "PUT", headers: { "content-type": "audio/mp4" }, body: "0123456789" });
  expect(r.status).toBe(200);
  return { noteId, rec };
}
/** A transcription service that answers with `reply`, and what it was sent. */
function service(reply: () => Response) {
  const sent: { audio: string; names: string[] }[] = [];
  const fetch = (async (_: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string)); return reply(); }) as unknown as typeof globalThis.fetch;
  return { sent, transcriber: createTranscriber(notes, "http://transcribe", { fetch, now }) };
}
const heard = (text: string) => () => Response.json({ text });

describe("text notes", () => {
  it("are tagged by what they say and by names used before", async () => {
    await write("Fikade med @Karin");
    await write("Karin vill låna borren #huset", ["Viktigt"]);
    const [second, first] = await list();
    expect(first.tags).toEqual(["@Karin"]);
    expect(second.tags).toEqual(["#viktigt", "#huset", "@Karin"]);
  });

  it("are linked to what is clearly the same thing", async () => {
    const boat = await write("Karin säljer båten till våren @Karin");
    await write("Karin har fått bud på båten, säljer snart");
    expect((await list())[0]).toMatchObject({ tags: ["@Karin"], links: [boat] });
  });

  it("are linked both ways, and a link can be taken off for good", async () => {
    const a = await write("Ett");
    const b = await write("Två");
    await call("PATCH", `/notes/${a}`, { links: [b, a, id()] });
    expect((await list()).map((n) => n.links)).toEqual([[a], [b]]);
    await call("DELETE", `/notes/${b}`);
    expect((await list()).map((n) => n.links)).toEqual([[]]);
    await call("POST", `/notes/${b}/restore`);
    expect((await list()).map((n) => n.links)).toEqual([[a], [b]]);
    await call("PATCH", `/notes/${b}`, { links: [] });
    expect((await list()).map((n) => n.links)).toEqual([[], []]);
  });

  it("follow the user's own rules", async () => {
    const hub = await write("Allt om bilen");
    const own = [{ id: id(), words: ["däck*"], tags: ["#bilen"], linkTo: hub }];
    expect((await call("PUT", "/rules", { ask: false, lists: true, names: "suggest", people: "auto", topics: "off", links: "off", own })).status).toBe(200);
    await write("Däcken är slitna");
    expect((await list())[0]).toMatchObject({ tags: ["#bilen"], links: [hub] });
    expect((await call("PUT", "/rules", { ask: true })).status).toBe(400);
  });

  it("keep what was added while they were edited", async () => {
    const noteId = await write("Ett");
    await call("PATCH", `/notes/${noteId}`, { text: "Ett\nfrån Claude", base: "Ett" });
    await call("PATCH", `/notes/${noteId}`, { text: "Ett!", base: "Ett" });
    expect((await list())[0].text).toBe("Ett!\nfrån Claude");
  });

  it("can be sent twice without becoming two", async () => {
    const noteId = await write("En gång");
    await call("PUT", `/notes/${noteId}`, { text: "En gång till" });
    expect((await list()).map((n) => n.text)).toEqual(["En gång"]);
  });

  it("keep hand-made tag changes when the text is edited", async () => {
    await write("Hej @Karin");
    const noteId = await write("Karin ringde");
    await call("PATCH", `/notes/${noteId}`, { tags: ["#samtal"] });
    await call("PATCH", `/notes/${noteId}`, { text: "Karin ringde i går" });
    expect((await list())[0]).toMatchObject({ text: "Karin ringde i går", tags: ["#samtal"] });
  });

  it("can be brought back after being deleted, for a while", async () => {
    const noteId = await write("Ångra mig");
    await call("DELETE", `/notes/${noteId}`);
    expect(await list()).toEqual([]);
    await call("POST", `/notes/${noteId}/restore`);
    expect(await list()).toHaveLength(1);
    await call("DELETE", `/notes/${noteId}`);
    notes.cleanup(clock + KEEP_DELETED_MS + 1);
    expect((await call("POST", `/notes/${noteId}/restore`)).status).toBe(404);
  });

  it("refuse nonsense", async () => {
    expect((await call("PUT", "/notes/abc", { text: "x" })).status).toBe(400);
    expect((await call("PUT", `/notes/${id()}`, { text: "  " })).status).toBe(400);
    expect((await call("PUT", `/notes/${id()}`, [])).status).toBe(400);
    expect((await call("PUT", `/notes/${id()}`, { text: "x", tags: ["!"] })).status).toBe(400);
    expect((await call("PUT", `/notes/${id()}`, { text: "x".repeat(100_001) })).status).toBe(413);
  });

  it("belong to one user", async () => {
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    const theirs = id();
    db.insert(notesTable).values({ id: theirs, userId: other.id, text: "hemligt", createdAt: 1, updatedAt: 1 }).run();
    expect(await list()).toEqual([]);
    for (const [method, path, body] of [["PATCH", "", { text: "x" }], ["DELETE", ""], ["POST", "/restore"], ["GET", `/audio/${id()}`], ["POST", `/audio/${id()}/retry`], ["PATCH", "", { links: [] }], ["POST", "/split", { pieces: [{ id: theirs, text: "a" }, { id: id(), text: "b" }] }]] as const)
      expect((await call(method, `/notes/${theirs}${path}`, body)).status, method + path).toBe(404);
    expect((await call("PUT", `/notes/${theirs}`, { text: "x" })).status).toBe(409);
  });

  it("need a signed-in user", async () => {
    for (const path of ["/notes", "/export", "/rules", `/notes/${id()}/audio/${id()}`]) expect((await app.request(`/api${path}`, { headers: { cookie: "dev_anon=1" } })).status).toBe(401);
  });
});

describe("the day it happened", () => {
  it("decides a note's place, is kept when it is split, and can be taken back", async () => {
    const first = await write("Först");
    const story = await write("Vi åt ute. Sen gick vi hem.");
    const day = (happenedOn: unknown) => call("PATCH", `/notes/${story}`, { happenedOn });
    expect((await day("2026-12-12")).status).toBe(200);
    expect((await list()).map((n) => [n.id, n.happenedOn])).toEqual([[first, null], [story, "2026-12-12"]]);
    const rest = id();
    await call("POST", `/notes/${story}/split`, { pieces: [{ id: story, text: "Vi åt ute." }, { id: rest, text: "Sen gick vi hem." }] });
    expect((await list()).map((n) => [n.id, n.happenedOn])).toEqual([[first, null], [story, "2026-12-12"], [rest, "2026-12-12"]]);
    await day(null);
    expect((await list()).map((n) => n.id)).toEqual([story, first, rest]);
    for (const wrong of ["2027-02-01", "12 december", 5]) expect((await day(wrong)).status).toBe(400);
  });
});

describe("splitting", () => {
  it("makes a note per piece, in order, and people follow along", async () => {
    const noteId = await write("Karin fick jobb. Hon vill ha en stekpanna.", ["@Karin", "#klappar"]);
    const pieces = [{ id: noteId, text: "Karin fick jobb." }, { id: id(), text: "Hon vill ha en stekpanna. #klappar" }];
    await call("POST", `/notes/${noteId}/split`, { pieces });
    const expected = [["Karin fick jobb.", ["@Karin"]], ["Hon vill ha en stekpanna. #klappar", ["@Karin", "#klappar"]]];
    expect((await list()).map((n) => [n.text, n.tags])).toEqual(expected);
    expect((await list())[1].links).toEqual([noteId]);
    await call("PATCH", `/notes/${noteId}`, { text: "Karin fick nytt jobb." });
    await call("POST", `/notes/${noteId}/split`, { pieces });
    expect((await list()).map((n) => n.text)).toEqual(["Karin fick nytt jobb.", expected[1][0]]);
  });
});

describe("speaking", () => {
  const waiting = { recordings: [{ status: "waiting" }] };
  it("keeps the sound until its text is written, tagged like any other note", async () => {
    await write("@Karin @Kristoffer #bilen");
    const { noteId } = await speak(["#idé"]);
    expect((await list())[0]).toMatchObject({ id: noteId, text: "", tags: ["#idé"], ...waiting });
    const { sent, transcriber } = service(heard(" Karin tvättade bilen. "));
    await transcriber.kick();
    expect(sent).toEqual([{ audio: Buffer.from("0123456789").toString("base64"), names: ["Karin", "Kristoffer"] }]);
    expect((await list())[0]).toMatchObject({ text: "Karin tvättade bilen.", tags: ["#idé", "@Karin"], recordings: [{ status: "ready" }] });
  });

  it("adds to a note that is there, and keeps what was typed in the meantime", async () => {
    const noteId = await write("Skrivet");
    await speak([], noteId);
    const { transcriber } = service(() => { notes.update(1, noteId, { text: "Skrivet, och mer", base: "Skrivet" }, clock); return Response.json({ text: "Sagt." }); });
    await transcriber.kick();
    expect(await list()).toMatchObject([{ text: "Skrivet, och mer\nSagt.", recordings: [{ status: "ready" }] }]);
    // An edit that was made on the phone before the text came, sent after it.
    await call("PATCH", `/notes/${noteId}`, { text: "Skrivet, och ännu mer", base: "Skrivet, och mer" });
    expect((await list())[0].text).toBe("Skrivet, och ännu mer\nSagt.");
  });

  it("makes a list of what says it is one, and adds rows to it", async () => {
    const { noteId } = await speak();
    await service(heard("Packlista, tält, kåsa och karta.")).transcriber.kick();
    await speak([], noteId);
    await service(heard("Regnjacka")).transcriber.kick();
    expect((await list())[0].text).toBe("Packlista\n- [ ] Tält\n- [ ] Kåsa\n- [ ] Karta\n- [ ] Regnjacka");
  });

  it("can be sent twice", async () => {
    const { noteId, rec } = await speak();
    for (const status of [200, 200]) expect((await app.request(`/api/notes/${noteId}/audio/${rec}`, { method: "PUT", headers: { "content-type": "audio/mp4" }, body: "x" })).status).toBe(status);
    expect((await list())[0].recordings).toHaveLength(1);
  });

  it("waits as long as it takes when the service is down", async () => {
    await speak();
    const { transcriber, sent } = service(() => { throw new Error("down"); });
    for (let i = 0; i < 10; i++) { await transcriber.kick(); clock += 60_000; }
    expect(sent).toHaveLength(10);
    expect((await list())[0]).toMatchObject(waiting);
    await service(heard("Hej")).transcriber.kick();
    expect((await list())[0].text).toBe("Hej");
  });

  it("gives up on a sound the service refuses, keeps it, and can try again", async () => {
    const { noteId, rec } = await speak();
    const { transcriber, sent } = service(() => new Response("no", { status: 422 }));
    for (let i = 0; i < 10; i++) { await transcriber.kick(); clock += 3600_000; }
    expect(sent).toHaveLength(MAX_ATTEMPTS);
    notes.cleanup(clock + 10 * KEEP_AUDIO_MS);
    expect((await list())[0]).toMatchObject({ recordings: [{ id: rec, status: "failed" }] });
    await call("POST", `/notes/${noteId}/audio/${rec}/retry`);
    await service(heard("Nu gick det")).transcriber.kick();
    expect((await list())[0].text).toBe("Nu gick det");
  });

  it("is marked failed when nothing was heard", async () => {
    await speak();
    await service(heard("")).transcriber.kick();
    expect((await list())[0]).toMatchObject({ text: "", recordings: [{ status: "failed" }] });
  });

  it("plays back, also in parts, and drops the sound a while after the text", async () => {
    const { noteId, rec } = await speak();
    const get = (range?: string) => app.request(`/api/notes/${noteId}/audio/${rec}`, { headers: range ? { range } : {} });
    const part = await get("bytes=2-4");
    expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 2-4/10", "234"]);
    expect((await get("bytes=50-")).status).toBe(416);
    await service(heard("Hej")).transcriber.kick();
    notes.cleanup(clock + KEEP_AUDIO_MS - 1);
    expect(await (await get()).text()).toBe("0123456789");
    notes.cleanup(clock + KEEP_AUDIO_MS + 1);
    expect((await get()).status).toBe(404);
    expect((await list())[0]).toMatchObject({ text: "Hej", recordings: [] });
  });

  it("must be sound", async () => {
    const r = await app.request(`/api/notes/${id()}/audio/${id()}`, { method: "PUT", headers: { "content-type": "text/html" }, body: "<b>" });
    expect(r.status).toBe(400);
  });
});

describe("pictures", () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  async function snap(noteId = id(), pic = id(), bytes: Buffer = JPEG) {
    const form = new FormData();
    form.set("data", new File([new Uint8Array(bytes)], "p.jpg"));
    form.set("small", new File([new Uint8Array(JPEG.subarray(0, 5))], "s.jpg"));
    const r = await app.request(`/api/notes/${noteId}/pictures/${pic}?width=1600&height=1200&tag=%23huset&createdAt=${++clock}`, { method: "PUT", body: form });
    return { status: r.status, noteId, pic, url: `/notes/${noteId}/pictures/${pic}` };
  }
  const get = (url: string) => app.request(`/api${url}`);

  it("make a note of their own or join one, once", async () => {
    const { noteId, pic, url } = await snap();
    expect((await snap(noteId, pic)).status).toBe(200);
    expect(await list()).toMatchObject([{ id: noteId, text: "", tags: ["#huset"], pictures: [{ id: pic, width: 1600, height: 1200 }] }]);
    const r = await get(url);
    expect([r.headers.get("content-type"), Buffer.from(await r.arrayBuffer())]).toEqual(["image/jpeg", JPEG]);
    expect((await (await get(`${url}?small=1`)).arrayBuffer()).byteLength).toBe(5);
    const text = await write("Med text");
    await snap(text);
    expect((await list()).find((n) => n.id === text)).toMatchObject({ text: "Med text", tags: [], pictures: [{}] });
  });
  it("can be taken away and brought back", async () => {
    const { url } = await snap();
    await call("DELETE", url);
    expect((await list())[0].pictures).toEqual([]);
    await call("POST", `${url}/restore`);
    expect((await list())[0].pictures).toHaveLength(1);
    await call("DELETE", url);
    notes.cleanup(clock + KEEP_DELETED_MS + 1);
    expect((await get(url)).status).toBe(404);
  });
  it("must be JPEGs, and are the user's own", async () => {
    expect((await snap(id(), id(), Buffer.from("<svg onload=alert(1)>"))).status).toBe(400);
    expect((await call("PUT", `/notes/${id()}/pictures/${id()}?width=1&height=1`, {})).status).toBe(400);
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    const theirs = id(), pic = id();
    notes.addPicture(other.id, theirs, { id: pic, width: 1, height: 1, data: JPEG, small: JPEG, tags: [], createdAt: 1 }, 1);
    expect((await get(`/notes/${theirs}/pictures/${pic}`)).status).toBe(404);
    expect((await call("DELETE", `/notes/${theirs}/pictures/${pic}`)).status).toBe(404);
    expect((await snap(theirs)).status).toBe(409);
  });
  it("come with the export", async () => {
    await snap();
    const zipped = Buffer.from(await (await get("/export")).arrayBuffer());
    expect(zipped.includes(JPEG) && zipped.includes("Bilder/")).toBe(true);
  });
});

describe("renaming a tag", () => {
  const rename = (from: string, to: string) => call("POST", "/tags/rename", { from, to });
  it("changes it on notes, in what is written and in the rules", async () => {
    await call("PUT", "/rules", { ask: true, lists: true, names: "suggest", people: "auto", topics: "suggest", links: "off", own: [{ id: id(), words: ["däck"], tags: ["#bil"], linkTo: null }] });
    await write("Tvätta #bil och #båt");
    await write("Olja", ["#Bil", "#bilen"]);
    expect((await rename("#bil", "#bilen")).status).toBe(200);
    expect((await list()).map((n) => [n.text, n.tags])).toEqual([["Olja", ["#bilen"]], ["Tvätta #bilen och #båt", ["#bilen", "#båt"]]]);
    await write("Nya däck");
    expect((await list())[0].tags).toEqual(["#bilen"]);
  });
  it("takes a person's details along, and still knows the old name", async () => {
    await write("Fikade med @Karin");
    await call("PUT", "/people/@Karin", { town: "Umeå" });
    await rename("@Karin", "@Karin Ek");
    await write("Karin ringde");
    const all = (await (await call("GET", "/notes")).json()) as { people: unknown[] };
    expect(all.people).toMatchObject([{ tag: "@Karin Ek", town: "Umeå", also: ["Karin"] }]);
    expect((await list()).map((n) => n.tags)).toEqual([["@Karin Ek"], ["@Karin Ek"]]);
  });
  it("does not make a person a subject", async () => {
    expect((await rename("@Karin", "#karin")).status).toBe(400);
    expect((await rename("#a", "!")).status).toBe(400);
  });
});

it("many notes get a tag at once, and lose it again", async () => {
  const [a, b] = [await write("Ett", ["#x"]), await write("Två")];
  const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
  const theirs = id();
  notes.createText(other.id, theirs, { text: "x", tags: [], createdAt: 1 }, 1);
  const many = (off: boolean) => call("POST", "/tags/many", { tag: "@Karl", ids: [a, b, theirs], off });
  expect((await many(false)).status).toBe(200);
  await many(false);
  expect((await list()).map((n) => n.tags)).toEqual([["@Karl"], ["#x", "@Karl"]]);
  expect(notes.list(other.id)[0].tags).toEqual([]);
  await many(true);
  expect((await list()).map((n) => n.tags)).toEqual([[], ["#x"]]);
  expect((await call("POST", "/tags/many", { tag: "@Karl", ids: ["x"] })).status).toBe(400);
});

it("a tag can be taken away everywhere; the notes and words stay", async () => {
  const rule = (words: string, tags: string[], linkTo: string | null = null) => ({ id: id(), words: [words], tags, linkTo });
  const hub = await write("Samling");
  await call("PUT", "/rules", { ask: true, lists: true, names: "suggest", people: "auto", topics: "suggest", links: "off", own: [rule("a", ["#fel"]), rule("b", ["#fel", "#x"]), rule("c", ["#fel"], hub)] });
  await write("Tvätta #fel och #x");
  await write("Olja", ["#Fel"]);
  expect((await call("POST", "/tags/drop", { tag: "#fel" })).status).toBe(200);
  expect((await list()).map((n) => [n.text, n.tags])).toEqual([["Olja", []], ["Tvätta fel och #x", ["#x"]], ["Samling", []]]);
  expect(notes.rules(1).own.map((r) => r.tags)).toEqual([["#x"], []]);
  await call("PUT", "/people/@Karin", { town: "Umeå" });
  await write("Hej @Karin");
  await call("POST", "/tags/drop", { tag: "@Karin" });
  await write("Karin igen");
  const all = (await (await call("GET", "/notes")).json()) as { people: unknown[]; notes: Note[] };
  expect([all.people, all.notes[0].tags, all.notes[1].text]).toEqual([[], [], "Hej Karin"]);
});

describe("the bin", () => {
  const trash = async () => ((await (await call("GET", "/trash")).json()) as { trash: { note: Note; deletedAt: number }[] }).trash;
  it("holds what was deleted, whole, until it is taken back or emptied", async () => {
    const [a, b] = [await write("Ett #x"), await write("Två")];
    await call("DELETE", `/notes/${a}`);
    clock += 1000;
    await call("DELETE", `/notes/${b}`);
    expect(await trash()).toMatchObject([{ note: { id: b } }, { note: { id: a, tags: ["#x"] }, deletedAt: clock - 1000 }]);
    await call("POST", `/notes/${a}/restore`);
    await call("DELETE", "/trash");
    expect(await trash()).toEqual([]);
    expect((await list()).map((n) => n.id)).toEqual([a]);
    expect((await call("POST", `/notes/${b}/restore`)).status).toBe(404);
  });
  it("is the user's own", async () => {
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    const theirs = id();
    notes.createText(other.id, theirs, { text: "x", tags: [], createdAt: 1 }, 1);
    notes.remove(other.id, theirs, 1);
    expect(await trash()).toEqual([]);
    await call("DELETE", "/trash");
    expect(notes.trash(other.id)).toHaveLength(1);
  });
});

describe("reminders", () => {
  function reminders() {
    const sent: PushMessage[] = [];
    const push = { sendTo: async (_: number, m: PushMessage | ((l: "sv" | "en") => PushMessage)) => { sent.push(typeof m === "function" ? m("sv") : m); return { sent: 1, removed: 0, failed: 0 }; } };
    return { sent, tick: createReminders(notes, push, now).tick };
  }
  it("come once, when it is time, and again when moved", async () => {
    const noteId = await write("Ring **verkstan** #bilen\nFråga om däcken");
    await call("PATCH", `/notes/${noteId}`, { remindAt: clock + 60_000 });
    const { sent, tick } = reminders();
    await tick();
    expect(sent).toEqual([]);
    clock += 60_000;
    await tick();
    await tick();
    expect(sent).toEqual([{ title: "Ring verkstan", body: "Fråga om däcken", url: `/lapp/${noteId}`, tag: `notis-${noteId}` }]);
    expect((await list())[0].remindAt).toBe(clock);
    await call("PATCH", `/notes/${noteId}`, { text: "Ring verkstan nu" });
    await tick();
    await call("PATCH", `/notes/${noteId}`, { remindAt: clock + 1 });
    clock += 1;
    await tick();
    expect(sent).toHaveLength(2);
  });
  it("say what is left on a list, and nothing about deleted or done ones", async () => {
    const listId = await write("Handla\n- [x] Ost\n- [ ] Mjölk\n- [ ] Bröd");
    const gone = await write("Borta");
    const done = await write("Klar");
    for (const n of [listId, gone, done]) await call("PATCH", `/notes/${n}`, { remindAt: clock + 5 });
    await call("DELETE", `/notes/${gone}`);
    await call("PATCH", `/notes/${done}`, { remindAt: null });
    clock += 10;
    const { sent, tick } = reminders();
    await tick();
    expect(sent.map((m) => [m.title, m.body])).toEqual([["Handla", "Mjölk, Bröd"]]);
    expect((await call("PATCH", `/notes/${done}`, { remindAt: "snart" })).status).toBe(400);
  });
});

describe("the phone's calendar", () => {
  const put = async (event: unknown, noteId = id()) => call("POST", `/notes/${noteId}/event`, event);
  it("gets a moment or a whole day, from a link that ends", async () => {
    const noteId = id();
    const { path } = (await (await put({ title: "Fika, med Karin", start: Date.UTC(2027, 0, 12, 9) }, noteId)).json()) as { path: string };
    const res = await app.request(path);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const file = await res.text();
    for (const line of [`UID:${noteId}-`, "DTSTART:20270112T090000Z", "DTEND:20270112T100000Z", "SUMMARY:Fika\\, med Karin"]) expect(file).toContain(line);
    clock += 11 * 60_000;
    expect((await app.request(path)).status).toBe(404);
    const day = (await (await put({ title: "Kalas", day: "2027-12-31" })).json()) as { path: string };
    expect(await (await app.request(day.path)).text()).toContain("DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101\r\n");
  });
  it("refuses what is not an event", async () => {
    for (const e of [{ title: "", start: 1 }, { title: "x" }, { title: "x", day: "2027-13-40" }, { title: "x", start: "nu" }]) expect((await put(e)).status).toBe(400);
  });
});

it("keeps the words to listen for with the rules, also when an app does not know of them", async () => {
  const rules = { ask: true, lists: true, names: "suggest", people: "auto", topics: "suggest", links: "off", own: [] };
  const listen = { todo: { on: ["Får fan", "får fan"], not: ["säga"] }, buy: { on: ["köp"], not: [] }, tell: { on: [], not: [] } };
  expect((await call("PUT", "/rules", { ...rules, listen })).status).toBe(200);
  await call("PUT", "/rules", { ...rules, ask: false });
  expect(notes.rules(1)).toMatchObject({ ask: false, listen: { ...listen, todo: { on: ["får fan"], not: ["säga"] } } });
  for (const bad of ["x", {}, { ...listen, buy: { on: "x", not: [] } }, { ...listen, buy: { on: Array(41).fill("x"), not: [] } }]) expect((await call("PUT", "/rules", { ...rules, listen: bad })).status).toBe(400);
});

it("keeps what is said as one note, with tags for what is to be done in it", async () => {
  const say = async (text: string, tags: string[] = []) => { const { noteId } = await speak(tags); await service(heard(text)).transcriber.kick(); return noteId; };
  await say("att göra ring försäkringsbolaget.");
  await say("Gick en runda. Vi behöver mjölk. Och jag måste boka tid.", ["#dagbok"]);
  await say("Att göra en altan kostar mycket.");
  expect((await list()).map((n) => [n.text, n.tags])).toEqual([
    ["Att göra en altan kostar mycket.", []], ["Gick en runda. Vi behöver mjölk. Och jag måste boka tid.", ["#dagbok", "#att-göra", "#inköp"]], ["att göra ring försäkringsbolaget.", ["#att-göra"]],
  ]);
});

it("keeps what is said to be told as a note, with the tag for it", async () => {
  const say = async (text: string, tags: string[] = []) => { const { noteId } = await speak(tags); await service(heard(text)).transcriber.kick(); return noteId; };
  const cat = await say("Prata om en kille som rastade en katt, i koppel.");
  const boat = await say("Prata om: båten utan motor.", ["@Karin"]);
  const holiday = await say("Vi måste prata om semestern.");
  const by = new Map((await list()).map((n) => [n.id, [n.text, n.tags]]));
  expect(by.get(cat)).toEqual(["En kille som rastade en katt, i koppel.", ["#prata-om"]]);
  expect(by.get(boat)).toEqual(["Båten utan motor.", ["@Karin", "#prata-om"]]);
  expect(by.get(holiday)).toEqual(["Vi måste prata om semestern.", ["#att-göra"]]);
});

it("turns the lists there used to be into tags, once", async () => {
  await list(); // Makes the user.
  const [talk, todo, deck] = [id(), id(), id()];
  const put = (x: string, text: string, tags: string[], createdAt: number) => notes.createText(1, x, { text, tags, createdAt }, createdAt);
  put(talk, "Prata om\n- [ ] Båten @Karin\n- [x] Fyrvaktarna", [], 5000);
  put(todo, "Göra\n- [ ] Däcken", [], 4000);
  put(deck, "Altanen\n- [ ] Räcket", ["#altanen"], 3000);
  const old = { ask: false, talk, todo, projects: [{ tag: "#altanen", list: deck }, { tag: "#fjäll-resan", list: null }] };
  db.insert(prefs).values({ userId: 1, ...DEFAULT_PREFS, rules: JSON.stringify({ ...notes.rules(1), ...old }) }).run();
  notes.listsToTags(6000);
  notes.listsToTags(7000);
  expect((await list()).map((n) => [n.text, n.tags, n.createdAt])).toEqual([
    ["Båten @Karin", ["#prata-om", "@Karin"], 5000], ["Fyrvaktarna", [], 4999], ["Göra\n- [ ] Däcken", ["#att-göra"], 4000], ["Altanen\n- [ ] Räcket", ["#att-göra", "#altanen"], 3000],
  ]);
  expect(notes.trash(1).map((x) => x.note.id)).toEqual([talk]);
  expect(notes.rules(1)).toMatchObject({ ask: false, own: [{ words: ["altanen"], tags: ["#altanen"] }, { words: ["fjäll resan"], tags: ["#fjäll-resan"] }] });
  for (const gone of ["talk", "todo", "projects"]) expect(notes.rules(1)).not.toHaveProperty(gone);
});
