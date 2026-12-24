import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm";
import type { Note } from "../shared/api";
import { findTags, isPerson, retag, splitTags, tagKey, tagName, uniqueTags } from "../shared/tags";
import type { Db } from "./db";
import { notes, noteTags, recordings } from "./db/schema";
import { ApiError } from "./http";

const DAY = 86_400_000;
/** How long a deleted note can be brought back, and how long a recording is kept after its text is written. */
export const KEEP_DELETED_MS = 30 * DAY;
export const KEEP_AUDIO_MS = 7 * DAY;
/** Tries before giving up on a recording the service answers but cannot handle. */
export const MAX_ATTEMPTS = 4;

/** Every read and write of notes. All of it takes the user's id, so no route can reach another user's heap. */
export function createNotes(db: Db) {
  const rowOf = (userId: number, id: string) => {
    const row = db.select().from(notes).where(and(eq(notes.id, id), eq(notes.userId, userId))).get();
    if (!row) throw new ApiError(404, "note not found");
    return row;
  };
  const tagsOf = (id: string) =>
    db.select({ label: noteTags.label }).from(noteTags).where(eq(noteTags.noteId, id)).orderBy(asc(noteTags.position)).all().map((r) => r.label);

  function setTags(id: string, tags: readonly string[]) {
    db.delete(noteTags).where(eq(noteTags.noteId, id)).run();
    const rows = uniqueTags(tags).map((label, position) => ({ noteId: id, key: tagKey(label), label, position }));
    if (rows.length) db.insert(noteTags).values(rows).run();
  }

  /** The user's tags, the most recently used first. */
  function knownTags(userId: number): string[] {
    return uniqueTags(
      db.select({ label: noteTags.label }).from(noteTags).innerJoin(notes, eq(notes.id, noteTags.noteId))
        .where(and(eq(notes.userId, userId), isNull(notes.deletedAt))).orderBy(desc(notes.createdAt), asc(noteTags.position)).all().map((r) => r.label),
    );
  }

  function list(userId: number): Note[] {
    const rows = db.select().from(notes).where(and(eq(notes.userId, userId), isNull(notes.deletedAt))).orderBy(desc(notes.createdAt), desc(notes.id)).all();
    const tags = new Map<string, string[]>();
    for (const t of db.select({ id: noteTags.noteId, label: noteTags.label }).from(noteTags).innerJoin(notes, eq(notes.id, noteTags.noteId))
      .where(eq(notes.userId, userId)).orderBy(asc(noteTags.position)).all()) tags.set(t.id, [...(tags.get(t.id) ?? []), t.label]);
    const audio = new Set(db.select({ id: recordings.noteId }).from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId)).where(eq(notes.userId, userId)).all().map((r) => r.id));
    return rows.map((r) => ({ id: r.id, text: r.text, tags: tags.get(r.id) ?? [], voice: r.voice, status: r.status, hasAudio: audio.has(r.id), createdAt: r.createdAt, updatedAt: r.updatedAt }));
  }

  /** False when the note is already there (sent twice); a note id that belongs to someone else is refused. */
  function isNew(userId: number, id: string): boolean {
    const row = db.select({ userId: notes.userId }).from(notes).where(eq(notes.id, id)).get();
    if (row && row.userId !== userId) throw new ApiError(409, "id is taken");
    return !row;
  }

  function createText(userId: number, id: string, n: { text: string; tags: string[]; createdAt: number }, now: number) {
    if (!isNew(userId, id)) return;
    db.transaction(() => {
      const known = knownTags(userId);
      db.insert(notes).values({ id, userId, text: n.text, createdAt: n.createdAt, updatedAt: now }).run();
      setTags(id, [...n.tags, ...findTags(n.text, known)]);
    });
  }

  function createVoice(userId: number, id: string, n: { mime: string; data: Buffer; tags: string[]; createdAt: number }, now: number) {
    if (!isNew(userId, id)) return;
    db.transaction(() => {
      db.insert(notes).values({ id, userId, text: "", voice: true, status: "waiting", createdAt: n.createdAt, updatedAt: now }).run();
      db.insert(recordings).values({ noteId: id, mime: n.mime, data: n.data }).run();
      setTags(id, n.tags);
    });
  }

  function update(userId: number, id: string, patch: { text?: string; tags?: string[] }, now: number) {
    db.transaction(() => {
      const row = rowOf(userId, id);
      let tags = patch.tags ?? tagsOf(id);
      if (patch.text !== undefined && patch.text !== row.text) {
        // Text and tags in one go: the client has already worked the tags out.
        if (!patch.tags) tags = retag(tags, row.text, patch.text, knownTags(userId));
      }
      // Writing the text by hand settles a note that was waiting for it.
      db.update(notes).set({ updatedAt: now, ...(patch.text === undefined ? {} : { text: patch.text, status: "ready" as const }) }).where(eq(notes.id, id)).run();
      if (patch.text !== undefined && row.status !== "ready") db.update(recordings).set({ transcribedAt: now }).where(eq(recordings.noteId, id)).run();
      setTags(id, tags);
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

  /** One note becomes several. The first piece keeps the note (and its recording); `ids` are the client's for the rest. */
  function split(userId: number, id: string, pieces: { id: string; text: string }[], now: number) {
    db.transaction(() => {
      const row = rowOf(userId, id);
      // Sent twice: the new pieces are already there, and doing it again would undo edits made since.
      if (pieces.slice(1).every((p) => !isNew(userId, p.id))) return;
      const tags = splitTags(tagsOf(id), pieces.map((p) => p.text), knownTags(userId));
      pieces.forEach((p, i) => {
        if (i === 0) db.update(notes).set({ text: p.text, updatedAt: now }).where(eq(notes.id, id)).run();
        // A millisecond apart, so the pieces stay in the order they were said in a newest-first heap.
        else db.insert(notes).values({ id: p.id, userId, text: p.text, voice: row.voice, createdAt: row.createdAt - i, updatedAt: now }).run();
        setTags(p.id, tags[i]);
      });
    });
  }

  function audio(userId: number, id: string) {
    rowOf(userId, id);
    const r = db.select({ mime: recordings.mime, data: recordings.data }).from(recordings).where(eq(recordings.noteId, id)).get();
    if (!r) throw new ApiError(404, "no recording");
    return r;
  }

  function retry(userId: number, id: string, now: number) {
    if (rowOf(userId, id).status !== "failed") return;
    audio(userId, id);
    db.update(recordings).set({ attempts: 0, nextTryAt: 0 }).where(eq(recordings.noteId, id)).run();
    db.update(notes).set({ status: "waiting", updatedAt: now }).where(eq(notes.id, id)).run();
  }

  /** The oldest recording whose turn it is, with the names that help the model spell. */
  function nextRecording(now: number) {
    const r = db.select({ id: notes.id, userId: notes.userId, mime: recordings.mime, data: recordings.data, attempts: recordings.attempts })
      .from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId))
      .where(and(eq(notes.status, "waiting"), isNull(notes.deletedAt), lte(recordings.nextTryAt, now))).orderBy(asc(notes.createdAt)).limit(1).get();
    return r && { ...r, names: knownTags(r.userId).filter(isPerson).map(tagName).slice(0, 40) };
  }

  /** Saves what was heard, unless the user wrote the text (or removed the note) in the meantime. */
  function transcribed(id: string, text: string, now: number) {
    db.transaction(() => {
      const row = db.select().from(notes).where(eq(notes.id, id)).get();
      if (!row || row.status !== "waiting") return;
      db.update(notes).set({ text, status: text ? "ready" : "failed", updatedAt: now }).where(eq(notes.id, id)).run();
      db.update(recordings).set({ transcribedAt: text ? now : null }).where(eq(recordings.noteId, id)).run();
      setTags(id, [...tagsOf(id), ...findTags(text, knownTags(row.userId))]);
    });
  }

  /**
   * After a failed try: again later. Only a recording the service itself refused counts towards giving up;
   * a service that is down says nothing about the recording.
   */
  function transcribeFailed(id: string, refused: boolean, now: number) {
    const r = db.select({ attempts: recordings.attempts }).from(recordings).where(eq(recordings.noteId, id)).get();
    if (!r) return;
    const attempts = r.attempts + (refused ? 1 : 0);
    db.update(recordings).set({ attempts, nextTryAt: now + (refused ? 30_000 * 2 ** attempts : 60_000) }).where(eq(recordings.noteId, id)).run();
    if (attempts >= MAX_ATTEMPTS) db.update(notes).set({ status: "failed", updatedAt: now }).where(and(eq(notes.id, id), eq(notes.status, "waiting"))).run();
  }

  /** Empties the bin and drops recordings whose text has been written for a while. A failed one is never dropped. */
  function cleanup(now: number) {
    db.delete(notes).where(and(isNotNull(notes.deletedAt), lt(notes.deletedAt, now - KEEP_DELETED_MS))).run();
    const done = db.select({ id: recordings.noteId }).from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId))
      .where(and(eq(notes.status, "ready"), isNotNull(recordings.transcribedAt), lt(recordings.transcribedAt, now - KEEP_AUDIO_MS))).all().map((r) => r.id);
    if (done.length) db.delete(recordings).where(inArray(recordings.noteId, done)).run();
  }

  return { list, createText, createVoice, update, remove, restore, split, audio, retry, nextRecording, transcribed, transcribeFailed, cleanup };
}
export type Notes = ReturnType<typeof createNotes>;
