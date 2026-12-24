import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import type { Note, Rules } from "../shared/api";
import { addText, autoLinks, DEFAULT_RULES, mergeText, polish, taggerFor } from "../shared/rules";
import { isPerson, type Known, retag, splitTags, tagKey, tagName, uniqueTags } from "../shared/tags";
import type { Db } from "./db";
import { noteLinks, notes, noteTags, people, prefs, recordings } from "./db/schema";
import { ApiError } from "./http";

const DAY = 86_400_000;
/** How long a deleted note can be brought back, and how long a recording is kept after its text is written. */
export const KEEP_DELETED_MS = 30 * DAY;
export const KEEP_AUDIO_MS = 7 * DAY;
/** Tries before giving up on a recording the service answers but cannot handle. */
export const MAX_ATTEMPTS = 4;

export interface NewNote { text: string; tags: string[]; createdAt: number }
export interface NewRecording { id: string; mime: string; data: Buffer; tags: string[]; createdAt: number }
export interface NotePatch { text?: string; /** The text the edit was made on (rules.ts, mergeText). */ base?: string; tags?: string[]; links?: string[] }

/** Every read and write of notes. All of it takes the user's id, so no route can reach another user's heap. */
export function createNotes(db: Db) {
  const rowOf = (userId: number, id: string) => {
    const row = db.select().from(notes).where(and(eq(notes.id, id), eq(notes.userId, userId))).get();
    if (!row) throw new ApiError(404, "note not found");
    return row;
  };
  const tagsOf = (id: string) =>
    db.select({ label: noteTags.label }).from(noteTags).where(eq(noteTags.noteId, id)).orderBy(asc(noteTags.position)).all().map((r) => r.label);
  const linksOf = (id: string) => db.select().from(noteLinks).where(or(eq(noteLinks.a, id), eq(noteLinks.b, id))).all().map((l) => (l.a === id ? l.b : l.a));

  function setTags(id: string, tags: readonly string[]) {
    db.delete(noteTags).where(eq(noteTags.noteId, id)).run();
    const rows = uniqueTags(tags).map((label, position) => ({ noteId: id, key: tagKey(label), label, position }));
    if (rows.length) db.insert(noteTags).values(rows).run();
  }
  /** Only to the user's own notes; an id that is gone is passed over. */
  function addLinks(userId: number, id: string, to: readonly string[]) {
    const others = to.filter((x) => x !== id);
    if (!others.length) return;
    const mine = db.select({ id: notes.id }).from(notes).where(and(eq(notes.userId, userId), inArray(notes.id, others))).all();
    if (mine.length) db.insert(noteLinks).values(mine.map((n) => (n.id < id ? { a: n.id, b: id } : { a: id, b: n.id }))).onConflictDoNothing().run();
  }
  function setLinks(userId: number, id: string, to: readonly string[]) {
    db.delete(noteLinks).where(or(eq(noteLinks.a, id), eq(noteLinks.b, id))).run();
    addLinks(userId, id, to);
  }

  function rulesOf(userId: number): Rules {
    const row = db.select({ rules: prefs.rules }).from(prefs).where(eq(prefs.userId, userId)).get();
    return { ...DEFAULT_RULES, ...(row?.rules ? (JSON.parse(row.rules) as Rules) : {}) };
  }
  function usedTags(userId: number): string[] {
    return uniqueTags(
      db.select({ label: noteTags.label }).from(noteTags).innerJoin(notes, eq(notes.id, noteTags.noteId))
        .where(and(eq(notes.userId, userId), isNull(notes.deletedAt))).orderBy(desc(notes.createdAt), asc(noteTags.position)).all().map((r) => r.label),
    );
  }
  /** The user's tags, the most recently used first, with the other names people go by. */
  function knownTags(userId: number): Known[] {
    const rows = db.select({ key: people.key, tag: people.tag, also: people.also }).from(people).where(eq(people.userId, userId)).all();
    const also = new Map(rows.map((p) => [p.key, JSON.parse(p.also) as string[]]));
    return uniqueTags([...usedTags(userId), ...rows.map((p) => p.tag)]).map((tag) => (also.get(tagKey(tag))?.length ? { tag, also: also.get(tagKey(tag))! } : tag));
  }

  function list(userId: number): Note[] {
    const rows = db.select().from(notes).where(and(eq(notes.userId, userId), isNull(notes.deletedAt))).orderBy(desc(notes.createdAt), desc(notes.id)).all();
    const out = new Map(rows.map((r) => [r.id, { id: r.id, text: r.text, tags: [], links: [], recordings: [], createdAt: r.createdAt, updatedAt: r.updatedAt } as Note]));
    const mine = eq(notes.userId, userId);
    for (const t of db.select({ id: noteTags.noteId, label: noteTags.label }).from(noteTags).innerJoin(notes, eq(notes.id, noteTags.noteId)).where(mine).orderBy(asc(noteTags.position)).all()) out.get(t.id)?.tags.push(t.label);
    for (const r of db.select({ note: recordings.noteId, id: recordings.id, status: recordings.status }).from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId)).where(mine).orderBy(asc(recordings.createdAt)).all())
      out.get(r.note)?.recordings.push({ id: r.id, status: r.status });
    for (const { a, b } of db.select({ a: noteLinks.a, b: noteLinks.b }).from(noteLinks).innerJoin(notes, eq(notes.id, noteLinks.a)).where(mine).all()) {
      const [x, y] = [out.get(a), out.get(b)];
      // Not to a note in the bin; the link is there again if the note comes back.
      if (x && y) { x.links.push(b); y.links.push(a); }
    }
    return [...out.values()];
  }

  /** False when the note is already there (sent twice); a note id that belongs to someone else is refused. */
  function isNew(userId: number, id: string): boolean {
    const row = db.select({ userId: notes.userId }).from(notes).where(eq(notes.id, id)).get();
    if (row && row.userId !== userId) throw new ApiError(409, "id is taken");
    return !row;
  }

  /** The links the rules give a note, as it now stands. */
  function linkByRules(userId: number, id: string, text: string, rules: Rules) {
    addLinks(userId, id, autoLinks({ id, text, tags: tagsOf(id), links: linksOf(id) }, list(userId), rules));
  }

  function createText(userId: number, id: string, n: NewNote, now: number) {
    if (!isNew(userId, id)) return;
    db.transaction(() => {
      const [known, rules] = [knownTags(userId), rulesOf(userId)];
      const text = polish(n.text, known, rules);
      db.insert(notes).values({ id, userId, text, createdAt: n.createdAt, updatedAt: now }).run();
      setTags(id, [...n.tags, ...taggerFor(known, rules)(text)]);
      linkByRules(userId, id, text, rules);
    });
  }

  /** Something said, into a new note or one that is there. */
  function addRecording(userId: number, noteId: string, r: NewRecording, now: number) {
    db.transaction(() => {
      if (isNew(userId, noteId)) {
        db.insert(notes).values({ id: noteId, userId, text: "", createdAt: r.createdAt, updatedAt: now }).run();
        setTags(noteId, r.tags);
      }
      const old = db.select({ note: recordings.noteId }).from(recordings).where(eq(recordings.id, r.id)).get();
      if (old && old.note !== noteId) throw new ApiError(409, "id is taken");
      if (!old) db.insert(recordings).values({ id: r.id, noteId, mime: r.mime, data: r.data, createdAt: r.createdAt }).run();
    });
  }

  function update(userId: number, id: string, patch: NotePatch, now: number) {
    db.transaction(() => {
      const row = rowOf(userId, id);
      const text = patch.text === undefined ? row.text : mergeText(patch.base ?? row.text, patch.text, row.text);
      const tags = patch.tags ?? (text === row.text ? null : retag(tagsOf(id), row.text, text, taggerFor(knownTags(userId), rulesOf(userId))));
      db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, id)).run();
      if (tags) setTags(id, tags);
      if (patch.links) setLinks(userId, id, patch.links);
    });
  }

  function remove(userId: number, id: string, now: number) {
    rowOf(userId, id);
    db.update(notes).set({ deletedAt: now, updatedAt: now }).where(eq(notes.id, id)).run();
  }
  function restore(userId: number, id: string, now: number) {
    rowOf(userId, id);
    db.update(notes).set({ deletedAt: null, updatedAt: now }).where(eq(notes.id, id)).run();
  }

  /** One note becomes several, linked to each other. The first piece keeps the note (and its recordings); `ids` are the client's for the rest. */
  function split(userId: number, id: string, pieces: { id: string; text: string }[], now: number) {
    db.transaction(() => {
      const row = rowOf(userId, id);
      // Sent twice: the new pieces are already there, and doing it again would undo edits made since.
      if (pieces.slice(1).every((p) => !isNew(userId, p.id))) return;
      const tags = splitTags(tagsOf(id), pieces.map((p) => p.text), taggerFor(knownTags(userId), rulesOf(userId)));
      pieces.forEach((p, i) => {
        if (i === 0) db.update(notes).set({ text: p.text, updatedAt: now }).where(eq(notes.id, id)).run();
        // A millisecond apart, so the pieces stay in the order they were said in a newest-first heap.
        else db.insert(notes).values({ id: p.id, userId, text: p.text, createdAt: row.createdAt - i, updatedAt: now }).run();
        setTags(p.id, tags[i]);
      });
      for (const p of pieces.slice(1)) addLinks(userId, p.id, [id]);
    });
  }

  function recordingOf(userId: number, noteId: string, id: string) {
    rowOf(userId, noteId);
    const r = db.select().from(recordings).where(and(eq(recordings.id, id), eq(recordings.noteId, noteId))).get();
    if (!r) throw new ApiError(404, "no recording");
    return r;
  }
  function retry(userId: number, noteId: string, id: string) {
    if (recordingOf(userId, noteId, id).status === "failed") db.update(recordings).set({ status: "waiting", attempts: 0, nextTryAt: 0 }).where(eq(recordings.id, id)).run();
  }

  /** The oldest recording whose turn it is, with the names that help the model spell. */
  function nextRecording(now: number) {
    const r = db.select({ id: recordings.id, userId: notes.userId, data: recordings.data })
      .from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId))
      .where(and(eq(recordings.status, "waiting"), isNull(notes.deletedAt), lte(recordings.nextTryAt, now))).orderBy(asc(recordings.createdAt)).limit(1).get();
    return r && { ...r, names: knownTags(r.userId).flatMap((k) => (typeof k === "string" ? (isPerson(k) ? [tagName(k)] : []) : [tagName(k.tag), ...k.also])).slice(0, 40) };
  }

  /** Adds what was heard to the end of the note, and tags and links it by the user's rules. */
  function transcribed(id: string, heard: string, now: number) {
    db.transaction(() => {
      const rec = db.select().from(recordings).where(eq(recordings.id, id)).get();
      if (!rec || rec.status !== "waiting") return;
      db.update(recordings).set({ status: heard ? "ready" : "failed", transcribedAt: heard ? now : null }).where(eq(recordings.id, id)).run();
      if (!heard) return;
      const row = db.select().from(notes).where(eq(notes.id, rec.noteId)).get()!;
      const [known, rules] = [knownTags(row.userId), rulesOf(row.userId)];
      const said = polish(heard, known, rules);
      const text = addText(row.text, said);
      db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, row.id)).run();
      setTags(row.id, [...tagsOf(row.id), ...taggerFor(known, rules)(said)]);
      linkByRules(row.userId, row.id, text, rules);
    });
  }

  /**
   * After a failed try: again later. Only a recording the service itself refused counts towards giving up;
   * a service that is down says nothing about the recording.
   */
  function transcribeFailed(id: string, refused: boolean, now: number) {
    const r = db.select({ attempts: recordings.attempts }).from(recordings).where(eq(recordings.id, id)).get();
    if (!r) return;
    const attempts = r.attempts + (refused ? 1 : 0);
    db.update(recordings).set({ attempts, nextTryAt: now + (refused ? 30_000 * 2 ** attempts : 60_000), ...(attempts >= MAX_ATTEMPTS && { status: "failed" as const }) }).where(eq(recordings.id, id)).run();
  }

  /** Empties the bin and drops recordings whose text has been written for a while. A failed one is never dropped. */
  function cleanup(now: number) {
    db.delete(notes).where(and(isNotNull(notes.deletedAt), lt(notes.deletedAt, now - KEEP_DELETED_MS))).run();
    db.delete(recordings).where(and(eq(recordings.status, "ready"), lt(recordings.transcribedAt, now - KEEP_AUDIO_MS))).run();
  }

  return { list, createText, addRecording, update, remove, restore, split, audio: recordingOf, retry, nextRecording, transcribed, transcribeFailed, cleanup, rules: rulesOf };
}
export type Notes = ReturnType<typeof createNotes>;
