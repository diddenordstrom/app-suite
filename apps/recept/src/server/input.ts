import { foldUnit } from "../shared/amounts";
import { type Course, COURSES, DIFFICULTIES, type Difficulty, type Ingredient, MAX_COMMENT, MAX_INGREDIENTS, MAX_NAME, MAX_NOTE, MAX_SERVINGS, MAX_STEP, MAX_STEPS, MAX_TAGS, MAX_TITLE, NOTES, type NoteKind, type Or, type RecipeInput, type Shopping, type Span, type Swapped } from "../shared/api";
import { MAX_AVOIDED } from "../shared/diet";
import { MAX_WEEKS } from "../shared/trips";
import { parseTag, sharedIn, STEERS, storedTags } from "../shared/tags";
import { isDay } from "../shared/week";
import { bad } from "./http";

/** Checks what comes from the app and from Claude alike; the messages are written so that Claude can put things right. */

export function readObject(v: unknown, what = "body"): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad(`${what} must be an object`);
  return v as Record<string, unknown>;
}
export function readText(v: unknown, name: string, max: number): string {
  if (typeof v !== "string") throw bad(`${name} must be text`);
  if (v.trim().length > max) throw bad(`${name} is too long (at most ${max} characters)`);
  return v.trim();
}
export function readId(v: unknown, name = "id"): number {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0) throw bad(`${name} must be a positive whole number`);
  return n;
}
export function readDay(v: unknown): string {
  if (!isDay(v)) throw bad("date must be YYYY-MM-DD");
  return v;
}
/** null = nothing said about the day. */
export function readNote(v: unknown): NoteKind | null {
  if (v === null) return null;
  if (!NOTES.includes(v as NoteKind)) throw bad(`kind must be one of ${NOTES.join(", ")}`);
  return v as NoteKind;
}
/** The days that are shopped for. */
export function readSpan(b: Record<string, unknown>): Span {
  const from = readDay(b.from), to = readDay(b.to);
  if (to < from) throw bad("to must not be before from");
  return { from, to, allFresh: b.allFresh === true, ...(b.freshTo !== undefined && { freshTo: readDay(b.freshTo) }) };
}
export function readCourse(v: unknown): Course {
  if (!COURSES.includes(v as Course)) throw bad(`course must be one of ${COURSES.join(", ")}`);
  return v as Course;
}
export function readServings(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MAX_SERVINGS) throw bad(`servings must be 1 to ${MAX_SERVINGS}`);
  return v;
}
/** An http(s) address, or null. */
export function readUrl(v: unknown, name: string): string | null {
  if (v === undefined || v === null || v === "") return null;
  const s = readText(v, name, 2000);
  try { if (/^https?:$/.test(new URL(s).protocol)) return s; } catch { /* below */ }
  throw bad(`${name} must be a http or https address`);
}
function readList(v: unknown, name: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw bad(`${name} must be a list`);
  if (v.length > max) throw bad(`${name} has too many entries (at most ${max})`);
  return v;
}

const readAmount = (v: unknown, name: string): number | null => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 100_000) throw bad(`the amount of ${name} must be a number above 0, or left out`);
  return v;
};
const readUnit = (v: unknown, amount: number | null, name: string): string => (amount === null ? "" : foldUnit(readText(v ?? "", `unit of ${name}`, 20)));
/** It is one line in the editor, with the note after a colon, so it has to be possible to write it as one. */
function readOr(v: unknown, of: string): Or {
  const o = readObject(v, `or of ${of}`);
  const flat = (x: unknown, what: string, max: number) => readText(x, what, max).replace(/\s+/g, " ");
  const name = flat(o.name, `the name of what goes as well as ${of}`, MAX_NAME);
  if (!name) throw bad(`what goes as well as ${of} needs a name`);
  if (/:(?:\s|$)/.test(name)) throw bad(`the name of what goes as well as ${of} can't have a colon; put the rest in note`);
  const amount = readAmount(o.amount, name);
  return { amount, unit: readUnit(o.unit, amount, name), name, note: flat(o.note ?? "", `note of ${name}`, MAX_NOTE) };
}
export function readSwap(v: unknown): Swapped & { on: boolean } {
  const o = readObject(v, "swap");
  if (typeof o.on !== "boolean") throw bad("on must be true or false");
  return { name: readText(o.name, "name", MAX_NAME), home: o.home === true, on: o.on };
}
export const readSwapped = (v: unknown): Swapped[] => (v == null ? [] : readList(v, "swapped", MAX_INGREDIENTS).map((s) => { const o = readObject(s, "each swap"); return { name: readText(o.name, "name", MAX_NAME), home: o.home === true }; }));

function readIngredient(v: unknown, steps: number): Ingredient {
  const o = readObject(v, "each ingredient");
  const name = readText(o.name, "ingredient name", MAX_NAME);
  if (!name) throw bad("an ingredient needs a name");
  const amount = readAmount(o.amount, name);
  const step = o.step ?? null;
  if (step !== null && (typeof step !== "number" || !Number.isInteger(step) || step < 0 || step >= steps)) throw bad(`${name} points at a step that is not there`);
  return { amount, unit: readUnit(o.unit, amount, name), name, step, ...(o.or != null && { or: readOr(o.or, name) }) };
}

/** A whole recipe, or with `old` the parts of it that are to change. */
export function readRecipe(b: Record<string, unknown>, old?: RecipeInput): RecipeInput {
  const part = <T>(key: keyof RecipeInput, read: (v: unknown) => T, otherwise: T): T => (b[key] !== undefined ? read(b[key]) : old ? (old[key] as T) : otherwise);
  const title = part("title", (v) => readText(v, "title", MAX_TITLE), "");
  if (!title) throw bad("title is required");
  const minutes = part<number | null>("minutes", (v) => {
    if (v !== null && (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 6000)) throw bad("minutes must be a whole number of minutes, or left out");
    return v as number | null;
  }, null);
  const difficulty = part<Difficulty | null>("difficulty", (v) => {
    if (v !== null && !DIFFICULTIES.includes(v as Difficulty)) throw bad(`difficulty must be one of ${DIFFICULTIES.join(", ")}, or left out`);
    return v as Difficulty | null;
  }, null);
  const steps = part("steps", (v) => readList(v, "steps", MAX_STEPS).map((s) => readText(s, "a step", MAX_STEP)).filter(Boolean), []);
  const ingredients = b.ingredients !== undefined || !old
    ? readList(b.ingredients ?? [], "ingredients", MAX_INGREDIENTS).map((i) => readIngredient(i, steps.length))
    : followSteps(old.ingredients, old.steps, steps);
  const tags = part("tags", (v) => readList(v, "tags", MAX_TAGS + STEERS.length).map((t) => {
    const tag = typeof t === "string" ? parseTag(t) : null;
    if (!tag) throw bad(`not a tag: ${String(t)}`);
    return tag;
  }), []);
  // The household's own come on top, so that nobody's tags are in the way of another's.
  if (sharedIn(tags).length > MAX_TAGS) throw bad(`tags has too many entries (at most ${MAX_TAGS})`);
  return {
    title, minutes, difficulty, servings: part("servings", readServings, 4), steps, ingredients, tags: storedTags(tags, minutes),
    source: part("source", (v) => readText(v, "source", 200), ""), sourceUrl: part("sourceUrl", (v) => readUrl(v, "sourceUrl"), null),
  };
}

/** When only the steps are changed: an ingredient stays with its step where that can be told, and is loose otherwise. */
export function followSteps(ingredients: Ingredient[], before: string[], after: string[]): Ingredient[] {
  return ingredients.map((i) => {
    if (i.step === null) return i;
    const same = after.indexOf(before[i.step] ?? "");
    return { ...i, step: same >= 0 ? same : before.length === after.length ? i.step : null };
  });
}

export const readRemark = (v: unknown): string => readText(v ?? "", "comment", MAX_COMMENT);

/** Groups and words, in small letters and each once. One letter would be in every recipe. */
export function readAvoid(v: unknown): string[] {
  const words = readList(v, "avoid", MAX_AVOIDED).map((w) => readText(w, "what you don't eat", 40).toLocaleLowerCase("sv"));
  if (words.some((w) => w.length < 2)) throw bad("what you don't eat must be at least two letters");
  return [...new Set(words)];
}
export function readShopping(v: unknown): Shopping | null {
  if (v === null) return null;
  const o = readObject(v, "shopping");
  if (typeof o.every !== "number" || !Number.isInteger(o.every) || o.every < 1 || o.every > MAX_WEEKS) throw bad(`every must be 1 to ${MAX_WEEKS} weeks`);
  return { from: readDay(o.from), every: o.every };
}
