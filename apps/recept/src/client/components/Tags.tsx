import type { Recipe } from "@/shared/api";
import { countTags } from "@/shared/recipes";
import { FIRST_TAGS, sharedIn, shownTags, STEERS, steersIn, tagColour } from "@/shared/tags";
import { upper } from "../format";
import { locale, t } from "../i18n";
import { cn } from "../ui";

export const colour = (tag: string) => `var(--tag-${tagColour(tag)})`;

/** A category is a word, "Soppa"; a tag of the household's has the sign, "#storkok". */
export const tagName = (tag: string) => (STEERS.includes(tag) ? `#${tag}` : upper(tag));

/** A recipe's categories and then the household's tags, as text; the names are always there, so nothing hangs on telling the colours apart. */
export function TagLine({ recipe, className }: { recipe: Pick<Recipe, "tags" | "minutes">; className?: string }) {
  const all = shownTags(recipe), tags = [...sharedIn(all), ...steersIn(all)];
  if (!tags.length) return null;
  return <span className={cn("flex flex-wrap gap-x-2.5 text-[0.95rem] font-medium", className)}>{tags.map((tag) => <span key={tag} style={{ color: colour(tag) }}>{tagName(tag)}</span>)}</span>;
}

/** The suggested ones in their order, then the others by the alphabet. */
export const inOrder = (a: string, b: string): number => {
  const [x, y] = [FIRST_TAGS.indexOf(a), FIRST_TAGS.indexOf(b)];
  return x >= 0 && y >= 0 ? x - y : x >= 0 ? -1 : y >= 0 ? 1 : a.localeCompare(b, locale);
};

export function TagButton({ tag, count, on, onClick }: { tag: string; count?: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} style={on ? { background: colour(tag) } : { color: colour(tag) }}
      className={cn("min-h-11 px-2.5 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring", on && "text-background")}>
      {tagName(tag)}{count !== undefined && <span className="ml-1.5 text-sm font-normal">{count}</span>}
    </button>
  );
}

/** Only tags that some recipe on show has, so that no tap leads to an empty list. */
export function TagFilter({ recipes, chosen, onChange }: { recipes: Recipe[]; chosen: string[]; onChange: (tags: string[]) => void }) {
  const tags = countTags(recipes, chosen).sort((a, b) => inOrder(a.tag, b.tag));
  if (!tags.length) return null;
  // The household's own on a line of their own, so that it shows which are which.
  return [tags.filter((x) => !STEERS.includes(x.tag)), tags.filter((x) => STEERS.includes(x.tag))].map((some, own) => some.length > 0 && (
    <div key={own} role="group" aria-label={t(own ? "edit.tags" : "edit.categories")} className="-mx-2.5 flex flex-wrap gap-x-1">
      {some.map(({ tag, count }) => <TagButton key={tag} tag={tag} count={count} on={chosen.includes(tag)} onClick={() => onChange(chosen.includes(tag) ? chosen.filter((x) => x !== tag) : [...chosen, tag])} />)}
    </div>
  ));
}
