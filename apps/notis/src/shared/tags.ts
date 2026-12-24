/**
 * Tags are the only way notes are sorted: "@" for a person, "#" for everything else. A tag is written in the text,
 * added by hand, or found because the text mentions one the user already has ("Karin" when @Karin exists).
 */
import { MAX_TAG } from "./api";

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
const mentions = (text: string, name: string) =>
  // A Swedish genitive counts too: "Karins".
  new RegExp(`(?<![\\p{L}\\p{N}_@#-])${escape(name)}s?(?![\\p{L}\\p{N}_-])`, "iu").test(text);

/** What looks like a tag: not in an address or a package name ("a@b.se", "@types/node"). */
const TAG = /(?<![\p{L}\p{N}_&/])[@#][\p{L}\p{N}_][\p{L}\p{N}_-]*(?![\p{L}\p{N}_-]|\/\p{L})/u;
/** "#12" is a number and "#1f1b26" a colour. */
const isTag = (s: string) => !/^#(?:\d+|[\da-f]{6}|[\da-f]{8}|(?=.*\d)[\da-f]{3,4})$/i.test(s);
/** Markdown's code says nothing about where a note belongs. */
const withoutCode = (text: string) => text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, " ");

/** A tag the user has, with other names that mean the same person ("Kalle" for @Karl). */
export type Known = string | { tag: string; also: readonly string[] };
export const tagOf = (k: Known) => (typeof k === "string" ? k : k.tag);
const namesOf = (k: Known) => [tagName(tagOf(k)).replace(/-/g, " "), ...(typeof k === "string" ? [] : k.also)];

/** The tags a text calls for: those written in it, and those among `known` that it mentions by name. */
export function findTags(text: string, known: readonly Known[]): string[] {
  // "@Kalle" is @Karl too, when that is one of his names.
  const spelling = new Map(known.flatMap((k) => [...namesOf(k).slice(1).map((n): [string, string] => [tagKey(`@${n}`), tagOf(k)]), [tagKey(tagOf(k)), tagOf(k)]]));
  const said = withoutCode(text);
  const written = [...said.matchAll(new RegExp(TAG, "gu"))].flatMap((m) => {
    const tag = isTag(m[0]) ? parseTag(m[0]) : null;
    return tag ? [spelling.get(tagKey(tag)) ?? tag] : [];
  });
  return uniqueTags([...written, ...known.filter((k) => namesOf(k).some((n) => mentions(said, n))).map(tagOf)]);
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
  const names = known.filter((k) => isPerson(tagOf(k))).flatMap(namesOf);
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
  return text.split(new RegExp(`(${TAG.source})`, "u")).filter(Boolean).map((t) => ({ text: t, tag: TAG.test(t) && /^[@#]/.test(t) && isTag(t) }));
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
export const renameIn = (tags: readonly string[], from: string, to: string): string[] => uniqueTags(tags.map((t) => (tagKey(t) === tagKey(from) ? to : t)));
