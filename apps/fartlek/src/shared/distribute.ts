/*
 * The distributor (docs/decisions/fartlek-training-styles.md): spends a week's budget the way a training style says. One generic
 * reading of a style's data, never code per style; the governor (governor.ts) gives the budget and clips what comes out.
 *
 * Step 3 moved the style's part of the long run here, step 4 the choice of quality sessions. Both read Fartlek's style
 * (`STYLE_FARTLEK`) and its knobs; the race phase's blueprints and the long-run track are still Fartlek's own code.
 */
import { longFor, longRun, type WeekSeed } from "./nextweek";
import { tune } from "./tuning";
import { inTrackSpan, offTrackBase, railLong, RACE_PLAN, trackLong, wipOf, type LongTrack } from "./raceplan";
import type { BlockSeed } from "./blockplan";
import type { Volume } from "./governor";
import { LONG_DAY_SHARE } from "./governor";

/** What the style's long run needs to know about the week. */
export interface LongCtx {
  seed: BlockSeed;
  v: Volume;
  /** The week before's km (0 for the first week). */
  prevKm: number;
  ws: Pick<WeekSeed, "weekStart">;
  /** The longest long run so far, and the longest run of any kind. */
  longest: number;
  any: number;
  track: LongTrack | null;
}

/**
 * The style's long run for a week: `base` from its ladder (one step on the longest long run, held by the governor's spike rule and
 * ceilings inside `longRun`), its share of the week, the marathon's long-run track; `asked`, the share of the week it asks for
 * (the governor's `guardLongKm` allows up to half); `cap`, the style's own limits (a half's long run stays a half's, the peak
 * held near the race). The governor decides a recovery week's long run instead of `base`.
 */
export function styleLong(c: LongCtx): { base: number | null; asked: number; marathon: boolean; cap: (km: number | null) => number | null } {
  const { seed, v, ws, longest, any, track } = c;
  const fullKm = v.fullKm ?? v.km;
  // A marathon plan's build and race-phase weeks may give the long run more of the week (docs/decisions/fartlek-long-run-ceiling.md);
  // a week on its long-run track takes the track's run, up to half of the week (docs/decisions/fartlek-marathon-long-run-plan.md).
  const marathon = seed.phase?.race.kind === "marathon" || !!seed.track;
  const share = v.role === "build" && (marathon || (seed.longShareFrom != null && ws.weekStart >= seed.longShareFrom)) ? RACE_PLAN.marathonLongShare : 0;
  // The lighter week before the taper keeps its long run at the share of the week it keeps (`beforeTaper` at most): a week stepped
  // down to 75 % takes its long run down with it (docs/decisions/fartlek-peak-line.md).
  const preShare = v.preTaper ? Math.min(tune().lighter.beforeTaper, c.prevKm > 0 ? v.km / c.prevKm : tune().lighter.beforeTaper) : undefined;
  const long = longRun(longest, v.lighter, seed.refs.easyPace, any, marathon, preShare);
  const wip = seed.track ? wipOf(ws.weekStart, seed.track.raceDate) : seed.phase ? wipOf(ws.weekStart, seed.phase.race.date) : null;
  const entry = track && wip != null && v.role === "build" ? track.at(wip) : null;
  const onRail = track && wip != null && v.role === "build" && !entry;
  const base = long && entry ? trackLong(entry, long.km, fullKm)
    : long && onRail ? railLong(inTrackSpan(track, wip!) ? offTrackBase(long.km, fullKm, longest) : longFor(long.km, fullKm, longest, v.lighter, share), long.km, fullKm, longest, track.stepNeed(wip!))
    // The lighter week before the taper keeps its long run at `TUNE.lighter.beforeTaper` of the longest (`long`), not at the week's usual share.
    : long ? longFor(long.km, fullKm, longest, v.lighter && !v.preTaper, share) : null;
  // A marathon plan's build week asks for its 40 % (`share`), a week on the long-run track or right before the taper for half.
  const asked = Math.max(share, entry || v.preTaper ? LONG_DAY_SHARE.key : 0);
  const cap = (km: number | null) => {
    if (km == null) return null;
    // A half's long run stays a half's (docs/decisions/fartlek-peak-line.md): the marathon ceiling is far past what a half needs.
    const half = (seed.phase?.race.kind ?? seed.raceKind ?? seed.farRaceKind) === "half";
    if (half) km = Math.min(km, RACE_PLAN.halfLongMaxKm);
    // The long-run peak is held, not raised, in the build weeks close to the race (docs/decisions/fartlek-race-plan-skeleton.md).
    if (seed.phase && v.role === "build" && longest > 0) {
      const w = wipOf(ws.weekStart, seed.phase.race.date), h = RACE_PLAN.longPeak[seed.phase.race.kind];
      if (w >= h.holdTo && w <= h.holdFrom) km = Math.min(km, longest);
    }
    return km;
  };
  return { base, asked, marathon, cap };
}
