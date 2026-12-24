import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Note } from "../shared/api";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { notes as notesTable, users } from "./db/schema";
import { createNotes, KEEP_AUDIO_MS, KEEP_DELETED_MS, MAX_ATTEMPTS, type Notes } from "./notes";
import { createTranscriber } from "./transcriber";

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
async function speak(tags: string[] = []) {
  const noteId = id();
  const query = new URLSearchParams([["createdAt", String(++clock)], ...tags.map((t) => ["tag", t])]);
  const r = await app.request(`/api/notes/${noteId}/audio?${query}`, { method: "PUT", headers: { "content-type": "audio/mp4" }, body: "0123456789" });
  expect(r.status).toBe(200);
  return noteId;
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
    expect((await call("PUT", `/notes/${id()}`, { text: "x".repeat(20_001) })).status).toBe(413);
  });

  it("belong to one user", async () => {
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    const theirs = id();
    db.insert(notesTable).values({ id: theirs, userId: other.id, text: "hemligt", createdAt: 1, updatedAt: 1 }).run();
    expect(await list()).toEqual([]);
    for (const [method, path, body] of [["PATCH", "", { text: "x" }], ["DELETE", ""], ["POST", "/restore"], ["GET", "/audio"], ["POST", "/retry"], ["POST", "/split", { pieces: [{ id: theirs, text: "a" }, { id: id(), text: "b" }] }]] as const)
      expect((await call(method, `/notes/${theirs}${path}`, body)).status, method + path).toBe(404);
    expect((await call("PUT", `/notes/${theirs}`, { text: "x" })).status).toBe(409);
  });

  it("need a signed-in user", async () => {
    for (const path of ["/notes", "/export", `/notes/${id()}/audio`]) expect((await app.request(`/api${path}`, { headers: { cookie: "dev_anon=1" } })).status).toBe(401);
  });
});

describe("splitting", () => {
  it("makes a note per piece, in order, and people follow along", async () => {
    const noteId = await write("Karin fick jobb. Hon vill ha en stekpanna.", ["@Karin", "#klappar"]);
    const pieces = [{ id: noteId, text: "Karin fick jobb." }, { id: id(), text: "Hon vill ha en stekpanna. #klappar" }];
    await call("POST", `/notes/${noteId}/split`, { pieces });
    const expected = [["Karin fick jobb.", ["@Karin"]], ["Hon vill ha en stekpanna. #klappar", ["@Karin", "#klappar"]]];
    expect((await list()).map((n) => [n.text, n.tags])).toEqual(expected);
    await call("PATCH", `/notes/${noteId}`, { text: "Karin fick nytt jobb." });
    await call("POST", `/notes/${noteId}/split`, { pieces });
    expect((await list()).map((n) => n.text)).toEqual(["Karin fick nytt jobb.", expected[1][0]]);
  });
});

describe("voice notes", () => {
  it("wait with their sound, then get their text and tags", async () => {
    await write("@Karin @Kristoffer #bilen");
    const noteId = await speak(["#idé"]);
    expect((await list())[0]).toMatchObject({ id: noteId, text: "", status: "waiting", voice: true, hasAudio: true, tags: ["#idé"] });
    const { sent, transcriber } = service(heard(" Karin tvättade bilen. "));
    await transcriber.kick();
    expect(sent).toEqual([{ audio: Buffer.from("0123456789").toString("base64"), names: ["Karin", "Kristoffer"] }]);
    expect((await list())[0]).toMatchObject({ text: "Karin tvättade bilen.", status: "ready", tags: ["#idé", "@Karin", "#bilen"], hasAudio: true });
  });

  it("wait as long as it takes when the service is down", async () => {
    await speak();
    const { transcriber, sent } = service(() => { throw new Error("down"); });
    for (let i = 0; i < 10; i++) { await transcriber.kick(); clock += 60_000; }
    expect(sent).toHaveLength(10);
    expect((await list())[0].status).toBe("waiting");
    await service(heard("Hej")).transcriber.kick();
    expect((await list())[0].text).toBe("Hej");
  });

  it("give up on a sound the service refuses, keep it, and can be tried again", async () => {
    const noteId = await speak();
    const { transcriber, sent } = service(() => new Response("no", { status: 422 }));
    for (let i = 0; i < 10; i++) { await transcriber.kick(); clock += 3600_000; }
    expect(sent).toHaveLength(MAX_ATTEMPTS);
    notes.cleanup(clock + 10 * KEEP_AUDIO_MS);
    expect((await list())[0]).toMatchObject({ status: "failed", hasAudio: true });
    await call("POST", `/notes/${noteId}/retry`);
    await service(heard("Nu gick det")).transcriber.kick();
    expect((await list())[0]).toMatchObject({ status: "ready", text: "Nu gick det" });
  });

  it("are marked failed when nothing was heard", async () => {
    await speak();
    await service(heard("")).transcriber.kick();
    expect((await list())[0]).toMatchObject({ status: "failed", hasAudio: true });
  });

  it("keep a text written by hand while the service was working", async () => {
    const noteId = await speak();
    const { transcriber } = service(() => { notes.update(1, noteId, { text: "Min text" }, clock); return Response.json({ text: "Maskinens" }); });
    await transcriber.kick();
    expect((await list())[0]).toMatchObject({ text: "Min text", status: "ready" });
  });

  it("play back, also in parts, and drop the sound a while after the text", async () => {
    const noteId = await speak();
    const get = (range?: string) => app.request(`/api/notes/${noteId}/audio`, { headers: range ? { range } : {} });
    const part = await get("bytes=2-4");
    expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 2-4/10", "234"]);
    expect((await get("bytes=50-")).status).toBe(416);
    await service(heard("Hej")).transcriber.kick();
    notes.cleanup(clock + KEEP_AUDIO_MS - 1);
    expect(await (await get()).text()).toBe("0123456789");
    notes.cleanup(clock + KEEP_AUDIO_MS + 1);
    expect((await get()).status).toBe(404);
    expect((await list())[0]).toMatchObject({ text: "Hej", hasAudio: false });
  });

  it("must be sound", async () => {
    const r = await app.request(`/api/notes/${id()}/audio`, { method: "PUT", headers: { "content-type": "text/html" }, body: "<b>" });
    expect(r.status).toBe(400);
  });
});
