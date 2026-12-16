import type { ISODate } from "./dates";

/**
 * The change in the race bid over a window (docs/decisions/fartlek-race-bid-reveal.md): the bid of the first week
 * end inside the window against the bid now. The history only goes back so far, so a long range starts at its
 * earliest point and `since` says where. Null when there is nothing to compare with.
 */
export function bidSince(history: { date: ISODate; seconds: number | null }[], from: ISODate): { from: number; since: ISODate } | null {
  const pts = history.filter((h): h is { date: ISODate; seconds: number } => h.seconds != null);
  const start = pts.find((p) => p.date >= from) ?? null;
  if (!start || start.date === pts.at(-1)?.date) return null;
  return { from: start.seconds, since: start.date };
}
