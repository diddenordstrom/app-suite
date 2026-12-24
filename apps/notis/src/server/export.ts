import type { Note } from "../shared/api";
import { isPerson, tagName } from "../shared/tags";
import { zip } from "./zip";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Every note as its own Markdown file with a small header, the way Obsidian reads it. */
export function exportFiles(notes: Note[]): { name: string; content: string; at: Date }[] {
  const used = new Set<string>();
  return notes.map((n) => {
    const at = new Date(n.createdAt);
    const words = n.text.split(/\s+/).slice(0, 6).join(" ").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60).trim() || "utan text";
    const base = `${day(at)} ${pad(at.getHours())}${pad(at.getMinutes())} ${words}`;
    let name = `${base}.md`;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}.md`;
    used.add(name.toLowerCase());
    const list = (tags: string[]) => `[${tags.map((t) => JSON.stringify(tagName(t))).join(", ")}]`;
    const head = ["---", `created: ${at.toISOString()}`, `tags: ${list(n.tags.filter((t) => !isPerson(t)))}`, `people: ${list(n.tags.filter(isPerson))}`, `voice: ${n.voice}`, "---", ""];
    return { name, content: `${head.join("\n")}\n${n.text}\n`, at };
  });
}
export const exportZip = (notes: Note[]): Buffer => zip(exportFiles(notes));
export const exportName = (now: Date) => `notis-${day(now)}.zip`;
