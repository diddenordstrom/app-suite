/** Notes are Markdown. These help writing it, and read it as plain words where there is only room for a line. */

/** The words without their marks, for the heap, links and suggestions. */
export function plain(text: string): string {
  return text
    .replace(/^```.*$/gm, "")
    .replace(/^[ \t]*\|?[ \t:|-]*-{3,}[ \t:|-]*\|?[ \t]*$/gm, "")
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row: string) => row.split("|").map((c) => c.trim()).filter(Boolean).join(", "))
    .replace(/^(\s*)(?:#{1,6}\s+|>\s?)/gm, "$1")
    .replace(/^[ \t]*[-*+] (?:\[[ xX]\] )?/gm, "• ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\p{L}\p{N}*])/gu, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** A first line that is a heading, and what follows it. */
export function heading(text: string): { title: string; rest: string } | null {
  const m = /^\s*#{1,6}\s+(.+)(?:\n|$)/.exec(text);
  return m && { title: plain(m[1]), rest: text.slice(m[0].length) };
}

export interface Edit { text: string; start: number; end: number }

/** Marks what is selected ("**fet**"), or takes the marks off again. */
export function toggleWrap(text: string, start: number, end: number, mark: string): Edit {
  const n = mark.length;
  const picked = text.slice(start, end);
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) return { text: text.slice(0, start - n) + picked + text.slice(end + n), start: start - n, end: end - n };
  if (picked.length > 2 * n && picked.startsWith(mark) && picked.endsWith(mark)) return { text: text.slice(0, start) + picked.slice(n, -n) + text.slice(end), start, end: end - 2 * n };
  return { text: text.slice(0, start) + mark + picked + mark + text.slice(end), start: start + n, end: end + n };
}

const PREFIX = /^(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d+[.)] |> )/;
/** Starts the selected lines with a mark ("## ", "- "), in place of another one, or takes it off when all have it. */
export function togglePrefix(text: string, start: number, end: number, prefix: string): Edit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const to = text.indexOf("\n", Math.max(start, end - (end > start ? 1 : 0)));
  const lines = text.slice(from, to < 0 ? undefined : to).split("\n");
  const off = lines.every((l) => (PREFIX.exec(l)?.[0] ?? "") === prefix);
  const out = lines.map((l) => (off ? "" : prefix) + l.replace(PREFIX, "")).join("\n");
  const caret = from + out.length;
  return { text: text.slice(0, from) + out + (to < 0 ? "" : text.slice(to)), start: start === end ? caret : from, end: caret };
}

/** Enter in a list: the next row begins the same way; on an empty row the list ends. Null where Enter is just Enter. */
export function continueList(text: string, at: number): Edit | null {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const m = /^(\s*)([-*+] (?:\[[ xX]\] )?|(\d+)([.)]) |> )(.*)$/.exec(text.slice(from, at));
  if (!m) return null;
  if (!m[5].trim()) return { text: text.slice(0, from) + text.slice(at), start: from, end: from };
  const next = `\n${m[1]}${m[3] ? `${Number(m[3]) + 1}${m[4]} ` : m[2].replace(/\[[xX]\]/, "[ ]")}`;
  return { text: text.slice(0, at) + next + text.slice(at), start: at + next.length, end: at + next.length };
}

/** Ticks the box of the list row that begins at `offset`, or takes the tick off. */
export function toggleBox(text: string, offset: number): string {
  return text.slice(0, offset) + text.slice(offset).replace(/^(\s*(?:[-*+]|\d+[.)]) \[)([ xX])\]/, (_, a: string, b: string) => `${a}${b === " " ? "x" : " "}]`);
}
