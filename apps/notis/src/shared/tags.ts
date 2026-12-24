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

/** The tags a text calls for: those written in it, and those among `known` that it mentions by name. */
export function findTags(text: string, known: readonly string[]): string[] {
  const spelling = new Map(known.map((t) => [tagKey(t), t]));
  const written = [...text.matchAll(/(?<![\p{L}\p{N}_&/])[@#][\p{L}\p{N}_][\p{L}\p{N}_-]*/gu)].flatMap((m) => {
    const tag = parseTag(m[0]);
    return tag ? [spelling.get(tagKey(tag)) ?? tag] : [];
  });
  return uniqueTags([...written, ...known.filter((t) => mentions(text, tagName(t).replace(/-/g, " ")))]);
}

/**
 * The tags after the text changed. Only what the edit itself brought in or took out changes, so a tag that was
 * added by hand stays and one that was taken off by hand does not come back.
 */
export function retag(tags: readonly string[], before: string, after: string, known: readonly string[]): string[] {
  const old = new Set(findTags(before, known).map(tagKey));
  const now = findTags(after, known);
  const nowKeys = new Set(now.map(tagKey));
  return uniqueTags([...tags.filter((t) => !old.has(tagKey(t)) || nowKeys.has(tagKey(t))), ...now.filter((t) => !old.has(tagKey(t)))]);
}

/** How a Swedish name roughly sounds, so "Christofer", "Kristofer" and "Kristoffer" are the same. */
export function soundKey(name: string): string {
  return fold(name).normalize("NFD").replace(/(?<=[ec])\u0301/g, "").normalize("NFC")
    .replace(/ph/g, "f").replace(/th/g, "t").replace(/ck|ch|q|c(?=[aouåklrst]|$)/g, "k").replace(/[cz]/g, "s").replace(/x/g, "ks").replace(/w/g, "v").replace(/y/g, "i")
    .replace(/[^\p{L}]/gu, "").replace(/(.)\1+/gu, "$1").replace(/(?<=[aeiouåäö])h(?=[^aeiouåäö]|$)/g, "");
}

export interface NameGuess { heard: string; tag: string }
/** Capitalised words that sound like someone the user has a tag for but are spelled another way. */
export function guessNames(text: string, known: readonly string[]): NameGuess[] {
  const people = known.filter(isPerson);
  const spelled = new Set(people.map((t) => fold(tagName(t))));
  const bySound = new Map(people.map((t) => [soundKey(tagName(t)), t]));
  const out = new Map<string, NameGuess>();
  for (const [word] of text.matchAll(/(?<![\p{L}@#])\p{Lu}[\p{L}]{2,}/gu)) {
    const w = fold(word);
    if (spelled.has(w) || (w.endsWith("s") && spelled.has(w.slice(0, -1)))) continue;
    const tag = bySound.get(soundKey(word));
    if (tag) out.set(w, { heard: word, tag });
  }
  return [...out.values()];
}
/** The text with a misheard name spelled right. */
export const fixName = (text: string, { heard, tag }: NameGuess): string =>
  text.replace(new RegExp(`(?<![\\p{L}])${escape(heard)}(?![\\p{L}])`, "gu"), () => tagName(tag));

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
export function splitTags(tags: readonly string[], pieces: readonly string[], known: readonly string[]): string[][] {
  const all = uniqueTags([...tags, ...known]);
  const found = pieces.map((p) => findTags(p, all));
  const mentioned = new Set(found.flat().map(tagKey));
  const shared = tags.filter((t) => isPerson(t) || !mentioned.has(tagKey(t)));
  return found.map((f) => uniqueTags([...shared, ...f]));
}
