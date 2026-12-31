import type { ZipFile } from "@homelab/server-kit";
import { ingredientLines } from "../shared/amounts";
import type { Meal, Member, Recipe } from "../shared/api";
import { shownTags } from "../shared/tags";
import type { Picture } from "./link";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const duration = (minutes: number) => `PT${Math.floor(minutes / 60)}H${minutes % 60}M`;

/** One recipe as schema.org/Recipe, which other cookbooks read. What they have no place for is under `recept`, so nothing is lost. */
export function recipeFile(r: Recipe, members: Member[], cookedOn: string[]) {
  return {
    "@context": "https://schema.org", "@type": "Recipe",
    name: r.title, description: "", url: r.sourceUrl ?? "", recipeYield: r.servings, ...(r.minutes && { totalTime: duration(r.minutes) }),
    keywords: shownTags(r).join(","), dateCreated: new Date(r.createdAt).toISOString(),
    recipeIngredient: r.ingredients.flatMap(ingredientLines), recipeInstructions: r.steps, tool: [],
    recept: {
      source: r.source, difficulty: r.difficulty, ingredients: r.ingredients, cookedOn,
      excluded: r.excluded, favourite: r.favourite, comments: r.remarks.map((v) => ({ by: members.find((m) => m.id === v.userId)?.name, comment: v.comment })),
    },
  };
}

/** A folder for each recipe with recipe.json and its picture: the way Nextcloud Cookbook keeps them. */
export function* exportFiles(recipes: Recipe[], meals: Meal[], members: Member[], today: string, picture: (id: number) => Picture): Generator<ZipFile> {
  const used = new Set<string>();
  for (const r of recipes) {
    const base = r.title.replace(/[^\p{L}\p{N} ,&()-]/gu, "").trim().slice(0, 80).trim() || "recept";
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    used.add(name.toLowerCase());
    const at = new Date(r.createdAt);
    const cookedOn = meals.filter((m) => m.recipeId === r.id && m.date <= today).map((m) => m.date);
    yield { name: `${name}/recipe.json`, at, content: () => Buffer.from(JSON.stringify(recipeFile(r, members, cookedOn), null, 2), "utf8") };
    if (r.picture !== null) { const p = picture(r.id); yield { name: `${name}/full.${EXT[p.mime] ?? "jpg"}`, at, content: () => p.data }; }
  }
}
