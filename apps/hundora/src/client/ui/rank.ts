/** Where a book lands in a ranked list. */

/** The place something dragged `dy` from place `from` is over. */
export const placeAt = (from: number, dy: number, row: number, total: number) => Math.max(0, Math.min(total - 1, from + Math.round(dy / row)));

/** The list with `id` at `place`; places outside the list are its ends. */
export function moved<T>(list: T[], id: T, place: number): T[] {
  const rest = list.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, place)), 0, id);
  return rest;
}
