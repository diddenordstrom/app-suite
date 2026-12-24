import type { Note } from "@/shared/api";
import { findTags, retag, splitTags, uniqueTags } from "@/shared/tags";

/**
 * Everything the user does is an op: shown at once, kept on the phone until the server has it, and safe to send
 * twice. `applyOp` shows what the server will answer, with the same tag rules (shared/tags.ts).
 */
export type Op =
  | { kind: "text"; id: string; text: string; tags: string[]; createdAt: number }
  | { kind: "voice"; id: string; tags: string[]; createdAt: number; mime: string; data: ArrayBuffer }
  | { kind: "update"; id: string; text?: string; tags?: string[] }
  | { kind: "split"; id: string; pieces: { id: string; text: string }[] }
  | { kind: "remove"; id: string }
  | { kind: "restore"; note: Note }
  | { kind: "retry"; id: string };

export const opId = (op: Op): string => (op.kind === "restore" ? op.note.id : op.id);

export const knownTags = (notes: readonly Note[]): string[] => uniqueTags(notes.flatMap((n) => n.tags));

const byNewest = (notes: Note[]) => notes.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));

export function applyOp(notes: readonly Note[], op: Op): Note[] {
  const change = (id: string, f: (n: Note) => Note) => notes.map((n) => (n.id === id ? f(n) : n));
  const add = (n: Note) => (notes.some((x) => x.id === n.id) ? [...notes] : byNewest([...notes, n]));
  switch (op.kind) {
    case "text":
      return add({ id: op.id, text: op.text, tags: uniqueTags([...op.tags, ...findTags(op.text, knownTags(notes))]), voice: false, status: "ready", hasAudio: false, createdAt: op.createdAt, updatedAt: op.createdAt });
    case "voice":
      return add({ id: op.id, text: "", tags: op.tags, voice: true, status: "waiting", hasAudio: false, createdAt: op.createdAt, updatedAt: op.createdAt });
    case "update":
      return change(op.id, (n) => ({
        ...n,
        text: op.text ?? n.text,
        status: op.text === undefined ? n.status : "ready",
        tags: op.tags ?? (op.text === undefined ? n.tags : retag(n.tags, n.text, op.text, knownTags(notes))),
      }));
    case "split": {
      const n = notes.find((x) => x.id === op.id);
      if (!n) return [...notes];
      const tags = splitTags(n.tags, op.pieces.map((p) => p.text), knownTags(notes));
      const pieces = op.pieces.map((p, i) => ({ ...n, id: p.id, text: p.text, tags: tags[i], hasAudio: i === 0 && n.hasAudio, createdAt: n.createdAt - i }));
      const ids = new Set(pieces.map((p) => p.id));
      return byNewest([...notes.filter((x) => !ids.has(x.id)), ...pieces]);
    }
    case "remove": return notes.filter((n) => n.id !== op.id);
    case "restore": return add(op.note);
    case "retry": return change(op.id, (n) => ({ ...n, status: "waiting" }));
  }
}

/** Notes that match every word of the search, in their text or tags, and the tag if one is chosen. */
export function filterNotes(notes: readonly Note[], search: string, key: string | null, keyOf: (tag: string) => string): Note[] {
  const words = search.toLocaleLowerCase("sv").split(/\s+/).filter(Boolean);
  return notes.filter((n) => {
    if (key && !n.tags.some((t) => keyOf(t) === key)) return false;
    const hay = `${n.text} ${n.tags.join(" ")}`.toLocaleLowerCase("sv");
    return words.every((w) => hay.includes(w));
  });
}
