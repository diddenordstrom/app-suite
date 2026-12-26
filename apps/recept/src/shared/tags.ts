/** Suggested from the start; the user's own come beside them. */
export const FIRST_TAGS = ["snabb", "enkel", "soppa", "pasta", "vego", "fisk", "kyckling", "helg", "storkok"];
export const QUICK = "snabb";
export const QUICK_MINUTES = 30;
export const MAX_TAG = 30;
/** Colours in ui/tokens.css: --tag-1 … --tag-9. */
export const TAG_COLOURS = 9;

/** "#Storkok " → "storkok"; null when it is not a tag. */
export function parseTag(v: string): string | null {
  const tag = v.trim().replace(/^#/, "").toLocaleLowerCase("sv").replace(/\s+/g, "-");
  return tag.length <= MAX_TAG && /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(tag) ? tag : null;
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
