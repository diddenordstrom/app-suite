import { BUY, type Listen, type Note, TELL, TODO } from "./api";
import { tagKey } from "./tags";

/**
 * Errands inside what was said: "Vi behöver mjölk och bröd. Och jag måste ringa Karin." is one note, and three rows in
 * two lists. Nothing is moved: a row is a place in the note's text, and one that is done is struck there ("~~...~~").
 * It goes by words the user can see and change, not by a language model.
 */

export const DEFAULT_LISTEN: Listen = {
  todo: { on: ["jag måste", "vi måste", "jag borde", "vi borde", "får inte glömma", "glöm inte", "kom ihåg", "påminn mig om", "att göra", "todo"], not: ["säga", "erkänna"] },
  buy: { on: ["vi behöver", "jag behöver", "köp", "köpa", "handla", "slut på", "är slut"], not: ["prata", "tid"] },
  tell: { on: ["prata om"], not: [] },
};

export type Kind = "todo" | "buy";
export interface Row {
  kind: Kind;
  /** As it stands in the list: "Ringa Karin". */
  text: string;
  done: boolean;
  /** What is struck when it is done, in the text without its "~~". */
  from: number;
  to: number;
  /** The sentence it is in, for whose or what it is about. */
  about: string;
  /** A row of a checklist: ticked with its box. */
  box?: boolean;
}

export const tagOfKind = (kind: Kind) => (kind === "todo" ? TODO : BUY);

const VERBS = "ringa?|boka?|köpa?|hämta|lämna|skicka|fixa|kolla|betala|mejla|maila|beställa?|fråga|städa|tvätta|mäta?|skriva?|läsa?|byta?|laga|göra?|ta|höra|svara|hjälpa?|planera|packa|leta|handla|sälja?|åka?|gå|träffa|prata|träna|vila|sova?|klippa?|måla|bygga?|montera|installera|avboka|anmäla?|förnya|lämna|sätta?|öva|plugga|diska|dammsuga?|vattna|call|book|buy|fetch|send|fix|check|pay|order|ask|clean";
const END = "(?![\\p{L}\\p{N}])";
const START = "(?<![\\p{L}\\p{N}])";
const DOING = new RegExp(`^(?:${VERBS})${END}`, "iu");
const BUYING = new RegExp(`^(?:köpa?|handla|buy)${END}[:,]?\\s*`, "iu");
/** Where one breath holds several errands: "boka tid och köpa kaffe". */
const NEXT = new RegExp(`(?:,\\s*(?:och\\s+|and\\s+)?|\\s+(?:och|and)\\s+)(?=(?:${VERBS})${END})`, "giu");
const AND = /(?:,\s*(?:och\s+|and\s+)?|\s+(?:och|and|samt)\s+)/giu;
/** What someone else has to do is not the user's errand: before the words only "och", "så" or one of the user's own. */
const OWN = /^[\W_]*(?:(?:och|men|så|sen|sedan|också|ja|nu|and|but|so)[\W_]+)*$|(?<![\p{L}])(?:jag|vi|det|man|i|we)(?![\p{L}])/iu;
/** "Att göra en altan kostar mycket" is about something else than what is to be done. */
const ARTICLE = /^\s+(?:en|ett|det|den|de|detta|något|någonting|allt|sig|så|om|är|med|a|an|the|it|this|that|is)(?!\p{L})/iu;
const LEAD = /^(?:[\s:,-]+|att\s+|to\s+|komma ihåg\s+|remember\s+)+/iu;
const TAIL = /[\s.,;:!?…]+$/u;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "jag måste" is also "måste jag"; a * at the end takes any ending. */
function pattern(word: string): string {
  const open = word.endsWith("*") ? "[\\p{L}\\p{N}]*" : "";
  const [a, b, ...more] = word.replace(/\*$/, "").trim().split(/\s+/).map(escape);
  if (!b || more.length) return [a, ...(b ? [b] : []), ...more].join("\\s+") + open;
  return /^(?:jag|vi|man|i|we)$/iu.test(a) ? `(?:${a}\\s+${b}|${b}\\s+${a})${open}` : `${a}\\s+${b}${open}`;
}
const made = new WeakMap<readonly string[], RegExp | null>();
const one = (words: readonly string[], start: string): RegExp | null => {
  let r = made.get(words);
  if (r === undefined) {
    const all = [...words].filter((w) => w.replace(/\*$/, "").trim()).sort((a, b) => b.length - a.length).map(pattern);
    made.set(words, (r = all.length ? new RegExp(`${start}(?:${all.join("|")})${END}`, "iu") : null));
  }
  return r;
};

/**
 * Speech to text leaves out full stops: "... om släpkärran och vi behöver mjölk och jag får inte glömma att ...". One
 * of the user's own phrases begins something new, unless it hangs on what is before it ("innan vi måste åka").
 */
const begins = new WeakMap<Listen, RegExp | null>();
function phrases(listen: Listen): RegExp | null {
  let r = begins.get(listen);
  if (r === undefined) {
    const words = [...listen.todo.on, ...listen.buy.on].map((w) => w.replace(/^(?:jag|vi|man|i|we)\s+/iu, "").trim()).filter((w) => w && !/^(?:att|to|är)\s/iu.test(w)).sort((a, b) => b.length - a.length).map(pattern);
    begins.set(listen, (r = words.length ? new RegExp(`(?<!${START}(?:innan|om|att|som|när|eftersom|för|if|that|when|before))(?:,\\s*|\\s+)(?:(?:och|men|så|sen|and|but|so)\\s+)?(?=(?:jag|vi|i|we)\\s+(?:${words.join("|")})${END})`, "giu") : null));
  }
  return r;
}

/** "~~" taken out, and what was between them. */
function unstrike(raw: string): { text: string; struck: [number, number][] } {
  const struck: [number, number][] = [];
  let text = "";
  let at = 0;
  for (const m of raw.matchAll(/~~(?=\S)([^\n]+?)(?<=\S)~~/g)) {
    text += raw.slice(at, m.index);
    struck.push([text.length, text.length + m[1].length]);
    text += m[1];
    at = m.index + m[0].length;
  }
  return { text: text + raw.slice(at), struck };
}
export const withoutStrikes = (raw: string): string => unstrike(raw).text;

function strike(text: string, ranges: [number, number][]): string {
  let out = "";
  let at = 0;
  for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
    if (from < at || to <= from) continue;
    out += `${text.slice(at, from)}~~${text.slice(from, to)}~~`;
    at = to;
  }
  return out + text.slice(at);
}

interface Piece { text: string; from: number; to: number }
/** Splits, and keeps where each part is. */
function pieces(text: string, from: number, by: RegExp): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(by)) { out.push({ text: text.slice(at, m.index), from: from + at, to: from + m.index }); at = m.index + m[0].length; }
  out.push({ text: text.slice(at), from: from + at, to: from + text.length });
  return out;
}
/** Without the space and marks around it. */
function trimmed(p: Piece): Piece | null {
  const lead = /^[\s:,-]*/.exec(p.text)![0].length;
  const text = p.text.slice(lead).replace(TAIL, "");
  return /[\p{L}\p{N}]/u.test(text) ? { text, from: p.from + lead, to: p.from + lead + text.length } : null;
}

/** "Mjölken är slut" is "mjölk" on a list. */
const bare = (w: string): string =>
  w.replace(/(?<=\p{L}{3})let$/iu, "el").replace(/(?<=ff)et$/iu, "e").replace(/(?<=\p{L}(?:er|or|ar))na$/iu, "").replace(/(?<=\p{L}{2}[ao])[nt]$/iu, "").replace(/(?<=\p{L}{3})e[nt]$/iu, "");
const upper = (s: string) => s.charAt(0).toLocaleUpperCase("sv") + s.slice(1);

const BOX = /^(\s*[-*+] \[)([ xX])(\] ?)(.*)$/;
const PREFIX = /^\s*(?:#{1,6}\s+|>\s?|[-*+•]\s+|\d+[.)]\s+)?/;
const SENTENCE = /(?:[^.!?]|[.](?=\s?\d)|(?<=\p{L})[.](?=\p{Ll}))+[.!?…]*/gu;

function read(text: string, listen: Listen): Row[] {
  const rows: Row[] = [];
  const todo = one(listen.todo.on, START);
  const buy = one(listen.buy.on, START);
  const next = phrases(listen);
  const notTodo = one(listen.todo.not, "^");
  const notBuy = one(listen.buy.not, "^");
  let about = "";
  const put = (kind: Kind, p: Piece | null, name = p?.text) => { if (p && name) rows.push({ kind, text: upper(name), done: false, from: p.from, to: p.to, about }); };
  const goods = (p: Piece) => { for (const g of pieces(p.text, p.from, AND)) put("buy", trimmed(g)); };
  /** A line that is only "Att göra:" is the title of the lines under it. */
  let title: Kind | null = null;
  let code = false;
  let at = 0;
  for (const line of text.split("\n")) {
    const start = at;
    at += line.length + 1;
    if (/^\s*```/.test(line)) { code = !code; continue; }
    if (code || BOX.test(line)) continue;
    if (!line.trim()) { title = null; continue; }
    const from = start + PREFIX.exec(line)![0].length;
    const body = text.slice(from, start + line.length);
    if (title) { about = body; const p = { text: body, from, to: from + body.length }; if (title === "buy") goods(p); else put("todo", trimmed(p)); continue; }
    for (const s of body.matchAll(SENTENCE)) {
      about = s[0].trim();
      let doing = false;
      for (const c of (next ? pieces(s[0], from + s.index, next) : [{ text: s[0], from: from + s.index, to: from + s.index + s[0].length }]).flatMap((x) => pieces(x.text, x.from, NEXT))) {
        const whole = trimmed(c);
        if (!whole) continue;
        // The words, if they are the user's own to act on, and what comes after them.
        const hit = (r: RegExp | null) => {
          const m = r?.exec(c.text);
          if (!m) return null;
          const before = c.text.slice(0, m.index);
          // "Mycket att göra i trädgården" is no errand.
          if (/^(?:att|to)\s/iu.test(m[0]) && (before.trim() || ARTICLE.test(c.text.slice(m.index + m[0].length)))) return null;
          const lead = LEAD.exec(c.text.slice(m.index + m[0].length))?.[0].length ?? 0;
          const cut = m.index + m[0].length + lead;
          return { word: m[0], before, own: OWN.test(before) || (doing && !before.trim()) || /^(?:jag|vi)\s|\s(?:jag|vi)$/iu.test(m[0]), rest: { text: c.text.slice(cut), from: c.from + cut, to: c.to } };
        };
        const b = hit(buy);
        const t = hit(todo);
        if (b && /slut$/iu.test(b.word) && /^\P{L}*(?:(?:hemma|nu|igen|också|snart|nästan)\P{L}*)*$/iu.test(b.rest.text)) {
          const before = b.before.replace(/^[\s,]*(?:(?:och|men|så|nu)\s+)?/iu, "").trim();
          if (!before || before.split(/\s+/).length > 6 || /^(?:det|den|de|allt|vi|jag)$/iu.test(before)) continue;
          for (const g of pieces(before, 0, AND)) put("buy", whole, bare(g.text.trim()));
        } else if (b && /slut$/iu.test(b.word) && /^på\s/iu.test(b.rest.text)) {
          goods({ text: b.rest.text.slice(3), from: b.rest.from + 3, to: b.rest.to });
        } else if (b?.own && !/slut$/iu.test(b.word)) {
          const buying = BUYING.exec(b.rest.text)?.[0].length ?? 0;
          const rest = { text: b.rest.text.slice(buying), from: b.rest.from + buying, to: b.rest.to };
          const wanted = rest.text.replace(/^\s+/, "");
          if (notBuy?.test(wanted)) continue;
          if (!buying && DOING.test(wanted)) { put("todo", whole, rest.text.trim().replace(TAIL, "")); doing = true; }
          else if (wanted.replace(TAIL, "")) goods(rest);
          else if (b.word.length === c.text.trim().replace(TAIL, "").length && body.trim().replace(TAIL, "").length === b.word.length) title = "buy";
        } else if (t?.own) {
          const rest = t.rest.text.replace(TAIL, "");
          if (notTodo?.test(rest)) continue;
          if (rest) put("todo", whole, rest);
          // "Att göra: ring Karin, boka tid", or with a line for each.
          else if (!t.before.trim() && body.trim().replace(TAIL, "").length === t.word.length) title = "todo";
          doing = true;
        } else if (doing && DOING.test(c.text)) put("todo", whole);
      }
    }
  }
  return rows;
}

/** What a checklist is called says what it is for. */
const LISTS: [RegExp, string][] = [[/^[#\s]*(?:inköp|handla|shopping)/iu, BUY], [/^[#\s]*(?:att göra|todo|to-do)/iu, TODO]];
/** The tags a text gets for what is in it. */
export function heardTags(raw: string, listen: Listen): string[] {
  const kinds = new Set(read(withoutStrikes(raw), listen).map((r) => r.kind));
  const list = /^\s*[-*+] \[[ xX]\] /m.test(raw) ? LISTS.find(([r]) => r.test(raw))?.[1] : undefined;
  return [...new Set([...(["todo", "buy"] as const).filter((k) => kinds.has(k)).map(tagOfKind), ...(list ? [list] : [])])];
}

const has = (tags: readonly string[], tag: string) => tags.some((x) => tagKey(x) === tag);
/**
 * What a note has to be done, by its tags: without the tag there is nothing. With it, the boxes of a checklist count
 * too, and when no words were heard, what is written is itself the errand.
 */
export function rowsIn(note: Pick<Note, "text" | "tags">, listen: Listen): Row[] {
  const kinds = (["todo", "buy"] as const).filter((k) => has(note.tags, tagOfKind(k)));
  if (!kinds.length) return [];
  const { text, struck } = unstrike(note.text);
  const rows = read(text, listen).filter((r) => kinds.includes(r.kind));
  let at = 0;
  let boxes = false;
  for (const line of text.split("\n")) {
    const m = BOX.exec(line);
    if (m && m[4].trim()) { const from = at + m[1].length + 1 + m[3].length; boxes = true; rows.push({ kind: kinds[0], text: m[4].trim(), done: m[2] !== " ", from, to: from + m[4].length, about: m[4], box: true }); }
    at += line.length + 1;
  }
  for (const kind of kinds) {
    if (boxes || rows.some((r) => r.kind === kind)) continue;
    let start = 0;
    for (const line of text.split("\n")) {
      const lead = PREFIX.exec(line)![0].length;
      const all = { text: line.slice(lead), from: start + lead, to: start + line.length };
      for (const g of kind === "buy" ? pieces(all.text, all.from, AND) : [all]) { const p = trimmed(g); if (p) rows.push({ kind, text: upper(p.text), done: false, from: p.from, to: p.to, about: p.text }); }
      start += line.length + 1;
    }
  }
  return rows.map((r) => (r.box ? r : { ...r, done: struck.some(([a, b]) => a <= r.from && b >= r.to) }));
}

/** The note's text with a row done, or not done again. */
export function tickRow(raw: string, row: Row, done: boolean): string {
  const { text, struck } = unstrike(raw);
  if (row.box) {
    const start = text.lastIndexOf("\n", row.from - 1) + 1;
    return strike(text.slice(0, start) + text.slice(start).replace(BOX_AT, (_, a: string) => `${a}${done ? "x" : " "}]`), struck);
  }
  const others = struck.flatMap(([a, b]): [number, number][] => (b <= row.from || a >= row.to ? [[a, b]] : done ? [] : cut(text, a, row.from).concat(cut(text, row.to, b))));
  return strike(text, done ? [...others, [row.from, row.to]] : others);
}
const BOX_AT = /^(\s*[-*+] \[)[ xX]\]/;
/** What is left of a struck part, without space at its ends: "~~ a~~" is no mark. */
function cut(text: string, from: number, to: number): [number, number][] {
  while (from < to && /[\s.,;]/.test(text[from])) from++;
  while (to > from && /\s/.test(text[to - 1])) to--;
  return to > from ? [[from, to]] : [];
}

/** A text in parts, for showing what was heard in it. Those in a row say whether it is done. */
export function marked(note: Pick<Note, "text" | "tags">, listen: Listen): { text: string; row?: "open" | "done" }[] {
  const { text } = unstrike(note.text);
  const out: { text: string; row?: "open" | "done" }[] = [];
  let at = 0;
  for (const r of rowsIn(note, listen).filter((x) => !x.box).sort((a, b) => a.from - b.from)) {
    if (r.from < at) continue;
    if (r.from > at) out.push({ text: text.slice(at, r.from) });
    out.push({ text: text.slice(r.from, r.to), row: r.done ? "done" : "open" });
    at = r.to;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const MARK = /^\s*[:,.]\s*/;
/**
 * "Prata om: Karin drack ur fel glas": the text without those words, for a note tagged TELL. Only at the start: in the
 * middle, "vi måste prata om semestern" is something else. Said, it needs no colon; written, it does.
 */
export function tellIn(text: string, listen: Listen, spoken: boolean): string | null {
  const m = one(listen.tell.on, "^\\s*(?:att\\s+)?")?.exec(text);
  if (!m) return null;
  const rest = text.slice(m[0].length);
  const mark = MARK.exec(rest);
  if (!mark && !spoken) return null;
  const story = rest.slice(mark?.[0].length ?? 0).trim();
  return /[\p{L}\p{N}]/u.test(story) ? upper(story) : null;
}

/** Tags that say what to do with a note, not what it is about. */
export const isAim = (tag: string) => [TELL, TODO, BUY].includes(tagKey(tag));
/** What a tag is called where it is a name: "#fjäll-resan" is "Fjäll resan". */
export const tagTitle = (tag: string): string => upper(tag.replace(/^#/, "").replace(/-/g, " "));
