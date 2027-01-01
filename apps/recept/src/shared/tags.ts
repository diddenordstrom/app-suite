/** Suggested from the start; what is added comes beside them. In the app the ones in STEERS are called tags, and the others categories. */
export const FIRST_TAGS = ["snabb", "nödrätt", "soppa", "pasta", "vego", "fisk", "kyckling", "helg", "storkok", "vardag", "protein", "billig", "färskt", "efterrätt", "förrätt"];
/** So simple that it is what one makes when nothing else gets made. For open evenings; suggested for a planned one only when it is EVERYDAY food too. */
export const EASY = "nödrätt";
export const BATCH = "storkok";
/** Doesn't keep until the second week. */
export const FRESH = "färskt";
export const QUICK = "snabb";
export const DESSERT = "efterrätt";
export const STARTER = "förrätt";
/** Goes with a dinner and is never one by itself. */
export const isSide = (r: { tags: string[] }): boolean => r.tags.includes(DESSERT) || r.tags.includes(STARTER);
export const EVERYDAY = "vardag";
/** Suggested first from Monday to Thursday. */
export const WEEKDAY = [QUICK, EVERYDAY];
/** Suggested from Friday to Sunday, first then and never else. */
export const WEEKEND = "helg";
/** What the plan and "Orkar inte" go by: how a household uses a dish. Each has its own; the other tags (categories: what a dish is) are everyone's. */
export const STEERS = [EASY, BATCH, FRESH, WEEKEND, EVERYDAY];
export const steersIn = (tags: string[]): string[] => tags.filter((t) => STEERS.includes(t));
export const sharedIn = (tags: string[]): string[] => tags.filter((t) => !STEERS.includes(t));
export const QUICK_MINUTES = 30;
export const MAX_TAG = 30;
/** Colours in ui/tokens.css for the household's own tags: --tag-1 … --tag-9. The suggested ones have theirs by their place, so new ones go last. */
export const TAG_COLOURS = 9;

/** "#Storkok " → "storkok"; null when it is not a tag. */
export function parseTag(v: string): string | null {
  const tag = v.trim().replace(/^#/, "").toLocaleLowerCase("sv").replace(/\s+/g, "-");
  return tag.length <= MAX_TAG && /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(tag) ? tag : null;
}

/** Tags that stand in a title, also inside a word: "Krämig tomatpasta" is pasta. "snabb" goes by the time instead. */
export function tagsInTitle(title: string, own: string[] = []): string[] {
  const low = title.toLocaleLowerCase("sv");
  return [...new Set([...FIRST_TAGS, ...own])].filter((t) => t !== QUICK && t.length > 2 && low.includes(t.replaceAll("-", " ")));
}

/** "snabb" follows from the time and is never stored when the time is known. */
export const storedTags = (tags: string[], minutes: number | null): string[] => [...new Set(tags)].filter((t) => minutes === null || t !== QUICK);
export const shownTags = (r: { tags: string[]; minutes: number | null }): string[] =>
  r.minutes !== null && r.minutes <= QUICK_MINUTES ? [QUICK, ...r.tags.filter((t) => t !== QUICK)] : r.tags;

/** The same tag always has the same colour, on every phone; with many tags some share one. */
export function tagColour(tag: string): number {
  const first = FIRST_TAGS.indexOf(tag);
  if (first >= 0) return first + 1;
  let sum = 0;
  for (const ch of tag) sum = (sum * 31 + ch.codePointAt(0)!) % 9973;
  return (sum % TAG_COLOURS) + 1;
}
