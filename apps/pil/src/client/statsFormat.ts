import type { GhostSpec, MatchConfig } from "@/shared/api";
import type { StatMatch } from "@/shared/stats";
import { playMatch } from "./match/play";
import { t } from "./i18n";

/** A number with fixed decimals and the locale's separator ("47,3"). */
export const fmtNum = (n: number, digits: number, locale: string): string =>
  n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** "+3,2", "−0,4" (a real minus sign) or "±0,0" when the shown number rounds to zero. */
export function fmtDelta(delta: number, digits: number, locale: string): string {
  const shown = fmtNum(Math.abs(delta), digits, locale);
  if (Number(shown.replace(",", ".").replace(/\s/g, "")) === 0) return `±${shown}`;
  return `${delta > 0 ? "+" : "−"}${shown}`;
}

/** A whole-number percentage for 0–1 shares. */
export const sharePct = (share: number): number => Math.round(share * 100);

/** Y range and gridlines for a chart: every value (and the reference) fits, ends land on `step` multiples. */
export function chartScale(values: readonly number[], step: number, floor?: number): { lo: number; hi: number; ticks: number[] } {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return { lo: 0, hi: step, ticks: [0, step] };
  let lo = Math.floor(Math.min(...finite) / step) * step;
  let hi = Math.ceil(Math.max(...finite) / step) * step;
  if (floor !== undefined) lo = Math.max(floor, lo);
  if (hi === lo) hi = lo + step;
  // Keep 3-5 gridlines: widen the step when the range is tall.
  let s = step;
  while ((hi - lo) / s > 5) s *= 2;
  lo = Math.floor(lo / s) * s;
  hi = Math.ceil(hi / s) * s;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += s) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}

/** Equal spacing from left to right; a lone point sits in the middle. */
export const pointX = (i: number, n: number, left: number, right: number): number =>
  n < 2 ? (left + right) / 2 : left + ((right - left) * i) / (n - 1);

/** Value to y, higher values higher up (smaller y). */
export const pointY = (v: number, lo: number, hi: number, top: number, bottom: number): number =>
  bottom - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * (bottom - top);

/** Index of the x closest to `x`; -1 for an empty list. */
export function nearestIndex(xs: readonly number[], x: number): number {
  let best = -1;
  let dist = Infinity;
  xs.forEach((v, i) => {
    const d = Math.abs(v - x);
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}

/** Whole calendar days from `ts` to `now` (0 = today, 1 = yesterday), in the device's time zone. */
export function daysAgo(ts: number, now: number): number {
  const a = new Date(ts);
  const b = new Date(now);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

/** "2 dec" / "2 Dec"; the year is added for another year than `now`'s. Locale abbreviation dots are dropped. */
export function shortDate(ts: number, now: number, locale: string): string {
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear();
  return new Date(ts)
    .toLocaleDateString(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .replace(/\./g, "");
}

/** "Spöket" or "Spöket i toppform". */
export const ghostName = (g: Pick<GhostSpec, "label">): string => t(g.label === "best" ? "match.ghost.best" : "match.ghost");

/** Names of every participant in match order; guests by their own name. */
export const participantNames = (m: Pick<MatchConfig, "players">, nameOf: (playerId: string) => string | undefined, fallback: (n: number) => string): string[] =>
  m.players.map((p, i) => ("guest" in p ? p.guest : "ghost" in p ? ghostName(p.ghost) : (nameOf(p.playerId) ?? fallback(i + 1))));

/** Legs won per player (replayed from the events). */
export function legsWon(m: MatchConfig): number[] {
  return playMatch(m).state.legsWon;
}

/** "3–1": the winner's legs first, then the best of the others'. No winner: the plain legs, "1–1". */
export function scoreLine(legs: readonly number[], winner: number | null): string {
  if (winner === null) return legs.join("–");
  const others = legs.filter((_, i) => i !== winner);
  return `${legs[winner]}–${others.length ? Math.max(...others) : 0}`;
}

export type Headline =
  | { key: "stats.beat"; params: { winner: string; loser: string } }
  | { key: "stats.won"; params: { winner: string } }
  | { key: "stats.noWinner"; params: { names: string } };

/** The title of a finished match in the lists: "Sam slog Alex" for two, "Kim vann" for more; shared logic returns keys. */
export function headline(names: readonly string[], winner: number | null): Headline {
  if (winner === null || winner >= names.length) return { key: "stats.noWinner", params: { names: names.join(" · ") } };
  if (names.length === 2) return { key: "stats.beat", params: { winner: names[winner], loser: names[1 - winner] } };
  return { key: "stats.won", params: { winner: names[winner] } };
}

/** Finished matches, the latest started first (a match is dated by when it began). */
export function recentFinished<T extends Pick<StatMatch, "finishedAt" | "startedAt">>(matches: readonly T[], n: number): T[] {
  return matches
    .filter((m) => m.finishedAt !== null)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, n);
}

/** The subject's own result: their legs first, then the best of the others', "2–1" (a loss reads "1–2"). */
export function ownScore(legs: readonly number[], index: number): string {
  const others = legs.filter((_, i) => i !== index);
  return `${legs[index]}–${others.length ? Math.max(...others) : 0}`;
}
