/** The cards that are drawn from. Chance alone decides: nothing here knows what anybody likes. */
export const REDRAWS = 2;
/** As many as fit side by side in a hand. */
export const HAND = 7;

export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** How many times one may draw again: twice, but never the same book, so fewer from a short list. */
export const redrawsLeft = (books: number, drawn: number) => Math.max(0, Math.min(REDRAWS + 1, books) - drawn);
