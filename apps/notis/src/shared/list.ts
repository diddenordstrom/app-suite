import { plain } from "./markdown";

/**
 * A list is a note whose text is a Markdown checklist under an optional title. It is still plain text, so search,
 * tags, export and other programs read it with nothing special.
 */
export interface Item { text: string; done: boolean }
export interface List { title: string; items: Item[] }

const ITEM = /^\s*[-*] \[( |x|X)\] ?(.*)$/;

/** Null for a note that isn't a list, or that has other text after its items (that would be lost). */
export function parseList(text: string): List | null {
  const lines = text.split("\n");
  const first = lines.findIndex((l) => ITEM.test(l));
  if (first < 0) return null;
  const items: Item[] = [];
  for (const line of lines.slice(first)) {
    if (!line.trim()) continue;
    const m = ITEM.exec(line);
    if (!m) return null;
    items.push({ text: m[2].trim(), done: m[1] !== " " });
  }
  return { title: lines.slice(0, first).join("\n").trim(), items };
}

export const listText = ({ title, items }: List): string =>
  [...(title.trim() ? [title.trim()] : []), ...items.filter((i) => i.text.trim()).map((i) => `- [${i.done ? "x" : " "}] ${i.text.trim()}`)].join("\n");

const NAMED = /^\s*\p{L}*list[ae]n?(?!\p{L})/iu;
/** Text that says itself that it is a list: "Packlista: ...", "Inköpslista, ...". */
export const soundsLikeList = (text: string): boolean => NAMED.test(text) && !text.trim().includes("\n") && makeList(text).title !== "" && makeList(text).items.length > 1;

const upperFirst = (s: string) => s.charAt(0).toLocaleUpperCase("sv") + s.slice(1);

/**
 * Text made into a list. "Packlista: tält, kåsa och karta" has its title before the colon; several lines are one item
 * each under the first one; otherwise what is between the commas is the items. Tags stay with the title.
 */
export function makeList(text: string): List {
  const tags = [...text.matchAll(/(?<![\p{L}\p{N}_&/])[@#][\p{L}\p{N}_][\p{L}\p{N}_-]*/gu)].map((m) => m[0]);
  const bare = (s: string) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim().replace(/[.,;]$/, "").trim();
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) return { title: bare(lines[0]).replace(/:$/, ""), items: lines.slice(1).map((l) => ({ text: bare(l), done: false })) };
  let line = text.trim();
  for (const t of tags) line = line.replace(t, "");
  // Speech has no colon: "Packlista för fjällen, tält, kåsa" is named by what comes before the first comma.
  const colon = line.indexOf(":") > 0 ? line.indexOf(":") : NAMED.test(line) ? line.search(/[,.](?=\s)/) : -1;
  const title = colon > 0 ? line.slice(0, colon).trim() : "";
  const parts = line.slice(colon > 0 ? colon + 1 : 0).split(/[,;\n]|(?<=[.!?])\s+(?=\p{Lu})/u);
  // "och" joins the last two of a row of things, but is part of a single one ("salt och peppar").
  const last = parts.pop() ?? "";
  const items = [...parts, ...(parts.length || title ? last.split(/\s+(?:och|and)\s+/) : [last])].map(bare).map((s) => s.replace(/^(?:och|and)\s+/, "")).filter(Boolean);
  return { title: [title, ...tags].filter(Boolean).join(" "), items: items.map((t) => ({ text: upperFirst(t), done: false })) };
}

/** A note's text in one line: a list's name, a heading or the first line, without the tags written last. */
export function lineOf(text: string): string {
  const first = plain(parseList(text)?.title || text).split("\n")[0] ?? "";
  return first.replace(/(?:\s+[@#][\p{L}\p{N}_-]+)+$/u, "").replace(/@(?=\p{L})/gu, "");
}
