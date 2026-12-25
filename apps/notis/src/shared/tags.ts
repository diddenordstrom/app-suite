/**
 * Tags are the only way notes are sorted: "@" for a person, "#" for everything else. A tag is written in the text,
 * added by hand, or found because the text mentions one the user already has ("Karin" when @Karin exists).
 */
import { MAX_TAG } from "./api";
import { partsOf } from "./names";

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("sv");
/** Two spellings of the same tag have the same key. */
export const tagKey = (tag: string): string => fold(tag);
export const isPerson = (tag: string): boolean => tag.startsWith("@");
export const tagName = (tag: string): string => tag.slice(1);

/** What someone typed as a tag, made into one; null when nothing usable is left. Without a sign it is a topic. */
export function parseTag(input: string): string | null {
  const s = input.normalize("NFC").trim();
  const sign = s.startsWith("@") ? "@" : "#";
  const name = s.replace(/^[@#]+/, "").replace(/[^\p{L}\p{N}_ -]/gu, "").replace(/\s+/g, " ").trim().slice(0, MAX_TAG).trim();
  if (!/[\p{L}\p{N}]/u.test(name)) return null;
  return sign === "@" ? `@${name}` : `#${fold(name).replace(/ /g, "-")}`;
}

/** First spelling wins; one entry per key. */
export function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const t of tags) if (!seen.has(tagKey(t))) seen.set(tagKey(t), t);
  return [...seen.values()];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * What makes "pappa" someone else's: "hans", "din", a name ("Lisas") or a person ("grannens") just before it. A few
 * words only look like that, as in "hos pappa" and "medans pappa".
 */
const OWNER = new RegExp([
  String.raw`(?<![\p{L}\p{N}])(?!(?:[Hh]os|[Tt]ills|[Aa]lls|[Aa]nnars|[Dd]ags|[Mm]edans|\p{L}*stans)\s)`,
  String.raw`(?:[Hh]ans|[Hh]ennes|[Dd]eras|[Ss]ina?|[Dd]ina?|[Ee]ra?|[Ee]ns|[Vv]ars|[Hh]is|[Hh]er|[Tt]heir|[Yy]our|\p{Lu}\p{L}*[sxz]|\p{L}+['’]s|\p{L}{2,}(?:ens|ets|ans|nas))`,
  String.raw`\s+(?:(?:gamla|nya|förra|blivande|egna|stora|lilla|old|new)\s+)?$`,
].join(""), "u");

function mentions(text: string, name: string, person: boolean): boolean {
  // A Swedish genitive counts too: "Karins".
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_@#-])${escape(name)}s?(?![\\p{L}\\p{N}_-])`, "giu"))) {
    // Only a word can be someone else's. With a capital it is a name, and "Lars Karin" is two people.
    if (!person || !/^\p{Ll}/u.test(m[0]) || !OWNER.test(text.slice(Math.max(0, m.index - 60), m.index))) return true;
  }
  return false;
}

/** What looks like a tag: not in an address or a package name ("a@b.se", "@types/node"). */
const TAG = /(?<![\p{L}\p{N}_&/])[@#][\p{L}\p{N}_][\p{L}\p{N}_-]*(?![\p{L}\p{N}_-]|\/\p{L})/u;
/** A person written with a last name: "@Bo Holm". The second word needs its capital. */
const FULL = /(?<![\p{L}\p{N}_&/])@\p{Lu}[\p{L}-]* \p{Lu}\p{Ll}[\p{L}-]*(?![\p{L}\p{N}_-])/u;
/** "#12" is a number and "#1f1b26" a colour. */
const isTag = (s: string) => !/^#(?:\d+|[\da-f]{6}|[\da-f]{8}|(?=.*\d)[\da-f]{3,4})$/i.test(s);
/** Markdown's code says nothing about where a note belongs. */
const withoutCode = (text: string) => text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, " ");

/** A tag the user has, with other names that mean the same person ("Kalle" for @Karl). */
export type Known = string | { tag: string; also: readonly string[]; /** Not one of the family that has the same last name. */ outside?: boolean };
export const tagOf = (k: Known) => (typeof k === "string" ? k : k.tag);
const namesOf = (k: Known) => [tagName(tagOf(k)).replace(/-/g, " "), ...(typeof k === "string" ? [] : k.also)];

/** Whether a first name alone is in the text, and not as part of another full name: "Sven Nilsson" is not Sven Andersson. */
function firstNamed(text: string, first: string, last: string | null): boolean {
  const alone = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_@#-])${escape(first)}(?= (\\p{L}[\\p{L}-]+))`, "giu"), (it, next: string) =>
    (/^\p{Lu}/u.test(next) && (!last || ![fold(last), `${fold(last)}s`].includes(fold(next))) ? " " : it));
  return mentions(alone, first, true);
}

/** Whether the family is in the text ("hos Anderssons", "familjen Andersson") and not only someone in it ("med Nils Andersson"). */
const familyNamed = (text: string, last: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{N}_@#-])(?<!\\p{Ll}[,;]? \\p{Lu}[\\p{L}-]+ )${escape(last)}s?(?![\\p{L}\\p{N}_-])`, "u").test(text);

interface Called { tag: string; /** Names given by the user: the tag and "also called". */ names: string[]; first: string | null; last: string | null; family: string | null }
/** Who goes by what. A first name that several share is nobody's; one the user has given to someone is theirs. */
function calledBy(known: readonly Known[]) {
  const all = known.map((k): Called => {
    const parts = isPerson(tagOf(k)) ? partsOf(tagName(tagOf(k))) : { first: null, last: null };
    return { tag: tagOf(k), names: namesOf(k), ...parts, family: typeof k !== "string" && k.outside ? null : parts.last };
  });
  const given = new Set(all.filter((c) => isPerson(c.tag)).flatMap((c) => c.names.map(fold)));
  const first = new Map<string, Called[]>();
  for (const c of all) if (c.first && !given.has(fold(c.first))) first.set(fold(c.first), [...(first.get(fold(c.first)) ?? []), c]);
  const families = new Map(all.flatMap((c): [string, string][] => (c.family ? [[fold(c.family), c.family]] : [])));
  return { all, first, families };
}

/** The text without the full names of those the user knows. */
const withoutNames = (text: string, all: readonly Called[]): string =>
  all.filter((c) => c.last).reduce((x, c) => x.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(tagName(c.tag))}s?(?![\\p{L}\\p{N}])`, "giu"), " "), text);

/** The tags a text calls for: those written in it, and those among `known` that it mentions by name. */
export function findTags(text: string, known: readonly Known[]): string[] {
  const { all, first, families } = calledBy(known);
  let said = withoutCode(text);
  const written: string[] = [];
  // "@Eva Andersson" with its space first, or it would be read as "@Eva".
  for (const c of all) {
    if (!c.tag.includes(" ")) continue;
    said = said.replace(new RegExp(`(?<![\\p{L}\\p{N}_&/])${escape(c.tag)}(?![\\p{L}\\p{N}_-])`, "giu"), () => { written.push(c.tag); return " "; });
  }
  // "@Kalle" is @Karl too, when that is one of his names.
  const spelling = new Map<string, string | null>([...families.values()].map((l) => [tagKey(`@${l}`), `@${l}`]));
  // Two called Eva: which one is a question (sharedNames), not a third person.
  for (const [name, who] of first) spelling.set(`@${name}`, who.length === 1 ? who[0].tag : null);
  for (const c of all) for (const n of c.names.slice(1)) if (!families.has(fold(n))) spelling.set(tagKey(`@${n}`), c.tag);
  for (const c of all) spelling.set(tagKey(c.tag), c.tag);
  // "@Bo Holm", written the first time, is one person and not "@Bo", unless he is @Bo already.
  const givenTag = new Set(all.flatMap((c) => c.names.map((n) => tagKey(`@${n}`))));
  said = said.replace(new RegExp(FULL, "gu"), (it) => {
    const [one, ...rest] = it.split(" ");
    if (givenTag.has(tagKey(one))) return it;
    written.push([one, ...rest].join(" "));
    return " ";
  });
  for (const m of said.matchAll(new RegExp(TAG, "gu"))) {
    const tag = isTag(m[0]) ? parseTag(m[0]) : null;
    if (tag) written.push(...[spelling.has(tagKey(tag)) ? spelling.get(tagKey(tag))! : tag].filter(Boolean));
  }
  const named = all.filter((c) => {
    // A family's own tag is found as the family is, below.
    const names = c.names.filter((n) => !(isPerson(c.tag) && families.has(fold(n))));
    return names.some((n) => mentions(said, n, isPerson(c.tag))) || (c.first !== null && first.get(fold(c.first))?.length === 1 && firstNamed(said, c.first, c.last));
  }).map((c) => c.tag);
  // "Sven Andersson ringde" is about Sven, not the family.
  const without = withoutNames(said, all);
  return uniqueTags([...written, ...named, ...[...families.values()].filter((l) => familyNamed(without, l)).map((l) => spelling.get(tagKey(`@${l}`)) ?? `@${l}`)]);
}

/** Those a text may mean by a first name that several share, for the user to choose from. */
export function sharedNames(text: string, known: readonly Known[]): string[] {
  const { all, first } = calledBy(known);
  const said = withoutNames(withoutCode(text).replace(/@(?=\p{L})/gu, ""), all);
  return [...first.values()].filter((who) => who.length > 1).flatMap((who) => who.filter((c) => firstNamed(said, c.first!, c.last)).map((c) => c.tag));
}

/** The tags a text gets by itself, by the user's rules (rules.ts). */
export type Tagger = (text: string) => string[];

/**
 * The tags after the text changed. Only what the edit itself brought in or took out changes, so a tag that was
 * added by hand stays and one that was taken off by hand does not come back.
 */
export function retag(tags: readonly string[], before: string, after: string, tagger: Tagger): string[] {
  const old = new Set(tagger(before).map(tagKey));
  const now = tagger(after);
  const nowKeys = new Set(now.map(tagKey));
  return uniqueTags([...tags.filter((t) => !old.has(tagKey(t)) || nowKeys.has(tagKey(t))), ...now.filter((t) => !old.has(tagKey(t)))]);
}

/** How a Swedish name roughly sounds, so "Christofer", "Kristofer" and "Kristoffer" are the same. */
export function soundKey(name: string): string {
  return fold(name).normalize("NFD").replace(/(?<=[ec])\u0301/g, "").normalize("NFC")
    .replace(/ph/g, "f").replace(/th/g, "t").replace(/ck|ch|q|c(?=[aouåklrst]|$)/g, "k").replace(/[cz]/g, "s").replace(/x/g, "ks").replace(/w/g, "v").replace(/y/g, "i")
    .replace(/[^\p{L}]/gu, "").replace(/(.)\1+/gu, "$1").replace(/(?<=[aeiouåäö])h(?=[^aeiouåäö]|$)/g, "");
}

export interface NameGuess { heard: string; /** The spelling to use. */ name: string }
/** Capitalised words that sound like someone the user has a tag for (or one of their other names) but are spelled another way. */
export function guessNames(text: string, known: readonly Known[]): NameGuess[] {
  const names = known.filter((k) => isPerson(tagOf(k))).flatMap((k) => [...namesOf(k), ...Object.values(partsOf(tagName(tagOf(k)))).filter((n) => n !== null)]);
  const spelled = new Set(names.map(fold));
  const bySound = new Map(names.map((n) => [soundKey(n), n]));
  const out = new Map<string, NameGuess>();
  for (const [word] of text.matchAll(/(?<![\p{L}@#])\p{Lu}[\p{L}]{2,}/gu)) {
    const w = fold(word);
    if (spelled.has(w) || (w.endsWith("s") && spelled.has(w.slice(0, -1)))) continue;
    const name = bySound.get(soundKey(word));
    if (name) out.set(w, { heard: word, name });
  }
  return [...out.values()];
}
/** The text with a misheard name spelled right. */
export const fixName = (text: string, { heard, name }: NameGuess): string =>
  text.replace(new RegExp(`(?<![\\p{L}])${escape(heard)}(?![\\p{L}])`, "gu"), () => name);

/** One piece per sentence; the user joins those that belong together. Tags written last belong to the sentence before. */
export function splitSentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?…])\s+(?=[\p{Lu}"”@#])|\n+/u).map((s) => s.trim()).filter(Boolean);
  return parts.reduce<string[]>((out, p) => {
    const onlyTags = /^([@#][\p{L}\p{N}_-]+[\s.,]*)+$/u.test(p);
    return onlyTags && out.length ? [...out.slice(0, -1), `${out.at(-1)} ${p}`] : [...out, p];
  }, []);
}

/**
 * Tags for each piece of a note that is split: people follow along to every piece, and so does a topic no piece
 * mentions. A topic that some piece mentions goes only there.
 */
export function splitTags(tags: readonly string[], pieces: readonly string[], tagger: Tagger): string[][] {
  const found = pieces.map((p) => uniqueTags([...findTags(p, tags), ...tagger(p)]));
  const mentioned = new Set(found.flat().map(tagKey));
  const shared = tags.filter((t) => isPerson(t) || !mentioned.has(tagKey(t)));
  return found.map((f) => uniqueTags([...shared, ...f]));
}

/** The text cut at its tags, so they can be shown in their colour. */
export function markTags(text: string): { text: string; tag: boolean }[] {
  return text.split(new RegExp(`(${FULL.source}|${TAG.source})`, "u")).filter(Boolean).map((t) => ({ text: t, tag: /^[@#]/.test(t) && TAG.test(t) && isTag(t) }));
}
/** The tags that can't already be read in the text. */
export function tagsNotIn(text: string, tags: readonly string[]): string[] {
  const written = new Set(markTags(text).filter((p) => p.tag).map((p) => tagKey(p.text)));
  return tags.filter((t) => !written.has(tagKey(t)));
}

/** A tag written in a text, exchanged for another. One with a space can't be written, so there the text stays. */
export function renameInText(text: string, from: string, to: string): string {
  if (/\s/.test(to)) return text;
  return text.replace(new RegExp(TAG, "gu"), (t) => (isTag(t) && tagKey(parseTag(t) ?? "") === tagKey(from) ? to : t));
}
/** A tag that is no longer one: where it is written, its sign goes and the word stays. */
export function dropInText(text: string, tag: string): string {
  if (tag.includes(" ")) return text.replace(new RegExp(`(?<![\\p{L}\\p{N}_&/])${escape(tag)}(?![\\p{L}\\p{N}_-])`, "giu"), (t) => t.slice(1));
  return text.replace(new RegExp(TAG, "gu"), (t) => (isTag(t) && tagKey(parseTag(t) ?? "") === tagKey(tag) ? t.slice(1) : t));
}
export const renameIn = (tags: readonly string[], from: string, to: string): string[] => uniqueTags(tags.map((t) => (tagKey(t) === tagKey(from) ? to : t)));

/** Tags together with what is known about the people among them. */
export function withNames(tags: readonly string[], people: readonly { tag: string; also: readonly string[]; outside: boolean }[]): Known[] {
  const about = new Map(people.map((p) => [tagKey(p.tag), p]));
  return uniqueTags(tags).map((tag) => { const p = about.get(tagKey(tag)); return p && (p.also.length || p.outside) ? { tag, also: p.also, outside: p.outside } : tag; });
}
