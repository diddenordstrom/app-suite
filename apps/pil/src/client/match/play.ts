import type { MatchConfig } from "@/shared/api";
import { playCricket, type CricketState } from "@/shared/cricket";
import type { PlayerRef } from "@/shared/match";
import { playerRefs as refsOf, replayX01 } from "@/shared/ghost";
import type { X01State } from "@/shared/x01";

export type Played = { game: "x01"; state: X01State } | { game: "cricket"; state: CricketState };

export const playerRefs = (m: MatchConfig): PlayerRef[] => refsOf(m.players);

/** Replays the event list; the event list is the only truth. */
export function playMatch(m: MatchConfig): Played {
  const players = playerRefs(m);
  if (m.game === "cricket") return { game: "cricket", state: playCricket({ legsToWin: m.legsToWin, players }, m.events) };
  return { game: "x01", state: replayX01(m) };
}

/** "Alex 321 · Sam 401" (remaining) or "Alex 60 · Sam 45" (points) for the Continue card. */
export function scoreSummary(m: MatchConfig, names: string[]): string {
  const p = playMatch(m);
  const scores = p.game === "x01" ? p.state.remaining : p.state.points;
  return names.map((n, i) => `${n} ${scores[i]}`).join(" · ");
}

