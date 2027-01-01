import type { Note, Person } from "../shared/api";
import { lineOf } from "../shared/list";
import { isPerson, tagName } from "../shared/tags";
import type { ZipFile } from "@homelab/server-kit";

const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const text = (s: string) => () => Buffer.from(s, "utf8");

/** Every note as its own Markdown file, with its links and pictures the way Obsidian reads them. */
export function* exportFiles(notes: Note[], people: Person[], now: Date, read: (note: string, picture: string) => Buffer): Generator<ZipFile> {
  const used = new Set<string>();
  const names = new Map(notes.map((n) => {
    const at = new Date(n.createdAt);
    const words = lineOf(n.text).split(/\s+/).slice(0, 6).join(" ").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60).trim() || (n.pictures.length ? "bild" : "utan text");
    const base = n.happenedOn ? `${n.happenedOn} ${words}` : `${day(at)} ${pad(at.getHours())}${pad(at.getMinutes())} ${words}`;
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    used.add(name.toLowerCase());
    return [n.id, name];
  }));
  const list = (tags: string[]) => `[${tags.map((t) => JSON.stringify(tagName(t))).join(", ")}]`;
  for (const n of notes) {
    const name = names.get(n.id)!;
    const at = new Date(n.createdAt);
    const pictures = n.pictures.map((p, i) => ({ id: p.id, file: `Bilder/${name}${n.pictures.length > 1 ? ` ${i + 1}` : ""}.jpg` }));
    const after = [...pictures.map((p) => `![[${p.file}]]`), ...n.links.flatMap((id) => (names.has(id) ? [`[[${names.get(id)!}]]`] : []))];
    const head = ["---", `created: ${at.toISOString()}`, ...(n.happenedOn ? [`happened: ${n.happenedOn}`] : []), `tags: ${list(n.tags.filter((t) => !isPerson(t)))}`, `people: ${list(n.tags.filter(isPerson))}`, "---", ""];
    yield { name: `${name}.md`, at, content: text(`${head.join("\n")}\n${n.text}\n${after.length ? `\n${after.join("\n")}\n` : ""}`) };
    for (const p of pictures) yield { name: p.file, at, content: () => read(n.id, p.id) };
  }
  if (people.length) yield { name: "People.md", at: now, content: text(peopleFile(people)) };
}

/** What is known about each person besides the notes, in one file. */
export function peopleFile(people: Person[]): string {
  const line = (label: string, value: string | null) => (value ? [`- ${label}: ${value}`] : []);
  return people.map((p) => [`# ${tagName(p.tag)}`, ...line("birthday", p.birthday), ...p.days.flatMap((d) => line(d.label, d.yearly ? `${d.date}, yearly` : d.date)), ...line("town", p.town), ...line("phone", p.phone), ...line("also called", p.also.join(", ")),
    ...line("last in touch", p.contactAt ? new Date(p.contactAt).toISOString().slice(0, 10) : null)].join("\n")).join("\n\n") + "\n";
}
export const exportName = (now: Date) => `notis-${day(now)}.zip`;
