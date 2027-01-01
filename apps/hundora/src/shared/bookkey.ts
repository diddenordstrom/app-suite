/** Telling whether two records are the same book: catalogues write titles and names in different ways. */

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The title before the subtitle and without notes on the edition: "Aniara : en revy om …" → "Aniara". */
export const mainTitle = (title: string) => title.split(/\s+[:=/]\s+|:\s+/)[0].replace(/(\S)\s*\([^)]*\)\s*$/, "$1").replace(/[\s.,/:]+$/, "").trim();

/** "Söderberg, Hjalmar, 1869-1941" → "Hjalmar Söderberg". */
export function personName(creator: string): string {
  const [last, first] = creator.split(",").map((p) => p.trim());
  return first && !/\d{3}/.test(first) ? `${first} ${last}` : last;
}

export const bookKey = (title: string, author: string) => `${plain(mainTitle(title))}|${plain(author).split(" ").at(-1) ?? ""}`;
export const words = (s: string) => plain(s).split(" ").filter(Boolean);

/** What somebody typed or pasted, when it has the shape of an ISBN: its digits, right or not. */
export function isbnLike(s: string): string | null {
  const n = s.trim().replace(/^isbn(?:-1[03])?:?\s*/i, "").replace(/[\s\u2010-\u2015-]+/g, "").toUpperCase();
  return /^(\d{9}[\dX]|97[89]\d{10})$/.test(n) ? n : null;
}
/** An ISBN as thirteen digits, so that both kinds can be told to be the same. Null when the last digit says that one is wrong. */
export function isbn13(s: string): string | null {
  const n = isbnLike(s);
  if (!n) return null;
  const sum = (digits: string) => [...digits].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  if (n.length === 13) return sum(n) % 10 === 0 ? n : null;
  if ([...n].reduce((a, d, i) => a + (d === "X" ? 10 : Number(d)) * (10 - i), 0) % 11 !== 0) return null;
  const body = `978${n.slice(0, 9)}`;
  return `${body}${(10 - (sum(body) % 10)) % 10}`;
}
