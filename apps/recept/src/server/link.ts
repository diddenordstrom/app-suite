import { createOutside } from "@homelab/server-kit";
import { parseIngredient } from "../shared/amounts";
import { type Difficulty, type Draft, MAX_INGREDIENTS, MAX_NAME, MAX_PICTURE_BYTES, MAX_SERVINGS, MAX_STEP, MAX_STEPS, MAX_TAGS, MAX_TITLE } from "../shared/api";
import { parseTag, storedTags, tagsInTitle } from "../shared/tags";
import { ApiError } from "./http";

export interface Picture { mime: string; data: Buffer }
interface Page { url: string; type: string; data: Buffer }
export type Get = (url: string, maxBytes: number) => Promise<Page>;

const refuse = () => new ApiError(424, "unreachable");
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; recept/1.0)", accept: "text/html,application/xhtml+xml,image/*;q=0.8", "accept-language": "sv,en;q=0.8" };

/** Fetches an address a user gave, and nothing on the inside of the network, wherever it is sent on to. `anywhere` is for tests against a server of their own. */
export const createGet = (anywhere = false): Get => {
  const outside = createOutside({ anywhere });
  return async (address, maxBytes) => {
    try {
      // A recipe is on an ordinary site, never at a port of its own.
      if (!anywhere && new URL(address).port) throw refuse();
      const r = await outside(address, { headers: HEADERS, maxBytes, hops: 5 });
      if (r.status === 200) return { url: r.url, type: r.type, data: r.data };
    } catch { /* the same answer whatever it was */ }
    throw refuse();
  };
};
export const get = createGet();

const isJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
/** Told by its first bytes, not by what it says it is. */
export function pictureType(b: Buffer): string | null {
  if (isJpeg(b)) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
export async function getPicture(url: string, fetchPage: Get = get): Promise<Picture | null> {
  try {
    const { data } = await fetchPage(url, MAX_PICTURE_BYTES);
    const mime = pictureType(data);
    return mime ? { mime, data } : null;
  } catch { return null; }
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aring: "å", auml: "ä", ouml: "ö", Aring: "Å", Auml: "Ä", Ouml: "Ö", eacute: "é", egrave: "è", ndash: "–", mdash: "—", hellip: "…", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const decode = (s: string): string => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
  if (name) return NAMED[name] ?? all;
  const n = hex ? parseInt(hex, 16) : Number(dec);
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
});
/** Text without markup. Twice, as many sites encode what is encoded already. */
const plain = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? decode(decode(String(v)).replace(/<\/?(?:a|b|i|em|strong|span)\b[^>]*>/gi, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim() : "");

type Json = Record<string, unknown>;
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (o: Json, type: string) => asList(o["@type"]).includes(type);

function findRecipe(v: unknown, depth = 0): Json | null {
  if (!v || typeof v !== "object" || depth > 8) return null;
  if (!Array.isArray(v) && isType(v as Json, "Recipe")) return v as Json;
  for (const x of Object.values(v)) { const r = findRecipe(x, depth + 1); if (r) return r; }
  return null;
}

function stepsOf(v: unknown): string[] {
  return asList(v).flatMap((s) => {
    // One text with every step in it: each line or paragraph is one.
    if (typeof s === "string") return s.split(/\r?\n|<\/(?:p|li|div)>|<br\s*\/?>/i).map(plain);
    if (!s || typeof s !== "object") return [];
    const o = s as Json;
    return o.itemListElement ? stepsOf(o.itemListElement) : [plain(o.text ?? o.name)];
  }).map((s) => s.replace(/^(?:steg\s*)?\d{1,2}[.):]\s+/i, "")).filter(Boolean);
}
/** PT1H15M → 75. */
function minutesOf(v: unknown): number | null {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(plain(v));
  const n = m ? Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  return n > 0 && n <= 6000 ? n : null;
}
function imageOf(v: unknown): string | null {
  const first = asList(v)[0];
  if (typeof first === "string") return first;
  return first && typeof first === "object" ? imageOf((first as Json).url ?? (first as Json).contentUrl) : null;
}

const LEVELS: Record<string, Difficulty> = { enkel: "easy", enkelt: "easy", lätt: "easy", easy: "easy", medel: "medium", medium: "medium", avancerad: "hard", avancerat: "hard", svår: "hard", svårt: "hard", hard: "hard", advanced: "hard", difficult: "hard" };
/** schema.org has no place for it, so it is looked for in the recipe and then in the data the page's own script reads. The first is the page's recipe; others come after it. */
function difficultyOf(r: Json, html: string): Difficulty | null {
  const said = plain(r.difficulty) || decode(/\\?"(?:difficulty|difficultyLevel|svårighetsgrad)\\?"\s*:\s*\\?"([^"\\]{1,30})/i.exec(html)?.[1] ?? "");
  return LEVELS[said.trim().toLocaleLowerCase("sv")] ?? null;
}

/** The recipe that sites put in their pages for search engines (schema.org/Recipe). No recipe there = null. */
export function recipeIn(html: string, url: string, knownTags: string[] = []): Draft | null {
  let r: Json | null = null;
  for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (r || !/application\/ld\+json/i.test(decode(m[1]!))) continue;
    // Line breaks inside a text are not allowed in JSON, and common.
    try { r = findRecipe(JSON.parse(m[2]!.replace(/[\r\n\t]+/g, " "))); } catch { /* the next one may do */ }
  }
  if (!r) return null;
  let steps = stepsOf(r.recipeInstructions);
  let lines = asList(r.recipeIngredient ?? r.ingredients).map(plain).filter(Boolean);
  // Headings ("Bearnaisesås") are often mixed in; one that stands among both the ingredients and the steps is no food.
  const headings = new Set(lines.filter((l) => steps.includes(l)));
  lines = lines.filter((l) => !headings.has(l));
  steps = steps.filter((s) => !headings.has(s)).slice(0, MAX_STEPS).map((s) => s.slice(0, MAX_STEP));
  const ingredients = lines.slice(0, MAX_INGREDIENTS).map((l) => parseIngredient(l.slice(0, MAX_NAME))).filter((i) => i !== null);
  const title = plain(r.name).slice(0, MAX_TITLE);
  if (!title || (!ingredients.length && !steps.length)) return null;
  const minutes = minutesOf(r.totalTime) ?? ((minutesOf(r.prepTime) ?? 0) + (minutesOf(r.cookTime) ?? 0) || null);
  const servings = Number(/\d+/.exec(asList(r.recipeYield).map(plain).join(" "))?.[0] ?? 4);
  const words = new Set([r.keywords, r.recipeCategory].flatMap(asList).flatMap((k) => plain(k).split(",")).map(parseTag));
  let imageUrl: string | null = null;
  try { const i = imageOf(r.image); if (i) imageUrl = new URL(decode(i), url).href; } catch { /* no picture then */ }
  return {
    title, minutes, difficulty: difficultyOf(r, html), servings: servings >= 1 && servings <= MAX_SERVINGS ? servings : 4, ingredients, steps,
    // Only tags the household has already: sites have dozens of their own.
    tags: storedTags([...tagsInTitle(title, knownTags), ...knownTags.filter((t) => words.has(t))], minutes).slice(0, MAX_TAGS),
    source: new URL(url).hostname.replace(/^www\./, ""), sourceUrl: url, imageUrl,
  };
}

function toText({ data, type }: Page): string {
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(data.subarray(0, 2048).toString("latin1"))?.[1] ?? "utf-8";
  try { return new TextDecoder(charset).decode(data); } catch { return new TextDecoder().decode(data); }
}
export async function readLink(url: string, knownTags: string[], fetchPage: Get = get): Promise<Draft> {
  const page = await fetchPage(url, 6 * 1024 * 1024);
  const draft = recipeIn(toText(page), page.url, knownTags);
  if (!draft) throw new ApiError(424, "no recipe");
  return draft;
}
