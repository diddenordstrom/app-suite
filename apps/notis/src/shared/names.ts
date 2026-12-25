/**
 * What people are called. "@Eva Andersson" is Eva as long as she is the only one, and her last name is a family:
 * "hos Anderssons" is about everyone in it, so it gets one tag, @Andersson, that shows on each of their pages.
 */
const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("sv");
/** "Farbror Bo" is Bo, and not one of the Bos. */
const TITLES = new Set("farbror faster moster morbror mormor morfar farmor farfar mamma pappa tant onkel kusin svärmor svärfar svägerska svåger gudmor gudfar granne grannen doktor dr lärare lilla stora gamla aunt uncle grandma grandpa cousin".split(" "));

export interface Name { first: string | null; last: string | null }
/** The parts of a person's name that stand for them by themselves. Only a capital makes a last name: "Micke jobbet" has none. */
export function partsOf(name: string): Name {
  const words = name.split(" ");
  if (words.length < 2) return { first: null, last: null };
  const end = words.at(-1)!;
  if (TITLES.has(fold(words[0]))) return { first: words.length === 2 ? end : words[1], last: words.length > 2 && /^\p{Lu}/u.test(end) ? end : null };
  return { first: words[0], last: /^\p{Lu}\p{L}/u.test(end) ? end : null };
}
