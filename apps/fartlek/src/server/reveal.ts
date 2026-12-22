/**
 * The reveal after a manual sync (docs/decisions/fartlek-race-bid-reveal.md): what the new runs did to the
 * race bid, the prediction for the next race. The bid is taken before and after the sync and the two are compared.
 */
import type { Db } from "./db";
import * as repo from "./repo";
import { ctxFor, loadSeries } from "./analysis";
import { ensureEfforts, listDistanceEfforts, listRunSummaries } from "./efforts";
import { longestOf, pbsOf, type Longest, type Pb } from "../shared/runchanges";
import { perfData, racePrediction, racePredictions, type PerfData } from "./performance";
import { BID_DISTANCES, bidRaceKey } from "../shared/bid";
import type { Ctx } from "./analysis";
import type { ISODate } from "../shared/dates";
import type { Race } from "../shared/types";

export interface Bid { raceId: number; name: string; distanceKm: number; seconds: number }
export interface BidChange extends Bid { before: number; deltaS: number }
export interface Reveal { bid: BidChange | null; pbs: Pb[]; longest: Longest | null; fitness: { before: number; after: number } | null }
/** What is compared across a sync: the bid and the fitness (CTL). */
export interface Snapshot { bid: Bid | null; ctl: number | null }

/** The race the bid is for: the next A race, else the next race of any priority. */
export function bidRace<R extends Pick<Race, "date" | "priority">>(races: R[], today: ISODate): R | null {
  const ahead = races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return ahead.find((r) => r.priority === "A") ?? ahead[0] ?? null;
}

export function raceBid(db: Db, userId: number): Bid | null {
  const ctx = ctxFor(db, userId);
  const race = bidRace(repo.listRunRaces(db, userId), ctx.today);
  if (!race) return null;
  const seconds = racePrediction(ctx, race, perfData(ctx)).current?.seconds;
  return seconds == null ? null : { raceId: race.id, name: race.name, distanceKm: race.distanceKm, seconds: Math.round(seconds) };
}

/** Null unless both bids are for the same race: a changed target race says nothing about the runs. */
export function bidChange(before: Bid | null, after: Bid | null): BidChange | null {
  if (!before || !after || before.raceId !== after.raceId) return null;
  return { ...after, before: before.seconds, deltaS: after.seconds - before.seconds };
}

export function snapshot(db: Db, userId: number): Snapshot {
  const ctx = ctxFor(db, userId);
  return { bid: raceBid(db, userId), ctl: loadSeries(ctx, 2).at(-1)?.ctl ?? null };
}

/** Everything the runs of a sync changed, against the snapshot taken before it. Null when there is nothing to show. */
export function revealOf(db: Db, userId: number, before: Snapshot, newRunIds: string[]): Reveal | null {
  ensureEfforts(db, userId); // the new runs' efforts, so the bid and the bests see them
  const after = snapshot(db, userId);
  const runs = newRunIds.flatMap((id) => repo.getActivity(db, userId, id) ?? []);
  const all = listDistanceEfforts(db, userId);
  const best = new Map<number, Pb>();
  for (const a of runs) for (const pb of pbsOf(a.id, a.date, all)) if (!best.has(pb.distanceM) || pb.timeS < best.get(pb.distanceM)!.timeS) best.set(pb.distanceM, pb);
  const top = [...runs].sort((x, y) => y.distanceM - x.distanceM)[0];
  const longest = top ? longestOf(top, listRunSummaries(db, userId)) : null;
  const fitness = before.ctl != null && after.ctl != null && Math.round(before.ctl) !== Math.round(after.ctl) ? { before: Math.round(before.ctl), after: Math.round(after.ctl) } : null;
  const reveal: Reveal = { bid: bidChange(before.bid, after.bid), pbs: [...best.values()].sort((x, y) => x.distanceM - y.distanceM), longest, fitness };
  return reveal.bid || reveal.pbs.length || reveal.longest || reveal.fitness ? reveal : null;
}

/**
 * The bid card on Utveckling: the four standard distances, and the race first when it is none of them, each with its bid now and
 * weekly history. `raceKey` says which item is the race. Null when no distance has a bid yet.
 */
export function bidView(ctx: Ctx, d: PerfData) {
  const race = bidRace(repo.listRunRaces(ctx.db, ctx.userId), ctx.today);
  const raceKey = bidRaceKey(race?.distanceKm ?? null);
  // The standard distances go through the same prediction as a race; they only need a distance and an id.
  const asRaces = BID_DISTANCES.map((x, i) => ({ id: -(i + 1), name: x.key, date: ctx.today, distanceKm: x.km, goalSeconds: null, priority: "C" }) as Race);
  const own = race && raceKey === "race";
  const preds = racePredictions(ctx, d, [...(own ? [race] : []), ...asRaces]);
  const list = [...(own ? [{ key: "race", km: race.distanceKm }] : []), ...BID_DISTANCES.map((x) => ({ key: x.key as string, km: x.km }))];
  const items = preds.flatMap((p, i) => (p.current ? [{ key: list[i]!.key, distanceKm: list[i]!.km, seconds: Math.round(p.current.seconds), history: p.history }] : []));
  return items.length ? { race: race ? { id: race.id, name: race.name, date: race.date, distanceKm: race.distanceKm } : null, raceKey, items } : null;
}
