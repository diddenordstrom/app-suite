import { addDays, type ISODate } from "./dates";
import { isTimed, type SuggestItem } from "./nextweek";
import { half } from "./num";

/*
 * Sessions the runner keeps through a block's re-plan (docs/decisions/fartlek-block-planner.md). The engine plans the
 * weeks as usual; the kept sessions then go in on their days, and the engine's week bends around them: what it had on a
 * kept day goes, no other hard session sits the day before or after a kept hard one, one long run a week, and the easy
 * runs give back the km a kept session adds. A kept session itself is never changed: if the week still ends up heavy,
 * the week's word says so.
 */

/** The shortest easy run the merge shrinks one to. */
export const KEEP_EASY_MIN = 3;

const hard = (it: SuggestItem) => it.type === "threshold" || it.type === "fartlek" || it.type === "long";
const sameKind = (a: SuggestItem, b: SuggestItem) => isTimed(a.type) === isTimed(b.type);
const toEasy = (it: SuggestItem, km = it.km): SuggestItem => ({ ...it, type: "easy", km: Math.max(KEEP_EASY_MIN, half(km)), steps: null, blueprint: null });
const runKm = (items: SuggestItem[]) => items.filter((it) => !isTimed(it.type)).reduce((s, it) => s + it.km, 0);

/** One week: the engine's `items` with the `kept` sessions put in. */
export function mergeKept(items: SuggestItem[], kept: SuggestItem[]): SuggestItem[] {
  if (!kept.length) return items;
  const keptDays = new Set(kept.map((k) => k.date));
  // What the engine had on a kept day, of the same kind (a run for a run, gym or other sport for one), makes way.
  let out = items.filter((it) => !kept.some((k) => k.date === it.date && sameKind(k, it)));
  const removedKm = runKm(items) - runKm(out);
  // No other hard session the day before or after a kept hard one.
  const hardNear = new Set(kept.filter(hard).flatMap((k) => [addDays(k.date, -1), addDays(k.date, 1)]));
  // One long run a week: a kept long run makes the engine's an easy run of at most half its length.
  const keptLong = kept.find((k) => k.type === "long");
  out = out.map((it) => {
    if (keptLong && it.type === "long") return toEasy(it, Math.min(it.km, keptLong.km / 2));
    if (hard(it) && hardNear.has(it.date)) return toEasy(it, it.type === "long" ? it.km / 2 : it.km);
    return it;
  });
  // The km a kept session adds come off the engine's easy runs, last first, never under the shortest.
  let extra = runKm(kept) - removedKm - (runKm(items) - removedKm - runKm(out));
  if (extra > 0) {
    out = [...out].reverse().map((it) => {
      if (extra <= 0 || it.type !== "easy" || keptDays.has(it.date)) return it;
      const km = Math.max(KEEP_EASY_MIN, half(it.km - extra));
      extra -= it.km - km;
      return { ...it, km };
    }).reverse();
  }
  return [...out, ...kept].sort((a, b) => a.date.localeCompare(b.date));
}

/** Every week of a plan, each with the kept sessions of its own week (`kept[i]` for week `i`). */
export const mergeKeptWeeks = (weeks: SuggestItem[][], kept: SuggestItem[][]): SuggestItem[][] =>
  weeks.map((items, i) => mergeKept(items, kept[i] ?? []));

/** A posted week without what stands on a kept day (the kept sessions stay in the database as they are). */
export const withoutKept = (items: SuggestItem[], kept: { date: ISODate; type: string }[]): SuggestItem[] =>
  items.filter((it) => !kept.some((k) => k.date === it.date && (k.type === "cross" || k.type === "strength") === isTimed(it.type)));
