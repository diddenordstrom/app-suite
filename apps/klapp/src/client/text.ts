import { locale } from "./i18n";

/** "Anna, Per och Kalle". */
export const names = (list: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(list);
/** "24 december", held together so that it never breaks over two lines. */
export const dayText = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)).replaceAll(" ", "\u00a0");
export const kronor = (n: number) => `${new Intl.NumberFormat(locale).format(n)}\u00a0kr`;

/** A price as it is written: a number alone means kronor. */
export function priceText(raw: string): string | null {
  const s = raw.trim();
  return !s ? null : /^\d+$/.test(s) ? `${s} kr` : s;
}
export const together = (s: string) => s.replaceAll(" ", "\u00a0");

/** Whole kronor, null when nothing is written, and undefined when it isn't a sum. */
export function sum(raw: string, max: number): number | null | undefined {
  const s = raw.replace(/\s|kr\.?$/gi, "");
  if (!s) return null;
  const n = /^\d+$/.test(s) ? Number(s) : NaN;
  return n >= 1 && n <= max ? n : undefined;
}

export type Part = { text: string; href?: string };
/** A wish with its web addresses made into links that say where they go. */
export function wishParts(wish: string): Part[] {
  const out: Part[] = [];
  let at = 0;
  for (const m of wish.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    const raw = m[0].replace(/[.,;:!?)]+$/, "");
    let host: string;
    try { host = new URL(raw).hostname.replace(/^www\./, ""); } catch { continue; }
    if (m.index > at) out.push({ text: wish.slice(at, m.index) });
    out.push({ text: host, href: raw });
    at = m.index + raw.length;
  }
  if (at < wish.length) out.push({ text: wish.slice(at) });
  return out;
}
