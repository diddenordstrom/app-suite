import { DIARY, type Project, type Rules } from "./api";
import { type Item, type List, listText } from "./list";
import { isPerson, tagKey, tagName } from "./tags";

/** "Att göra: ring Karin" and "Prata om: katten i koppel", said or written: rows for a list instead of a note of their own. */

/** Where a row goes: a project, the list of things to tell, or the loose things to do (null). Each is an ordinary note with a list in it. */
export type Place = Project | "talk" | null;

const HEAD = /^\s*(?:att göra|todo|to[- ]do)(?![\p{L}\p{N}])\s*/iu;
const TALK = /^\s*(?:(?:att )?prata om|(?:to )?talk about)(?![\p{L}\p{N}])\s*/iu;
const MARK = /^\s*[:,.]\s*/;
/** "Att göra en altan kostar mycket" is about something else. */
const SENTENCE = /^(?:en|ett|det|den|de|detta|något|någonting|allt|sig|så|om|är|med|a|an|the|it|this|that|is)(?!\p{L})/iu;
const DOING = "ring|boka|köp|hämta|lämna|skicka|fixa|kolla|betala|mejla|maila|beställ|fråga|städa|tvätta|mät|skriv|läs|byt|laga|gör|ta|call|book|buy|fetch|send|fix|check|pay|order|ask|clean";
const NEXT = new RegExp(`^(?:${DOING})(?!\\p{L})`, "iu");
/** What goes on about the row before: "ring Karin, hon vill veta om båten". */
const GOES_ON = /^(?:hon|han|hen|de|dom|som|så|för|men|eller|innan|när|om|att|helst|she|he|they|who|so|but|or|before|when|if)(?!\p{L})/iu;
/** Shopping is one errand: "köp mjölk, bröd och ost". */
const ERRAND = /^(?:köp|handla|packa|buy|pack)(?!\p{L})/iu;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (tag: string) => tagName(tag).replace(/-/g, " ");

const bare = (s: string) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, "").trim();
const item = (s: string): Item => ({ text: s.charAt(0).toLocaleUpperCase("sv") + s.slice(1), done: false });

function rowsIn(text: string): Item[] {
  const rows: string[] = [];
  for (const line of text.split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u)) {
    let first = true;
    for (const part of line.split(new RegExp(`[,;]\\s+(?:och\\s+|and\\s+)?|\\s+(?:och|and)\\s+(?=(?:${DOING})(?!\\p{L}))`, "iu"))) {
      const row = bare(part);
      if (!row) continue;
      if (!first && (GOES_ON.test(row) || (ERRAND.test(rows.at(-1)!) && !NEXT.test(row)))) rows.push(`${rows.pop()}, ${row}`);
      else rows.push(row);
      first = false;
    }
  }
  return rows.map((r) => r.replace(/(?:\s+(?:och|and))?[\s.,;…]*$/iu, "")).filter(Boolean).map(item);
}

/**
 * The rows, and the project they are for (null: the loose ones). Null when the text is a note like any other. Written,
 * it takes a colon, a comma or a full stop after the words; said, it does not, since speech to text often leaves it out.
 */
export function todoIn(text: string, rules: Pick<Rules, "projects">, tags: readonly string[], spoken: boolean): { project: Project | null; items: Item[] } | null {
  const head = HEAD.exec(text);
  if (!head) return null;
  let rest = text.slice(head[0].length);
  // From a project's page it is for that project.
  let project = rules.projects.find((p) => tags.some((x) => tagKey(x) === tagKey(p.tag))) ?? null;
  for (const p of [...rules.projects].sort((a, b) => b.tag.length - a.tag.length)) {
    const named = new RegExp(`^(?:(?:på|för|i|med|till|on|for|in)\\s+)?(?:${escape(p.tag)}|${escape(words(p.tag))})(?![\\p{L}\\p{N}-])`, "iu").exec(rest);
    if (!named) continue;
    project = p;
    rest = rest.slice(named[0].length);
    break;
  }
  const mark = MARK.exec(rest);
  if (!mark && (!spoken || SENTENCE.test(rest))) return null;
  const items = rowsIn(rest.slice(mark?.[0].length ?? 0));
  return items.length ? { project, items } : null;
}

/**
 * Something to tell is a story, commas and all: said, it is one row however long it is; written, one row for each line.
 * Null when the text is a note like any other.
 */
function talkIn(text: string, spoken: boolean): Item[] | null {
  const head = TALK.exec(text);
  if (!head) return null;
  const rest = text.slice(head[0].length);
  const mark = MARK.exec(rest);
  if (!mark && !spoken) return null;
  const said = rest.slice(mark?.[0].length ?? 0);
  const rows = (spoken ? [said.replace(/\s+/g, " ")] : said.split("\n")).map((r) => bare(r).replace(/(?<!\.)\.$/, "")).filter((r) => /[\p{L}\p{N}]/u.test(r));
  return rows.length ? rows.map(item) : null;
}

/**
 * The list a note is rows for, if it says so at its start: also when it is written on somebody's page, whose tag then
 * goes along unless the row names them. Only the diary keeps what is told to it.
 */
export function rowsFor(text: string, rules: Pick<Rules, "projects">, tags: readonly string[], spoken: boolean): { place: Place; items: Item[] } | null {
  if (tags.some((x) => tagKey(x) === tagKey(DIARY))) return null;
  const talk = talkIn(text, spoken);
  const todo = talk ? null : todoIn(text, rules, tags, spoken);
  if (!talk && !todo) return null;
  const place = talk ? "talk" : todo!.project;
  const fold = (s: string) => s.toLocaleLowerCase("sv");
  const about = tags.filter((x) => !todo?.project || tagKey(x) !== tagKey(todo.project.tag));
  const items = (talk ?? todo!.items).map((i) => ({ ...i, text: [i.text, ...about.filter((x) => !fold(i.text).includes(fold(words(x))))].join(" ") }));
  return { place, items };
}

/** The note that holds a place's list; null until there is one. */
export const listIdOf = (rules: Rules, place: Place): string | null =>
  place === "talk" ? rules.talk : place ? rules.projects.find((p) => tagKey(p.tag) === tagKey(place.tag))?.list ?? null : rules.todo;
export const withListId = (rules: Rules, place: Place, id: string): Rules =>
  place === "talk" ? { ...rules, talk: id } : place ? { ...rules, projects: rules.projects.map((p) => (tagKey(p.tag) === tagKey(place.tag) ? { ...p, list: id } : p)) } : { ...rules, todo: id };

/** New rows go on top, in the order they came. */
export const withRows = (list: List, items: readonly Item[]): string => listText({ ...list, items: [...items, ...list.items] });
/** What a project's tag is called where it is a name: "#fjäll-resan" is "Fjäll resan". */
export const projectName = (tag: string): string => { const s = isPerson(tag) ? tagName(tag) : words(tag); return s.charAt(0).toLocaleUpperCase("sv") + s.slice(1); };
