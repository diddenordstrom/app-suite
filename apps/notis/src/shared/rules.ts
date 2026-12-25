import { type Note, type Rules, TELL } from "./api";
import { listText, makeList, parseList, soundsLikeList } from "./list";
import { SUBJECTS } from "./subjects";
import { findTags, fixName, guessNames, isPerson, renameIn, sharedNames, type Known, tagKey, tagName, tagOf, type Tagger, uniqueTags } from "./tags";

/**
 * How notes are tagged and linked: the user's rules, run the same on the phone and on the server. Everything they
 * do can be seen on the note and undone there, and nothing here is a language model.
 */

export const DEFAULT_RULES: Rules = { ask: true, lists: true, names: "suggest", people: "auto", topics: "suggest", links: "auto", own: [], todo: null, projects: [] };

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("sv");
/** Whether a text has a word (or phrase). One ending in * matches its beginning: "däck*" is also "däcken". */
function has(text: string, word: string): boolean {
  const open = word.endsWith("*");
  const w = fold(open ? word.slice(0, -1) : word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!w && new RegExp(`(?<![\\p{L}\\p{N}])${w}${open ? "" : "(?![\\p{L}\\p{N}])"}`, "u").test(fold(text));
}
/** The user's own rules that a text meets. */
const met = (text: string, rules: Rules) => rules.own.filter((r) => r.words.some((w) => has(text, w)));

/** The user's own rules without a tag that is gone; one that then does nothing goes too. */
export const rulesWithout = (rules: Rules, tag: string): Rules => ({
  ...rules, own: rules.own.map((r) => ({ ...r, tags: r.tags.filter((t) => tagKey(t) !== tagKey(tag)) })).filter((r) => r.tags.length || r.linkTo),
  projects: rules.projects.filter((p) => tagKey(p.tag) !== tagKey(tag)),
});
/** A tag's new name, in the user's own rules and projects. Two projects that become one keep the list of the one that was there. */
export function rulesRenamed(rules: Rules, from: string, to: string): Rules {
  const there = rules.projects.some((p) => tagKey(p.tag) === tagKey(to) && tagKey(from) !== tagKey(to));
  return {
    ...rules, own: rules.own.map((r) => ({ ...r, tags: renameIn(r.tags, from, to) })),
    projects: rules.projects.flatMap((p) => (tagKey(p.tag) !== tagKey(from) ? [p] : there ? [] : [{ ...p, tag: to }])),
  };
}

const modeOf = (k: Known, rules: Rules) => (isPerson(tagOf(k)) ? rules.people : rules.topics);

/** The tags a text gets by itself. Those written in it always count. */
export const taggerFor = (known: readonly Known[], rules: Rules): Tagger => {
  const auto = known.filter((k) => modeOf(k, rules) === "auto");
  const spelling = new Map(known.map((k) => [tagKey(tagOf(k)), tagOf(k)]));
  return (text) => uniqueTags([...findTags(text, auto).map((t) => spelling.get(tagKey(t)) ?? t), ...met(text, rules).flatMap((r) => r.tags)]);
};

/**
 * Names nobody has a tag for yet: capitalised inside a sentence, and not after a word that comes before places
 * ("i Umeå", "flyttar till Umeå"). A guess, so it is only ever offered.
 */
function newNames(text: string, known: readonly Known[]): string[] {
  const taken = new Set(findTags(text, known).map(tagKey));
  return [...text.matchAll(/(?<=\p{Ll}+,? )(?<!(?<!\p{L})(?:i|på|från|via|över|(?:flytt|åk|res|kör|flyg|gå|drar)\p{L}* till) )\p{Lu}\p{Ll}{2,}(?: \p{Lu}\p{Ll}{2,})?(?!\p{L})/gu)].map((m) => `@${m[0]}`).filter((t) => !taken.has(tagKey(t)) && !(t.endsWith("s") && taken.has(tagKey(t.slice(0, -1))))).slice(0, 2);
}

/** Tags to offer: what the text mentions but the rules don't set, then what usually goes with the tags it has, then everyday subjects (subjects.ts) and names that are new. */
export function suggestTags(text: string, tags: readonly string[], known: readonly Known[], notes: readonly Note[], rules: Rules, max = 6): string[] {
  // Everything comes up somewhere in a long document; what it is about is said at the start.
  const start = text.slice(0, 1000);
  const taken = new Set(tags.map(tagKey));
  const free = (t: string) => !taken.has(tagKey(t));
  const mentioned = findTags(text, known.filter((k) => modeOf(k, rules) === "suggest")).filter(free);
  // Two called Sven: the user knows which.
  const which = rules.people === "off" ? [] : sharedNames(text, known).filter(free);
  const together = new Map<string, { tag: string; n: number }>();
  for (const n of notes) {
    if (!n.tags.some((t) => taken.has(tagKey(t)))) continue;
    for (const t of n.tags.filter((x) => free(x) && !isPerson(x) && tagKey(x) !== TELL)) { const c = together.get(tagKey(t)) ?? { tag: t, n: 0 }; c.n++; together.set(tagKey(t), c); }
  }
  // Once is chance.
  const usual = [...together.values()].filter((c) => c.n > 1).sort((a, b) => b.n - a.n).map((c) => c.tag);
  const spelling = new Map(known.map((k) => [tagKey(tagOf(k)), tagOf(k)]));
  const everyday = rules.topics === "off" ? [] : Object.entries(SUBJECTS).filter(([, ws]) => ws.some((w) => has(start, w))).map(([t]) => spelling.get(tagKey(t)) ?? t).filter(free);
  return uniqueTags([...mentioned, ...which, ...usual, ...everyday, ...(rules.people === "off" ? [] : newNames(start, known).filter(free))]).slice(0, max);
}

/** A word without its Swedish ending, near enough: "båten", "båtar" and "båt" are one. */
const ENDING = /(?<=.{3})(?:arna|erna|orna|ande|aren|are|ade|en|et|ar|er|or|na|ns|a|e|s|n|t)$/u;
const stem = (w: string) => w.replace(ENDING, "").replace(ENDING, "");
const tokens = (text: string) => new Set((fold(text).match(/(?<![@#\p{L}\p{N}])\p{L}{4,}/gu) ?? []).map(stem).filter((w) => w.length >= 3));

/** Kept between calls: a heap of long documents is slow to read through at every tap. */
const seen = new Map<string, Set<string>>();
function words(text: string): Set<string> {
  let w = seen.get(text);
  if (!w) { if (seen.size > 5000) seen.clear(); seen.set(text, (w = tokens(text))); }
  return w;
}

export interface Related { note: Note; strong: boolean }
/**
 * Other notes about the same thing: they share words that few notes have, and tags. Two shared words and a tag, or
 * three words, is strong enough to link without asking.
 */
export function related(note: Pick<Note, "id" | "text" | "tags" | "links">, notes: readonly Note[], max = 4): Related[] {
  const all = notes.filter((n) => n.text);
  const sets = new Map(all.map((n) => [n.id, words(n.text)]));
  const count = new Map<string, number>();
  for (const s of sets.values()) for (const w of s) count.set(w, (count.get(w) ?? 0) + 1);
  // The user's people are tags already, so their names say nothing more as words.
  const names = new Set(all.flatMap((n) => n.tags).filter(isPerson).flatMap((t) => [...words(tagName(t))]));
  const common = Math.max(4, all.length * 0.04);
  const mine = [...words(note.text)].filter((w) => !names.has(w) && (count.get(w) ?? 0) <= common);
  // Two things to tell need not have anything to do with each other.
  const tags = new Set(note.tags.map(tagKey).filter((x) => x !== TELL));
  return all.flatMap((n) => {
    if (n.id === note.id || note.links.includes(n.id)) return [];
    const shared = mine.filter((w) => sets.get(n.id)!.has(w)).length;
    const tag = n.tags.some((t) => tags.has(tagKey(t)));
    if (!(shared >= 2 || (shared === 1 && tag))) return [];
    return [{ note: n, strong: shared >= 3 || (shared === 2 && tag), score: shared + (tag ? 0.5 : 0) }];
  }).sort((a, b) => b.score - a.score || b.note.createdAt - a.note.createdAt).slice(0, max).map(({ note: n, strong }) => ({ note: n, strong }));
}

/** The links a note gets by itself: from the user's own rules, and to those clearly about the same thing. */
export function autoLinks(note: Pick<Note, "id" | "text" | "tags" | "links">, notes: readonly Note[], rules: Rules): string[] {
  const there = new Set(notes.map((n) => n.id));
  const own = met(note.text, rules).flatMap((r) => (r.linkTo && r.linkTo !== note.id && there.has(r.linkTo) ? [r.linkTo] : []));
  const strong = rules.links === "auto" ? related(note, notes).filter((r) => r.strong).map((r) => r.note.id) : [];
  return [...new Set([...own, ...strong])].filter((id) => !note.links.includes(id));
}

/** New text (spoken or sent by an assistant) as the rules want it: names spelled right, lists made into lists. */
export function polish(text: string, known: readonly Known[], rules: Rules): string {
  const named = rules.names === "auto" ? guessNames(text, known).reduce(fixName, text) : text;
  return rules.lists && soundsLikeList(named) ? listText(makeList(named)) : named;
}

/** What was said, added to what the note already has; on a list it becomes rows. */
export function addText(text: string, heard: string): string {
  if (!text.trim() || !heard) return heard || text;
  const list = parseList(text);
  return list ? listText({ ...list, items: [...list.items, ...makeList(heard).items] }) : `${text.trimEnd()}\n${heard}`;
}

/**
 * A text edited in one place while something was added to it in another (a memo written down, a line from an
 * assistant): both are kept. Anything else, the edit wins.
 */
export function mergeText(base: string, mine: string, theirs: string): string {
  const m = mine.trimEnd();
  if (m === base.trimEnd()) return theirs;
  if (theirs === base || theirs === m) return mine;
  if (theirs.startsWith(m) && m.startsWith(base)) return theirs;
  if (theirs.startsWith(base)) { const added = theirs.slice(base.length).trim(); return m ? `${m}\n${added}` : added; }
  return mine;
}
