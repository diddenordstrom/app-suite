import type { Film } from "./films";

const ARTICLES = /^(the|a|an|den|det|de|en|ett)\s+/;

const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5" };

/** Small letters without accents, articles or punctuation, and Rocky III as Rocky 3. */
export function plain(s: string): string {
  const t = s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/g, "o").replace(/ð/g, "d").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return t.replace(ARTICLES, "").replace(/\b(ii|iii|iv|v)\b/g, (n) => ROMAN[n]);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The same but for a slip of the finger: one letter from five on, two from eight. Numbers have to be right. */
function close(said: string, name: string): boolean {
  if (said === name) return true;
  if (said.replace(/\D/g, "") !== name.replace(/\D/g, "")) return false;
  const slips = name.length >= 8 ? 2 : name.length >= 5 ? 1 : 0;
  return Math.abs(said.length - name.length) <= slips && distance(said, name) <= slips;
}

export function isFilm(said: string, film: Film): boolean {
  const s = plain(said);
  return s !== "" && [film.sv, film.en, ...(film.also ?? [])].some((n) => close(s, plain(n)));
}

/** A surname is enough. With a first name it has to be the right one: Tony Scott is not Ridley Scott. */
function isPerson(said: string, name: string): boolean {
  const s = said.replace(/ jr$/, ""), n = plain(name).replace(/ jr$/, "");
  if (close(s, n)) return true;
  const sw = s.split(" "), nw = n.split(" ");
  const last = close(sw[sw.length - 1], nw[nw.length - 1]);
  return last && (sw.length === 1 || (nw.length > 1 && close(sw[0], nw[0])));
}

/** One of them is enough, and several may be written: "Allers och Minkoff". */
export function isOneOf(said: string, names: string[]): boolean {
  const parts = [said, ...said.split(/,|&|\/|\+|\soch\s|\sand\s/i)].map(plain).filter(Boolean);
  return parts.some((p) => names.some((n) => isPerson(p, n)));
}
