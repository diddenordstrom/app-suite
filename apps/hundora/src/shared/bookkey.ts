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
