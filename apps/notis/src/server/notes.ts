import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import { MAX_PICTURES, type Note, type Rules, TELL, TRASH_DAYS, type Trashed } from "../shared/api";
import { parseList } from "../shared/list";
import { addText, autoLinks, DEFAULT_RULES, mergeText, polish, rulesRenamed, rulesWithout, taggerFor } from "../shared/rules";
import { dropInText, isPerson, type Known, renameIn, renameInText, retag, splitTags, tagKey, tagName, uniqueTags, withNames } from "../shared/tags";
import { listIdOf, projectName, rowsFor, tellIn, withListId, withRows } from "../shared/todo";
import type { Db } from "./db";
import { DEFAULT_PREFS } from "./people";
import { noteLinks, notes, noteTags, people, pictures, prefs, recordings } from "./db/schema";
import { ApiError } from "./http";

const DAY = 86_400_000;
/** How long a deleted note can be brought back, and how long a recording is kept after its text is written. */
export const KEEP_DELETED_MS = TRASH_DAYS * DAY;
export const KEEP_AUDIO_MS = 7 * DAY;
/** Tries before giving up on a recording the service answers but cannot handle. */
export const MAX_ATTEMPTS = 4;

export interface NewNote { text: string; tags: string[]; createdAt: number }
export interface NewRecording { id: string; mime: string; data: Buffer; tags: string[]; createdAt: number }
export interface NewPicture { id: string; width: number; height: number; data: Buffer; small: Buffer; tags: string[]; createdAt: number }
export interface NotePatch { text?: string; /** The text the edit was made on (rules.ts, mergeText). */ base?: string; tags?: string[]; links?: string[]; remindAt?: number | null }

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
    const rows = db.select({ key: people.key, tag: people.tag, also: people.also, outside: people.outside }).from(people).where(eq(people.userId, userId)).all();
    return withNames([...usedTags(userId), ...rows.map((p) => p.tag)], rows.map((p) => ({ ...p, also: JSON.parse(p.also) as string[] })));
  }

  /** The heap, or what is in the bin. */
  function list(userId: number, bin = false): Note[] {
    const rows = db.select().from(notes).where(and(eq(notes.userId, userId), bin ? isNotNull(notes.deletedAt) : isNull(notes.deletedAt))).orderBy(desc(notes.createdAt), desc(notes.id)).all();
    const out = new Map(rows.map((r) => [r.id, { id: r.id, text: r.text, tags: [], links: [], recordings: [], pictures: [], remindAt: r.remindAt, createdAt: r.createdAt, updatedAt: r.updatedAt } as Note]));
    const mine = eq(notes.userId, userId);
    for (const t of db.select({ id: noteTags.noteId, label: noteTags.label }).from(noteTags).innerJoin(notes, eq(notes.id, noteTags.noteId)).where(mine).orderBy(asc(noteTags.position)).all()) out.get(t.id)?.tags.push(t.label);
    for (const r of db.select({ note: recordings.noteId, id: recordings.id, status: recordings.status }).from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId)).where(mine).orderBy(asc(recordings.createdAt)).all())
      out.get(r.note)?.recordings.push({ id: r.id, status: r.status });
    for (const { note, ...p } of db.select({ note: pictures.noteId, id: pictures.id, width: pictures.width, height: pictures.height }).from(pictures).innerJoin(notes, eq(notes.id, pictures.noteId))
      .where(and(mine, isNull(pictures.deletedAt))).orderBy(asc(pictures.createdAt)).all()) out.get(note)?.pictures.push(p);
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

  /** What a recording or picture is put in: the note that is there, or a new one without text. */
  function noteFor(userId: number, id: string, n: { tags: string[]; createdAt: number }, now: number) {
    if (!isNew(userId, id)) return;
    db.insert(notes).values({ id, userId, text: "", createdAt: n.createdAt, updatedAt: now }).run();
    setTags(id, n.tags);
  }

  function addPicture(userId: number, noteId: string, p: NewPicture, now: number) {
    db.transaction(() => {
      noteFor(userId, noteId, p, now);
      const old = db.select({ note: pictures.noteId }).from(pictures).where(eq(pictures.id, p.id)).get();
      if (old) { if (old.note !== noteId) throw new ApiError(409, "id is taken"); return; }
      if (db.select({ id: pictures.id }).from(pictures).where(and(eq(pictures.noteId, noteId), isNull(pictures.deletedAt))).all().length >= MAX_PICTURES) throw new ApiError(413, "too many pictures");
      db.insert(pictures).values({ id: p.id, noteId, width: p.width, height: p.height, data: p.data, small: p.small, createdAt: p.createdAt }).run();
    });
  }
  /** Taken away, or brought back when `now` is null. */
  function removePicture(userId: number, noteId: string, id: string, now: number | null) {
    rowOf(userId, noteId);
    if (!db.update(pictures).set({ deletedAt: now }).where(and(eq(pictures.id, id), eq(pictures.noteId, noteId))).run().changes) throw new ApiError(404, "no picture");
  }
  function picture(userId: number, noteId: string, id: string, size: "data" | "small"): Buffer {
    rowOf(userId, noteId);
    const p = db.select({ bytes: pictures[size] }).from(pictures).where(and(eq(pictures.id, id), eq(pictures.noteId, noteId))).get();
    if (!p) throw new ApiError(404, "no picture");
    return p.bytes;
  }

  /** A tag gets another name everywhere: on notes, in what is written, and in the user's own rules. One that is there already becomes the same tag. */
  function renameTag(userId: number, from: string, to: string, now: number) {
    db.transaction(() => {
      const tagged = db.select({ id: notes.id, text: notes.text }).from(notes).innerJoin(noteTags, eq(noteTags.noteId, notes.id)).where(and(eq(notes.userId, userId), eq(noteTags.key, tagKey(from)))).all();
      for (const n of tagged) {
        setTags(n.id, renameIn(tagsOf(n.id), from, to));
        const text = renameInText(n.text, from, to);
        if (text !== n.text) db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, n.id)).run();
      }
      const rules = rulesOf(userId);
      const next = JSON.stringify(rulesRenamed(rules, from, to));
      if (next !== JSON.stringify(rules)) db.update(prefs).set({ rules: next }).where(eq(prefs.userId, userId)).run();
    });
  }

  /** A tag goes from every note and rule. The notes stay, and so does the word where it was written. */
  function dropTag(userId: number, tag: string, now: number) {
    db.transaction(() => {
      for (const n of db.select({ id: notes.id, text: notes.text }).from(notes).innerJoin(noteTags, eq(noteTags.noteId, notes.id)).where(and(eq(notes.userId, userId), eq(noteTags.key, tagKey(tag)))).all()) {
        setTags(n.id, tagsOf(n.id).filter((t) => tagKey(t) !== tagKey(tag)));
        const text = dropInText(n.text, tag);
        if (text !== n.text) db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, n.id)).run();
      }
      const rules = rulesOf(userId);
      const next = JSON.stringify(rulesWithout(rules, tag));
      if (next !== JSON.stringify(rules)) db.update(prefs).set({ rules: next }).where(eq(prefs.userId, userId)).run();
    });
  }

  /** Puts a tag on many notes at once, or takes it off them again. Ids that are not the user's are passed over. */
  function tagMany(userId: number, tag: string, ids: readonly string[], off: boolean) {
    db.transaction(() => {
      for (const { id } of db.select({ id: notes.id }).from(notes).where(and(eq(notes.userId, userId), inArray(notes.id, [...ids]))).all())
        setTags(id, off ? tagsOf(id).filter((t) => tagKey(t) !== tagKey(tag)) : [...tagsOf(id), tag]);
    });
  }

  /** Something said, into a new note or one that is there. */
  function addRecording(userId: number, noteId: string, r: NewRecording, now: number) {
    db.transaction(() => {
      noteFor(userId, noteId, r, now);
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
      db.update(notes).set({ text, updatedAt: now, ...(patch.remindAt !== undefined && { remindAt: patch.remindAt, remindedAt: null }) }).where(eq(notes.id, id)).run();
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

  /** One note becomes several, linked to each other. The first piece keeps the note (and its recordings and pictures); `ids` are the client's for the rest. */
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

  /** The names that help the model spell: projects first, since they are few and a list can be asked for by name. */
  const spokenNames = (userId: number) =>
    [...rulesOf(userId).projects.map((p) => projectName(p.tag)), ...knownTags(userId).flatMap((k) => (typeof k === "string" ? (isPerson(k) ? [tagName(k)] : []) : [tagName(k.tag), ...k.also]))].slice(0, 40);

  /** The oldest recording whose turn it is. */
  function nextRecording(now: number) {
    const r = db.select({ id: recordings.id, userId: notes.userId, data: recordings.data })
      .from(recordings).innerJoin(notes, eq(notes.id, recordings.noteId))
      .where(and(eq(recordings.status, "waiting"), isNull(notes.deletedAt), lte(recordings.nextTryAt, now))).orderBy(asc(recordings.createdAt)).limit(1).get();
    return r && { ...r, names: spokenNames(r.userId) };
  }

  /**
   * "Att göra: ...": the rows go in the list they are for, and the memo to the bin with its sound. Without such a list
   * the note becomes it.
   */
  function putInList(userId: number, id: string, { place, items }: NonNullable<ReturnType<typeof rowsFor>>, now: number): void {
    const [known, rules] = [knownTags(userId), rulesOf(userId)];
    const tagger = taggerFor(known, rules);
    const listId = listIdOf(rules, place);
    const there = listId ? db.select().from(notes).where(and(eq(notes.id, listId), eq(notes.userId, userId), isNull(notes.deletedAt))).get() : undefined;
    const list = there && parseList(there.text);
    if (there && list) {
      const text = withRows(list, items);
      db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, there.id)).run();
      setTags(there.id, retag(tagsOf(there.id), there.text, text, tagger));
      remove(userId, id, now);
      return;
    }
    const text = withRows({ title: place ? projectName(place.tag) : "Att göra", items: [] }, items);
    db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, id)).run();
    setTags(id, [...(place ? [place.tag] : []), ...tagger(text)]);
    const next = JSON.stringify(withListId(rules, place, id));
    db.insert(prefs).values({ userId, ...DEFAULT_PREFS, rules: next }).onConflictDoUpdate({ target: prefs.userId, set: { rules: next } }).run();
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
      const all = polish(heard, known, rules);
      const told = row.text ? null : tellIn(all, tagsOf(row.id), true);
      const said = told ?? all;
      const only = !row.text && !db.select({ id: pictures.id }).from(pictures).where(and(eq(pictures.noteId, row.id), isNull(pictures.deletedAt))).get();
      const rows = only && !told ? rowsFor(said, rules, tagsOf(row.id), true) : null;
      if (rows) return putInList(row.userId, row.id, rows, now);
      const text = addText(row.text, said);
      db.update(notes).set({ text, updatedAt: now }).where(eq(notes.id, row.id)).run();
      setTags(row.id, [...tagsOf(row.id), ...(told ? [TELL] : []), ...taggerFor(known, rules)(said)]);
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

  /** What is in the bin, the latest first. */
  function trash(userId: number): Trashed[] {
    const when = new Map(db.select({ id: notes.id, at: notes.deletedAt }).from(notes).where(and(eq(notes.userId, userId), isNotNull(notes.deletedAt))).all().map((n) => [n.id, n.at!]));
    return list(userId, true).map((note) => ({ note, deletedAt: when.get(note.id)! })).sort((a, b) => b.deletedAt - a.deletedAt);
  }
  /** For good. */
  const emptyTrash = (userId: number) => { db.delete(notes).where(and(eq(notes.userId, userId), isNotNull(notes.deletedAt))).run(); };

  /** Notes whose time has come and that nobody has been told of. Marked at once: better one missed than one every minute. */
  function takeReminders(now: number): { userId: number; id: string; text: string }[] {
    const due = and(lte(notes.remindAt, now), isNull(notes.remindedAt), isNull(notes.deletedAt));
    const rows = db.select({ userId: notes.userId, id: notes.id, text: notes.text }).from(notes).where(due).orderBy(asc(notes.remindAt)).all();
    if (rows.length) db.update(notes).set({ remindedAt: now }).where(due).run();
    return rows;
  }

  /**
   * For a day, "Prata om: ..." was rows in one list, which the rules pointed at. Each row becomes a note of its own;
   * the list goes in the bin. Does nothing once it is done.
   */
  function splitTold(now: number) {
    for (const { userId, rules } of db.select({ userId: prefs.userId, rules: prefs.rules }).from(prefs).where(isNotNull(prefs.rules)).all()) {
      const { talk, ...rest } = JSON.parse(rules!) as Rules & { talk?: string | null };
      if (talk === undefined) continue;
      db.transaction(() => {
        const row = talk ? db.select().from(notes).where(and(eq(notes.id, talk), eq(notes.userId, userId), isNull(notes.deletedAt))).get() : undefined;
        const list = row && parseList(row.text);
        if (row && list) {
          const tagger = taggerFor(knownTags(userId), { ...DEFAULT_RULES, ...rest });
          list.items.forEach((i, k) => {
            const id = crypto.randomUUID();
            // The newest was on top.
            db.insert(notes).values({ id, userId, text: i.text, createdAt: row.createdAt - k, updatedAt: now }).run();
            setTags(id, [...(i.done ? [] : [TELL]), ...tagger(i.text)]);
          });
          remove(userId, row.id, now);
        }
        db.update(prefs).set({ rules: JSON.stringify(rest) }).where(eq(prefs.userId, userId)).run();
      });
    }
  }

  /** Empties the bin and drops recordings whose text has been written for a while. A failed one is never dropped. */
  function cleanup(now: number) {
    db.delete(notes).where(and(isNotNull(notes.deletedAt), lt(notes.deletedAt, now - KEEP_DELETED_MS))).run();
    db.delete(pictures).where(lt(pictures.deletedAt, now - KEEP_DELETED_MS)).run();
    db.delete(recordings).where(and(eq(recordings.status, "ready"), lt(recordings.transcribedAt, now - KEEP_AUDIO_MS))).run();
  }

  return { list, trash, emptyTrash, takeReminders, createText, addPicture, removePicture, picture, renameTag, dropTag, tagMany, addRecording, update, remove, restore, split, audio: recordingOf, retry, nextRecording, transcribed, transcribeFailed, splitTold, cleanup, rules: rulesOf };
}
export type Notes = ReturnType<typeof createNotes>;
