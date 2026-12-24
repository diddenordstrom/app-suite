import type { Note, Person, PersonPatch, Rules } from "@/shared/api";
import { newPerson } from "@/shared/people";
import { autoLinks, mergeText, polish, taggerFor } from "@/shared/rules";
import { type Known, retag, splitTags, tagKey, uniqueTags } from "@/shared/tags";

/**
 * Everything the user does is an op: shown at once, kept on the phone until the server has it, and safe to send
 * twice. `applyOp` shows what the server will answer, with the same tag rules (shared/rules.ts).
 */
export type Op =
  | { kind: "text"; id: string; text: string; tags: string[]; createdAt: number }
  | { kind: "voice"; id: string; rec: string; tags: string[]; createdAt: number; mime: string; data: ArrayBuffer }
  | { kind: "update"; id: string; text?: string; /** The text the edit was made on. */ base?: string; tags?: string[]; links?: string[] }
  | { kind: "split"; id: string; pieces: { id: string; text: string }[] }
  | { kind: "remove"; id: string }
  | { kind: "restore"; note: Note }
  | { kind: "retry"; id: string; rec: string }
  | { kind: "rules"; rules: Rules }
  | { kind: "person"; tag: string; patch: PersonPatch; at: number }
  | { kind: "forget"; tag: string };

/** The note an op is about; null when it is about a person. */
export const noteOf = (op: Op): string | null => (op.kind === "restore" ? op.note.id : "id" in op ? op.id : null);

export interface World { notes: Note[]; people: Person[]; rules: Rules }

/** Every tag in use, with the other names people go by. */
export function knownTags({ notes, people }: Pick<World, "notes" | "people">): Known[] {
  const also = new Map(people.map((p) => [tagKey(p.tag), p.also]));
  return uniqueTags([...notes.flatMap((n) => n.tags), ...people.map((p) => p.tag)]).map((tag) => (also.get(tagKey(tag))?.length ? { tag, also: also.get(tagKey(tag))! } : tag));
}

const byNewest = (notes: Note[]) => notes.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
/** A link goes both ways, so changing one note's links changes the others' too. */
function withLinks(notes: readonly Note[], id: string, links: readonly string[]): Note[] {
  const there = new Set(notes.map((n) => n.id));
  const mine = [...new Set(links)].filter((l) => l !== id && there.has(l));
  return notes.map((n) => {
    if (n.id === id) return { ...n, links: mine };
    const linked = n.links.includes(id);
    return mine.includes(n.id) === linked ? n : { ...n, links: linked ? n.links.filter((l) => l !== id) : [...n.links, id] };
  });
}

export function applyOp(world: World, op: Op): World {
  if (op.kind === "rules") return { ...world, rules: op.rules };
  if (op.kind === "forget") return { ...world, people: world.people.filter((p) => tagKey(p.tag) !== tagKey(op.tag)) };
  if (op.kind === "person") {
    const old = world.people.find((p) => tagKey(p.tag) === tagKey(op.tag));
    const next = { ...(old ?? newPerson(op.tag, op.at)), ...op.patch };
    return { ...world, people: old ? world.people.map((p) => (p === old ? next : p)) : [...world.people, next] };
  }
  return { ...world, notes: applyToNotes(world, op) };
}

function applyToNotes(world: World, op: Exclude<Op, { kind: "person" | "forget" | "rules" }>): Note[] {
  const { notes, rules } = world;
  const known = knownTags(world);
  const tagger = taggerFor(known, rules);
  const change = (id: string, f: (n: Note) => Note) => notes.map((n) => (n.id === id ? f(n) : n));
  const add = (n: Note) => (notes.some((x) => x.id === n.id) ? [...notes] : withLinks(byNewest([...notes, n]), n.id, n.links));
  const blank = { text: "", links: [], recordings: [] };
  switch (op.kind) {
    case "text": {
      const text = polish(op.text, known, rules);
      const n: Note = { ...blank, id: op.id, text, tags: uniqueTags([...op.tags, ...tagger(text)]), createdAt: op.createdAt, updatedAt: op.createdAt };
      return add({ ...n, links: autoLinks(n, notes, rules) });
    }
    case "voice": {
      const rec = { id: op.rec, status: "waiting" as const };
      if (!notes.some((n) => n.id === op.id)) return add({ ...blank, id: op.id, tags: op.tags, recordings: [rec], createdAt: op.createdAt, updatedAt: op.createdAt });
      return change(op.id, (n) => (n.recordings.some((x) => x.id === op.rec) ? n : { ...n, recordings: [...n.recordings, rec] }));
    }
    case "update": {
      const next = change(op.id, (n) => {
        const text = op.text === undefined ? n.text : mergeText(op.base ?? n.text, op.text, n.text);
        return { ...n, text, tags: op.tags ?? (text === n.text ? n.tags : retag(n.tags, n.text, text, tagger)) };
      });
      return op.links ? withLinks(next, op.id, op.links) : next;
    }
    case "split": {
      const n = notes.find((x) => x.id === op.id);
      if (!n) return [...notes];
      const tags = splitTags(n.tags, op.pieces.map((p) => p.text), tagger);
      const pieces = op.pieces.map((p, i): Note => ({ ...n, id: p.id, text: p.text, tags: tags[i], ...(i > 0 && { links: [], recordings: [] }), createdAt: n.createdAt - i }));
      const ids = new Set(pieces.map((p) => p.id));
      const all = byNewest([...notes.filter((x) => !ids.has(x.id)), ...pieces]);
      return withLinks(all, op.id, [...n.links, ...op.pieces.slice(1).map((p) => p.id)]);
    }
    case "remove": return withLinks(notes, op.id, []).filter((n) => n.id !== op.id);
    case "restore": return add(op.note);
    case "retry": return change(op.id, (n) => ({ ...n, recordings: n.recordings.map((x) => (x.id === op.rec ? { ...x, status: "waiting" } : x)) }));
  }
}
