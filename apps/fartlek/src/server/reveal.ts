/**
 * The reveal after a manual sync (docs/decisions/fartlek-race-bid-reveal.md): what the new runs did to the
 * race bid, the prediction for the next race. The bid is taken before and after the sync and the two are compared.
 */
import type { Db } from "./db";
import * as repo from "./repo";
import { ctxFor } from "./analysis";
import { perfData, racePrediction } from "./performance";
import type { ISODate } from "../shared/dates";
import type { Race } from "../shared/types";

export interface Bid { raceId: number; name: string; distanceKm: number; seconds: number }
export interface Reveal { bid: Bid & { before: number; deltaS: number } }

/** The race the bid is for: the next A race, else the next race of any priority. */
export function bidRace<R extends Pick<Race, "date" | "priority">>(races: R[], today: ISODate): R | null {
  const ahead = races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return ahead.find((r) => r.priority === "A") ?? ahead[0] ?? null;
}

export function raceBid(db: Db, userId: number): Bid | null {
  const ctx = ctxFor(db, userId);
  const race = bidRace(repo.listRaces(db, userId), ctx.today);
  if (!race) return null;
  const seconds = racePrediction(ctx, race, perfData(ctx)).current?.seconds;
  return seconds == null ? null : { raceId: race.id, name: race.name, distanceKm: race.distanceKm, seconds: Math.round(seconds) };
}

/** Null unless both bids are for the same race: a changed target race says nothing about the runs. */
export function buildReveal(before: Bid | null, after: Bid | null): Reveal | null {
  if (!before || !after || before.raceId !== after.raceId) return null;
  return { bid: { ...after, before: before.seconds, deltaS: after.seconds - before.seconds } };
}
