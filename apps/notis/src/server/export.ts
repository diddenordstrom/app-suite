import type { Note, Person } from "../shared/api";
import { isPerson, tagName } from "../shared/tags";
import { zip } from "./zip";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Every note as its own Markdown file with a small header, the way Obsidian reads it. */
export function exportFiles(notes: Note[]): { name: string; content: string; at: Date }[] {
  const used = new Set<string>();
  const named = notes.map((n) => {
    const at = new Date(n.createdAt);
    const words = n.text.split(/\s+/).slice(0, 6).join(" ").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60).trim() || "utan text";
    const base = `${day(at)} ${pad(at.getHours())}${pad(at.getMinutes())} ${words}`;
    let name = `${base}.md`;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}.md`;
    used.add(name.toLowerCase());
    return { n, name, at };
  });
  const names = new Map(named.map(({ n, name }) => [n.id, name.replace(/\.md$/, "")]));
  return named.map(({ n, name, at }) => {
    const links = n.links.flatMap((id) => names.get(id) ?? []);
    const list = (tags: string[]) => `[${tags.map((t) => JSON.stringify(tagName(t))).join(", ")}]`;
    const head = ["---", `created: ${at.toISOString()}`, `tags: ${list(n.tags.filter((t) => !isPerson(t)))}`, `people: ${list(n.tags.filter(isPerson))}`, "---", ""];
    return { name, content: `${head.join("\n")}\n${n.text}\n${links.length ? `\n${links.map((l) => `[[${l}]]`).join("\n")}\n` : ""}`, at };
  });
}
/** What is known about each person besides the notes, in one file. */
export function peopleFile(people: Person[]): string {
  const line = (label: string, value: string | null) => (value ? [`- ${label}: ${value}`] : []);
  return people.map((p) => [`# ${tagName(p.tag)}`, ...line("birthday", p.birthday), ...line("town", p.town), ...line("phone", p.phone), ...line("also called", p.also.join(", ")),
    ...line("last in touch", p.contactAt ? new Date(p.contactAt).toISOString().slice(0, 10) : null)].join("\n")).join("\n\n") + "\n";
}
export const exportZip = (notes: Note[], people: Person[], now: Date): Buffer =>
  zip([...exportFiles(notes), ...(people.length ? [{ name: "People.md", content: peopleFile(people), at: now }] : [])]);
export const exportName = (now: Date) => `notis-${day(now)}.zip`;
