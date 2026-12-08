import { type Dart, dartLabel, dartScore } from "@/shared/dart";
import { CRICKET_TARGETS, marksOf, type CricketTurn } from "@/shared/cricket";
import type { X01Turn } from "@/shared/x01";

/** "T20, 20, 20" */
export const dartsText = (darts: readonly Dart[]): string => darts.map(dartLabel).join(", ");

/** A checkout route as shown on the pill: "T20 T20 Bull". */
export const routeText = (route: readonly Dart[]): string => route.map(dartLabel).join(" ");

/** One decimal with the locale's separator; a dash when there is nothing to average. */
export function formatDecimal(n: number, hasData = true, locale = "en-GB"): string {
  if (!hasData) return "–";
  return n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Cricket cell: nothing, / (1), X (2), ⊗ (3 or more; the display caps at 3). */
export function markSymbol(marks: number): string {
  return ["", "/", "X", "⊗"][Math.max(0, Math.min(3, Math.floor(marks)))];
}

/** The Cricket targets a player has closed (three marks or more), in board order 20 to 15, then bull. */
export const closedTargets = (marks: Record<number, number>): number[] => CRICKET_TARGETS.filter((t) => (marks[t] ?? 0) >= 3);

/** Points scored by a turn so far in X01, or marks landed in Cricket. */
export const turnTotal = (darts: readonly Dart[], game: "x01" | "cricket"): number =>
  game === "x01" ? darts.reduce((s, d) => s + dartScore(d), 0) : darts.reduce((s, d) => s + (marksOf(d)?.marks ?? 0), 0);

export type LastKey = "match.last.ghost" | "match.last.ghostOut" | "match.last.score" | "match.last.bust" | "match.last.marks" | "match.last.marksPts" | "match.last.none";
export interface LastLine { key: LastKey; params: Record<string, string | number> }

/** Message key and params for the "Förra: …" line. A ghost's turn shows the score, or the route it went out on. */
export function lastLine(name: string, turn: X01Turn | CricketTurn, ghost = false): LastLine {
  if (ghost && "checkout" in turn) {
    return turn.checkout
      ? { key: "match.last.ghostOut", params: { name, route: routeText(turn.darts) } }
      : { key: "match.last.ghost", params: { name, score: turn.scored } };
  }
  const darts = dartsText(turn.darts);
  if (turn.darts.length === 0) return { key: "match.last.none", params: { name } };
  if ("bust" in turn) {
    return turn.bust ? { key: "match.last.bust", params: { name } } : { key: "match.last.score", params: { name, score: turn.scored, darts } };
  }
  if (turn.points > 0) return { key: "match.last.marksPts", params: { name, marks: turn.marks, points: turn.points, darts } };
  return { key: "match.last.marks", params: { name, marks: turn.marks, darts } };
}

export interface LegStat {
  /** 3-dart average (X01) or marks per round (Cricket) for the leg; 0 without darts. */
  value: number;
  hasData: boolean;
  /** Best turn: most points (X01, busts count 0) or most marks (Cricket). */
  best: number;
}

/** Per player stats for one leg's turns. */
export function legStats(turns: readonly (X01Turn | CricketTurn)[], playerCount: number): LegStat[] {
  return Array.from({ length: playerCount }, (_, p) => {
    let darts = 0;
    let sum = 0;
    let best = 0;
    for (const t of turns) {
      if (t.player !== p) continue;
      const v = "bust" in t ? t.scored : t.marks;
      darts += t.darts.length;
      sum += v;
      best = Math.max(best, v);
    }
    return { value: darts ? (sum / darts) * 3 : 0, hasData: darts > 0, best };
  });
}
