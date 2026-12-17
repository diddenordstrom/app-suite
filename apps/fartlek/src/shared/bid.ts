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

/** The standard distances the bid card can switch between (docs/decisions/fartlek-race-bid-reveal.md). */
export const BID_DISTANCES = [
  { key: "5k", km: 5 }, { key: "10k", km: 10 }, { key: "half", km: 21.0975 }, { key: "marathon", km: 42.195 },
] as const;
export type BidDistanceKey = (typeof BID_DISTANCES)[number]["key"];

/**
 * Which item of the card is the race: a standard distance when the race is one (within 0.5 km), else "race" as an item of its
 * own. Null without a race.
 */
export function bidRaceKey(raceKm: number | null): BidDistanceKey | "race" | null {
  if (raceKm == null) return null;
  return BID_DISTANCES.find((d) => Math.abs(d.km - raceKm) <= 0.5)?.key ?? "race";
}
