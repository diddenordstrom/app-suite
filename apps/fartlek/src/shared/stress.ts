/*
 * A stress test for the planning engine (docs/decisions/fartlek-training-styles.md): made-up runners drawn at random (history,
 * run days, paces, ladders, profile, rhythm), a block planned for each, and the governor's rules checked on every week. Not a
 * picture of real runners like the edge matrix (server/edgecases.ts): a search for inputs that break a rule.
 *
 *   npx tsx src/shared/stress.ts [cases] [seed] [style]   (from apps/fartlek; stress.test.ts runs a fixed sample in `npm run check`)
 *
 * Pure: no database, so thousands of blocks take seconds.
 *
 * What it found (2026-12-13) and what came of it, all in the decision page: quality sessions on days in a row (fixed in `build`
 * and the governor's `canSpace`); blocks that started with a rest week but kept the slack of a tired start and dug deeper block by
 * block (fixed in `floorFor`); long runs in small build weeks bigger than the week (the governor's share now rises toward half the
 * week under 30 km); quality sized from km the run days can't hold (sized from what they hold); three run days in a row with the
 * long run in the middle (the quality session follows the easy long run, `mayFollowLong`). Still open: small weeks whose key
 * sessions alone pass the target (`week.overTarget`), quality in weeks the days hold 85–100 % of (`quality.over`), and a stricter
 * profile that now and then plans a little more load.
 */
import { addDays, weekday, type ISODate } from "./dates";
import { evaluateBlock, floorFor, suggestBlock, tolerance, weekKm, type BlockSeed, type BlockSuggestion } from "./blockplan";
import { NEXT, isTimed, type SuggestItem } from "./nextweek";
import { STYLE_FARTLEK, STYLES, withStyle, type Style } from "./style";
import { withProfile, PROFILE_LEVELS, type ProfileLevel, intensityOf, isKeySession, mayFollowLong, mayPrecedeLong, roomBesideLong, activeGuards } from "./guards";

/** A small seeded random generator (mulberry32), so a failing case can be run again from its seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}

const START: ISODate = "2027-01-04";

export interface StressCase { seed: BlockSeed; profile: ProfileLevel; note: string }

/** One made-up runner and block from `n`: everything a runner can bring, within what the app accepts. */
export function stressCase(n: number): StressCase {
  const r = rng(n * 7919 + 17);
  const level = r.next();
  const base = level < 0.1 ? 0 : level < 0.3 ? r.int(5, 25) : level < 0.8 ? r.int(25, 70) : r.int(70, 150);
  const shape = r.pick(["steady", "erratic", "spike", "break", "rising"] as const);
  const history = Array.from({ length: 12 }, (_, i) => {
    const k = shape === "steady" ? base * (0.9 + r.next() * 0.2)
      : shape === "erratic" ? base * r.next() * 1.6
      : shape === "spike" ? (i === 11 ? base * 1.8 : base)
      : shape === "break" ? (i >= 8 && i <= 10 ? 0 : base)
      : base * (0.6 + i * 0.04);
    return Math.round(k * 10) / 10;
  });
  const weeks = history.map((km, i) => ({ weekStart: addDays(START, (i - 12) * 7), km }));
  const nDays = r.int(1, 7);
  // A Fisher–Yates shuffle: a sort with a random comparator gives other runners on another engine (CI found it).
  const week = [0, 1, 2, 3, 4, 5, 6];
  for (let i = week.length - 1; i > 0; i--) { const j = r.int(0, i); [week[i], week[j]] = [week[j], week[i]]; }
  const days = week.slice(0, nDays).sort((a, b) => a - b);
  const longRunDay = r.pick(days);
  const pace = r.next() < 0.1 ? null : r.int(190, 380);
  const ctl = Math.max(0, base * 1.1 + r.int(-10, 10)), atl = Math.max(0, ctl + r.int(-25, 25));
  const blockWeeks = r.int(1, 6);
  const longest = base > 0 ? Math.round(base * (0.2 + r.next() * 0.3) * 2) / 2 : 0;
  const profile = r.pick(PROFILE_LEVELS);
  const seed = {
    startWeek: START, weeks: blockWeeks, ctl, atl, kmBefore: history.slice(-3), past: [], tolerance: tolerance(weeks),
    runDays: days, longRunDay, threshold: pace ? { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: pace, hr: 170 } : null,
    refs: { thresholdPace: pace, thresholdHr: pace ? 170 : null, zones: null, easyPace: pace ? Math.round(pace * 1.25) : null },
    crossMin: r.next() < 0.2 ? r.int(30, 240) : 0, lighterLast: r.next() < 0.8, lighterFirst: r.next() < 0.15, goalKm: null,
    buildWeeksDone: 0, hardBefore: r.next() < 0.2, longestKm: longest, rung: r.int(0, 5), subRung: r.int(0, 3), shortRung: r.int(0, 3),
    tempoPace: pace && r.next() < 0.3 ? Math.round(pace * 1.08) : null,
  } as BlockSeed;
  return { seed, profile, note: `case ${n}: ${shape} ${base} km, ${nDays} days, pace ${pace ?? "none"}, ${blockWeeks} weeks, ${profile}` };
}

export interface Breach { rule: string; week: ISODate | null; detail: string }

/** The governor's rules on one planned block; every one broken, with where. */
export function checkBlock(c: StressCase, s: BlockSuggestion): Breach[] {
  const out: Breach[] = [];
  const add = (rule: string, week: ISODate | null, detail: string) => out.push({ rule, week, detail });
  const seed = c.seed;
  const ev = evaluateBlock(seed, s.weeks.map((w) => w.items));
  let longestAny = Math.max(seed.longestKm, 0);
  const allRuns: SuggestItem[] = [];
  s.weeks.forEach((w, i) => {
    const runs = w.items.filter((it) => !isTimed(it.type));
    const e = ev.weeks[i];
    // Well-formed items.
    for (const it of w.items) {
      if (!Number.isFinite(it.km) || it.km < 0) add("item.km", w.weekStart, `${it.type} ${it.km}`);
      if (it.date < w.weekStart || it.date > addDays(w.weekStart, 6)) add("item.date", w.weekStart, `${it.type} on ${it.date}`);
      if (!isTimed(it.type) && it.km < 0.5) add("item.tiny", w.weekStart, `${it.type} ${it.km} km`);
      if (!isTimed(it.type) && !seed.runDays.includes(weekday(it.date)) && seed.runDays.length) add("item.offDay", w.weekStart, `${it.type} on ${weekday(it.date)}`);
    }
    // One run a day unless it is a double.
    const byDay = new Map<string, number>();
    for (const it of runs.filter((x) => !x.double)) byDay.set(it.date, (byDay.get(it.date) ?? 0) + 1);
    for (const [d, n] of byDay) if (n > 1) add("day.twoRuns", w.weekStart, `${n} runs on ${d}`);
    // The week holds its target and its cap.
    const km = weekKm(w.items);
    if (km > w.targetKm + 1) add("week.overTarget", w.weekStart, `${km} km against ${w.targetKm}`);
    if (w.role === "build" && w.targetKm > w.cap + 0.5) add("week.overCap", w.weekStart, `${w.targetKm} km against cap ${w.cap}`);
    // The long run: under the spike rule on the longest run so far, and under the ceiling.
    const long = runs.find((it) => it.type === "long");
    if (long && longestAny > 0 && long.km > Math.floor(longestAny * (1 + activeGuards().spike) * 2) / 2 + 0.5 && long.km > NEXT.easyMinKm)
      add("long.spike", w.weekStart, `${long.km} km after a longest of ${longestAny}`);
    if (long && long.km > NEXT.longCeiling.km + 0.01) add("long.ceiling", w.weekStart, `${long.km} km`);
    // Key sessions not on days next to each other, but for the governor's one exception.
    const keys = runs.filter(isKeySession).sort((a, b) => a.date.localeCompare(b.date));
    const quals = runs.filter((it) => it.type === "threshold");
    for (let k = 1; k < keys.length; k++) {
      const a = keys[k - 1], b = keys[k];
      if (addDays(a.date, 1) !== b.date) continue;
      const roomless = !roomBesideLong(seed.runDays, weekday(runs.find((it) => it.type === "long")?.date ?? w.weekStart));
      const ok = (b.type === "long" && mayPrecedeLong(intensityOf(a), intensityOf(b), quals.length)) || (a.type === "long" && mayFollowLong(intensityOf(a), intensityOf(b), roomless));
      if (!ok && seed.runDays.length >= 3) add("hard.adjacent", w.weekStart, `${a.type} ${a.date} then ${b.type} ${b.date}`);
    }
    // The quality budget, a lighter week lighter than the build week before it.
    if (e?.qualityOver) add("quality.over", w.weekStart, `${Math.round(e.qualityShare * 100)} % of the km`);
    const prev = s.weeks[i - 1];
    if (w.role === "lighter" && prev?.role === "build" && w.targetKm > prev.targetKm + 0.5) add("lighter.notLighter", w.weekStart, `${w.targetKm} after ${prev.targetKm}`);
    for (const it of runs) longestAny = Math.max(longestAny, it.km);
    allRuns.push(...runs);
  });
  // Form: the block's deepest build week stays above the floor, or the block says it is too hard.
  if (ev.deepest && ev.state !== "over" && ev.deepest.formPct < floorFor(seed) - 1)
    add("form.deep", ev.deepest.weekStart, `${ev.deepest.formPct} % and called ${ev.state}`);
  if (!allRuns.length && seed.runDays.length && s.weeks.some((w) => w.targetKm > 0)) add("block.empty", null, "no runs planned");
  return out;
}

/** Run `cases` made-up runners from `from`; the breaches by rule, with the first cases that broke each. */
export function stress(cases: number, from = 1, style: Style = STYLE_FARTLEK): { runs: number; errors: { note: string; error: string }[]; byRule: Map<string, string[]>; counts: Map<string, number>; ms: number } {
  const t0 = Date.now();
  const byRule = new Map<string, string[]>(), counts = new Map<string, number>();
  const errors: { note: string; error: string }[] = [];
  for (let n = from; n < from + cases; n++) {
    const c = stressCase(n);
    try {
      withStyle(style, () => {
      const s = withProfile({ level: c.profile }, () => suggestBlock(c.seed));
      const again = withProfile({ level: c.profile }, () => suggestBlock(c.seed));
      const breaches = withProfile({ level: c.profile }, () => checkBlock(c, s));
      if (JSON.stringify(s.weeks) !== JSON.stringify(again.weeks)) breaches.push({ rule: "deterministic", week: null, detail: "two runs differ" });
      // A stricter profile never plans more: no more km, no longer long run, no more quality reps than a looser one on the same runner.
      const sum = (b: BlockSuggestion) => b.weeks.reduce((a, w) => a + weekKm(w.items), 0);
      const longOf = (b: BlockSuggestion) => Math.max(0, ...b.weeks.flatMap((w) => w.items.filter((it) => it.type === "long").map((it) => it.km)));
      const plans = PROFILE_LEVELS.map((level) => withProfile({ level }, () => suggestBlock(c.seed)));
      // Load, not km: a stricter quality budget leaves easier weeks that may hold a little more easy running.
      const load = (b: BlockSuggestion) => evaluateBlock(c.seed, b.weeks.map((w) => w.items)).ctlGain;
      for (let k = 1; k < plans.length; k++) {
        if (load(plans[k]) > load(plans[k - 1]) + 0.5) breaches.push({ rule: "profile.moreLoad", week: null, detail: `${PROFILE_LEVELS[k]} fitness +${load(plans[k])} (${Math.round(sum(plans[k]))} km) against ${PROFILE_LEVELS[k - 1]} +${load(plans[k - 1])} (${Math.round(sum(plans[k - 1]))} km)` });
        if (longOf(plans[k]) > longOf(plans[k - 1]) + 0.5) breaches.push({ rule: "profile.longerLong", week: null, detail: `${PROFILE_LEVELS[k]} ${longOf(plans[k])} km against ${longOf(plans[k - 1])}` });
      }
      for (const b of breaches) {
        const list = byRule.get(b.rule) ?? [];
        if (list.length < 5) list.push(`${c.note}; ${b.week ?? ""} ${b.detail}`);
        byRule.set(b.rule, list);
      }
      for (const b of breaches) counts.set(b.rule, (counts.get(b.rule) ?? 0) + 1);
      });
    } catch (e) {
      errors.push({ note: c.note, error: (e as Error).stack?.split("\n").slice(0, 3).join(" ") ?? String(e) });
    }
  }
  return { runs: cases, errors, byRule, counts, ms: Date.now() - t0 };
}

if (process.argv[1]?.endsWith("stress.ts")) {
  const cases = Number(process.argv[2] ?? 2000), from = Number(process.argv[3] ?? 1);
  const r = stress(cases, from, STYLES[(process.argv[4] ?? "fartlek") as keyof typeof STYLES]);
  console.log(`# Stress: ${r.runs} blocks in ${(r.ms / 1000).toFixed(1)} s, ${r.errors.length} crashed`);
  for (const e of r.errors.slice(0, 10)) console.log(`CRASH ${e.note}\n  ${e.error}`);
  for (const [rule, list] of [...r.byRule].sort((a, b) => (r.counts.get(b[0]) ?? 0) - (r.counts.get(a[0]) ?? 0))) {
    console.log(`\n${rule}: ${r.counts.get(rule)} weeks`);
    for (const x of list) console.log(`  ${x}`);
  }
}
