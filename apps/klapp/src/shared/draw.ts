/**
 * Who gives to whom. A draw is a map from giver to recipient where everyone gives once and gets once, nobody has
 * themselves, and nobody has someone they share a rule with. All of it is worked out from ids, without a server.
 */

/** Sets of people who don't give to each other. It goes both ways. */
export type Rules = string[][];
export type Draw = Map<string, string>;
type Random = () => number;

export const MIN_PEOPLE = 3;
export const MAX_PEOPLE = 40;

const FORBIDDEN = 1e12;
const BOUGHT = 1e6;
const CHANGED = 1e3;

function apart(rules: Rules): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const set of rules) for (const a of set) {
    const s = out.get(a) ?? new Set();
    for (const b of set) if (b !== a) s.add(b);
    out.set(a, s);
  }
  return out;
}

/** The cheapest way to give every row a column of its own (the Hungarian method, O(n³)). */
function assign(cost: number[][]): number[] {
  const n = cost.length;
  const u = new Array<number>(n + 1).fill(0), v = new Array<number>(n + 1).fill(0);
  const rowOf = new Array<number>(n + 1).fill(0), way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    rowOf[0] = i;
    let col = 0;
    const min = new Array<number>(n + 1).fill(Infinity), used = new Array<boolean>(n + 1).fill(false);
    do {
      used[col] = true;
      const row = rowOf[col];
      let delta = Infinity, next = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const c = cost[row - 1][j - 1] - u[row] - v[j];
        if (c < min[j]) { min[j] = c; way[j] = col; }
        if (min[j] < delta) { delta = min[j]; next = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[rowOf[j]] += delta; v[j] -= delta; } else min[j] -= delta;
      }
      col = next;
    } while (rowOf[col] !== 0);
    do { const prev = way[col]; rowOf[col] = rowOf[prev]; col = prev; } while (col);
  }
  const out = new Array<number>(n);
  for (let j = 1; j <= n; j++) out[rowOf[j] - 1] = j - 1;
  return out;
}

/** How many people have each other. */
const mutual = (d: Draw) => [...d].filter(([a, b]) => d.get(b) === a).length;

/** The cheapest draw that follows the rules, ties broken by chance and then by the fewest who have each other. */
function cheapest(ids: string[], rules: Rules, price: (giver: string, to: string) => number, random: Random): Draw | null {
  const no = apart(rules);
  let best: Draw | null = null, bestMutual = Infinity;
  for (let i = 0; i < 25 && bestMutual > 0; i++) {
    const cols = assign(ids.map((a) => ids.map((b) => (a === b || no.get(a)?.has(b) ? FORBIDDEN : price(a, b) + random()))));
    if (ids.some((a, r) => a === ids[cols[r]] || no.get(a)?.has(ids[cols[r]]))) return null;
    const d: Draw = new Map(ids.map((a, r) => [a, ids[cols[r]]]));
    const m = mutual(d);
    if (m < bestMutual) { best = d; bestMutual = m; }
  }
  return best;
}

/** A new draw, or null when the rules leave no way to do it. */
export function draw(ids: string[], rules: Rules, random: Random = Math.random): Draw | null {
  if (ids.length < 2) return null;
  const no = apart(rules);
  // Shuffling until one fits makes every draw that fits as likely as the next.
  for (let i = 0; i < 2000; i++) {
    const to = [...ids];
    for (let j = to.length - 1; j > 0; j--) { const k = Math.floor(random() * (j + 1)); [to[j], to[k]] = [to[k], to[j]]; }
    if (ids.some((a, j) => a === to[j] || no.get(a)?.has(to[j]))) continue;
    const d: Draw = new Map(ids.map((a, j) => [a, to[j]]));
    if (mutual(d) === 0) return d;
  }
  // Few people or many rules: search for one instead.
  return cheapest(ids, rules, () => 0, random);
}

/**
 * The draw for `ids` (someone has left or joined since `current`) that changes the fewest slips, and before that the
 * fewest of those who have already bought their gift. Null when the rules leave no way to do it.
 */
export function repair(ids: string[], rules: Rules, current: Draw, bought: ReadonlySet<string>, random: Random = Math.random): Draw | null {
  if (ids.length < 2) return null;
  return cheapest(ids, rules, (a, b) => {
    const had = current.get(a);
    if (had === undefined || had === b) return 0;
    return CHANGED + (bought.has(a) ? BOUGHT : 0);
  }, random);
}

/** Why a set of rules can't work: someone has nobody left to give to, or it doesn't add up as a whole. Null when it can. */
export function problem(ids: string[], rules: Rules): { stuck: string | null } | null {
  const no = apart(rules);
  const stuck = ids.find((a) => ids.every((b) => a === b || no.get(a)?.has(b)));
  if (stuck !== undefined) return { stuck };
  return cheapest(ids, rules, () => 0, Math.random) ? null : { stuck: null };
}
