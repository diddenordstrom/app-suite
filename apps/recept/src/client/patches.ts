import type { Course, Meal, NoteKind, Prefs, Recipe, State, Swapped } from "@/shared/api";
import { unfitFor } from "@/shared/diet";
import { mondayOf, today } from "@/shared/week";

/*
 * What a change will look like, shown while the server is told (store.ts). Each can be laid on a state that has the change
 * already, as an answer may have been on its way when it was made.
 */
export type Patch = (s: State) => State;

let made = 0;
/** A dish on a day. Until the server has given it a number it has one below zero. */
export function withMeal(state: State, m: { recipeId: number; date: string; servings: number; cooked?: boolean; swapped?: Swapped[]; course?: Course | null } & Partial<Meal>): Patch {
  const id = --made, before = new Set(state.meals.map((x) => x.id));
  const meal: Meal = { id, recipeId: m.recipeId, date: m.date, servings: m.servings, course: m.course ?? null, sent: m.sent ?? !!m.cooked, freshSent: m.freshSent ?? !!m.cooked, thawed: m.thawed ?? false, swapped: m.swapped ?? [] };
  return (s) => (s.meals.some((x) => x.recipeId === m.recipeId && x.date === m.date && !before.has(x.id)) ? s : { ...s, meals: [...s.meals, meal], notes: s.notes.filter((n) => n.date !== m.date) });
}
export const meal = (id: number, to: Partial<Meal>): Patch => (s) => ({ ...s, meals: s.meals.map((m) => (m.id === id ? { ...m, ...to } : m)), ...(to.date && { notes: s.notes.filter((n) => n.date !== to.date) }) });
export const withoutMeal = (id: number): Patch => (s) => ({ ...s, meals: s.meals.filter((m) => m.id !== id) });
export const note = (date: string, kind: NoteKind | null): Patch => (s) => ({ ...s, notes: [...s.notes.filter((n) => n.date !== date), ...(kind ? [{ date, kind }] : [])] });
export const recipe = (id: number, to: Partial<Recipe>): Patch => (s) => ({ ...s, recipes: s.recipes.map((r) => (r.id === id ? { ...r, ...to } : r)) });
export const prefs = (to: Partial<Prefs>): Patch => (s) => {
  const next = { ...s.prefs, ...to };
  return { ...s, prefs: next, ...(to.avoid && { recipes: s.recipes.map((r) => ({ ...r, unfit: unfitFor(r, next.avoid) })) }) };
};
/** Tonight's stays. */
export const emptied = (monday: string): Patch => (s) => ({ ...s, meals: s.meals.filter((m) => mondayOf(m.date) !== monday || m.date <= today()), periods: s.periods.filter((p) => p !== monday) });
export const all = (...some: Patch[]): Patch => (s) => some.reduce((x, p) => p(x), s);
