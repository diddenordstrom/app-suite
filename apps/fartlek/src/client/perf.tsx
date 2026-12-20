import { useState, type ComponentProps } from "react";
import { Link } from "react-router-dom";
import { Badge, LineChart, SegmentedControl, Stat, type LineSeries } from "./ui";
import { fmtDay } from "./bits";
import { locale, t } from "./i18n";
import { useFmt } from "./prefs";
import { LOW_D_PRIME_M, TABLE_DURATIONS, type CurvePoint, type DistanceBest, type DistanceBestRow } from "@/shared/bestefforts";
import { fmtClock } from "@/shared/format";
import type { BestEffortsData, CsTest, CsView, CurveCompare, RacePredictionData, Vo2maxData } from "./types";
import type { Estimate } from "@/shared/bestefforts";

/* Best efforts, automatic critical speed and the race prediction (docs/decisions/fartlek-best-efforts.md). */

type Fmt = ReturnType<typeof useFmt>;
type LineChartProps = ComponentProps<typeof LineChart>;

/** "1 min", "20 min", "1 h", "1 h 30" for a duration in seconds. */
export function durationLabel(s: number): string {
  if (s < 3600) return t("best.min", { n: Math.round(s / 60) });
  // Round to whole minutes first, so 1 h 59.6 min reads "2 h", not "1 h 60".
  const mins = Math.round(s / 60), h = Math.floor(mins / 60), m = mins % 60;
  return m ? t("best.hMin", { h, m }) : t("best.h", { h });
}
const paceOnly = (fmt: Fmt, s: number | null | undefined) => fmt.pace(s).split("/")[0];

function periodName(c: CurveCompare, which: "current" | "previous"): string {
  if (c.kind === "rolling") return which === "current" ? t("best.last6w") : t("best.prev6w");
  const name = which === "current" ? c.currentName : c.previousName;
  const kind = which === "current" ? c.currentKind : c.previousKind;
  return name || (kind ? t(`block.kind.${kind}` as never) : which === "current" ? t("best.thisBlock") : t("best.prevBlock"));
}

/** The best-effort durations shown as tiles on Utveckling's speed card. */
const TILE_DURATIONS = [60, 300, 1200, 3600];

/**
 * Critical speed counts as a key figure only when it rests on something: a test, or hard efforts that span
 * enough (D′ at least LOW_D_PRIME_M) and fit the model well. Otherwise it is a line saying what would sharpen it.
 */
export const csReliable = (cs: CsView | null) => !!cs && (cs.source === "test" || (!!cs.auto && cs.auto.dPrimeM >= LOW_D_PRIME_M && (cs.auto.r2 ?? 0) >= 0.9));

/**
 * Utveckling's "Fart och bästa insatser": best pace at a few durations in the current block (or 6 weeks)
 * against the one before, critical speed when it can be trusted, and the full curve, table and the critical
 * speed details behind one button (docs/decisions/fartlek-period-stats.md).
 */
export function SpeedCard({ best, cs, olderTest, thresholdPace }: { best: BestEffortsData; cs: CsView | null; olderTest: CsTest | null; thresholdPace: number | null | undefined }) {
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const cmp = best.block ?? best.rolling;
  const at = (c: CurvePoint[], d: number) => c.find((p) => p.durationS === d) ?? null;
  const reliable = csReliable(cs);
  const tiles = TILE_DURATIONS.map((d) => ({ d, cur: at(cmp.currentCurve, d), prev: at(cmp.previousCurve, d) })).filter((x) => x.cur || x.prev);
  return (
    <>
      <p className="mb-3 text-xs text-muted-foreground">{t("speed.sub", { current: periodName(cmp, "current"), previous: periodName(cmp, "previous") })}</p>
      {tiles.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map(({ d, cur, prev }) => {
            const diff = cur && prev ? cur.paceSecPerKm - prev.paceSecPerKm : null;
            return (
              <div key={d} className="rounded-md border border-border px-3 py-2">
                <div className="text-xs text-muted-foreground">{durationLabel(d)}</div>
                <div className="text-lg font-semibold tabular-nums">
                  {cur ? <Link className={LINK} to={runPath(cur.activityId, `t${cur.durationS}`)} title={fmtDay(cur.date)}>{paceOnly(fmt, cur.paceSecPerKm)}</Link> : "–"}
                  <span className="ml-0.5 text-xs font-normal text-muted-foreground">/{fmt.unit}</span>
                </div>
                <div className={`text-xs tabular-nums ${diff == null || diff === 0 ? "text-muted-foreground" : diff < 0 ? "text-success" : "text-warning"}`}>
                  {diff == null ? (cur ? t("speed.noPrev") : t("speed.noCur")) : `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${Math.abs(diff)} s`}
                </div>
              </div>
            );
          })}
        </div>
      ) : <p className="py-4 text-center text-sm text-muted-foreground">{best.pending ? t("best.extracting") : t("best.empty")}</p>}
      {best.distances.length > 0 && <DistanceTable rows={best.distances} current={periodName(cmp, "current")} />}
      <div className="mt-3 border-t border-border pt-3">
        {reliable && cs ? (
          <div className="grid grid-cols-2 gap-4">
            <Stat label={t("cs.title")} value={fmt.pace(cs.paceSecPerKm)} sub={`D′ ${Math.round(cs.dPrimeM)} m`} />
            <Stat label={t("cs.window")} value={<span className="whitespace-nowrap">{paceOnly(fmt, cs.zones.firstThreshold.pace)}<span className="mx-0.5 text-muted-foreground">→</span>{paceOnly(fmt, cs.zones.cs)}</span>} sub={t("cs.windowSub")} />
          </div>
        ) : <p className="text-sm text-muted-foreground">{t("speed.csUnsure")}</p>}
      </div>
      <button type="button" className="mt-3 inline-flex h-9 items-center rounded-full border border-border px-3 text-sm hover:bg-muted" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("speed.less") : t("speed.more")}
      </button>
      {open && (
        <div className="mt-4 space-y-6">
          <BestPaceCard best={best} />
          {cs ? <CsBody cs={cs} olderTest={olderTest} thresholdPace={thresholdPace} /> : <p className="text-sm text-muted-foreground">{t("cs.emptyAuto")}</p>}
        </div>
      )}
    </>
  );
}

export const distanceName = (m: number) => m === 21097.5 ? t("speed.dist.half") : m === 42195 ? t("speed.dist.marathon") : m < 1000 ? `${m} m` : `${m / 1000} km`;
/** A best effort is a link to the run it was made in; `mark` says which stretch the run's curves should shade (the effort page's `hl` parameter). */
const LINK = "underline decoration-dotted underline-offset-4 hover:decoration-solid";
const runPath = (activityId: string, mark?: string) => `/activities/${encodeURIComponent(activityId)}${mark ? `?hl=${mark}` : ""}`;
const effortLink = (b: DistanceBest, distanceM: number | null, className = "") => (
  <Link className={`${LINK} ${className}`} to={runPath(b.activityId, distanceM == null ? undefined : `d${distanceM}`)} title={fmtDay(b.date)}>{fmtClock(b.timeS)}</Link>
);

/**
 * Fastest real time per distance in the compared period and ever, and the fastest grade-adjusted time ever
 * (docs/decisions/fartlek-best-efforts.md). A period time that equals the record gets the PB badge.
 */
function DistanceTable({ rows, current }: { rows: DistanceBestRow[]; current: string }) {
  return (
    <div className="mt-4">
      <div className="text-sm font-semibold">{t("speed.dist.title")}</div>
      <p className="text-xs text-muted-foreground">{t("speed.dist.sub")}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-1 pr-2 text-left font-medium">{t("speed.dist.distance")}</th>
              <th className="px-2 py-1 text-right font-medium">{current}</th>
              <th className="px-2 py-1 text-right font-medium">{t("speed.dist.record")}</th>
              <th className="py-1 pl-2 text-right font-medium">{t("speed.dist.gap")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const pb = r.current && r.current.timeS <= r.allTime.timeS;
              return (
                <tr key={r.distanceM} className="border-b border-border last:border-0">
                  <td className="py-1 pr-2">{distanceName(r.distanceM)}</td>
                  <td className="px-2 py-1 text-right font-medium">{r.current ? <>{pb && <Badge className="mr-1.5">{t("best.pb")}</Badge>}{effortLink(r.current, r.distanceM)}</> : "–"}</td>
                  <td className="px-2 py-1 text-right">{effortLink(r.allTime, r.distanceM)}<div className="text-[11px] text-muted-foreground">{fmtDay(r.allTime.date, { day: "numeric", month: "short", year: "numeric" })}</div></td>
                  <td className="py-1 pl-2 text-right text-muted-foreground">{r.allTimeGap ? effortLink(r.allTimeGap, null) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BestPaceCard({ best }: { best: BestEffortsData }) {
  const fmt = useFmt();
  const [kind, setKind] = useState<"block" | "rolling">(best.block ? "block" : "rolling");
  const cmp = kind === "block" && best.block ? best.block : best.rolling;
  const lx = (p: CurvePoint) => Math.log(p.durationS);
  const pts = (c: CurvePoint[]) => c.map((p) => ({ x: lx(p), y: p.paceSecPerKm }));
  const xs = best.allTime.map(lx);
  const series: LineSeries[] = [
    { key: "all", label: t("best.allTime"), color: "var(--muted-foreground)", points: pts(best.allTime), dashedFrom: xs[0] },
    { key: "prev", label: periodName(cmp, "previous"), color: "var(--period-before)", points: pts(cmp.previousCurve), dashedFrom: cmp.previousCurve.length ? lx(cmp.previousCurve[0]) : undefined },
    { key: "cur", label: periodName(cmp, "current"), color: "var(--period-now)", dots: true, points: pts(cmp.currentCurve) },
  ];
  // The static GAP explanation lives in the ⓘ; only say something when this data is the exception.
  const gapNote = best.gapShare == null || best.gapShare === 1 ? null : best.gapShare === 0 ? t("best.gapNone") : t("best.gapSome", { pct: Math.round(best.gapShare * 100) });
  const at = (c: CurvePoint[], d: number) => c.find((p) => p.durationS === d) ?? null;

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {periodName(cmp, "current")} · {fmtDay(cmp.current.from, { day: "numeric", month: "short" })}–{fmtDay(cmp.current.to, { day: "numeric", month: "short" })}
          {" "}{t("best.vs")} {periodName(cmp, "previous")} · {fmtDay(cmp.previous.from, { day: "numeric", month: "short" })}–{fmtDay(cmp.previous.to, { day: "numeric", month: "short" })}
        </p>
        {best.block && (
          <SegmentedControl aria-label={t("best.compareWith")} value={kind} onChange={setKind}
            options={[{ value: "block", label: t("best.prevBlock") }, { value: "rolling", label: t("best.prev6w") }]} />
        )}
      </div>
      {best.allTime.length ? (
        <>
          <LineChart height={200} invert yTime directLabels={false} xFormat={(x) => durationLabel(Math.exp(x))} yFormat={(v) => paceOnly(fmt, v)} series={series} />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-1 pr-2 text-left font-medium">{t("best.duration")}</th>
                  <th className="px-2 py-1 text-right font-medium">{periodName(cmp, "current")}</th>
                  <th className="px-2 py-1 text-right font-medium">{periodName(cmp, "previous")}</th>
                  <th className="px-2 py-1 text-right font-medium">{t("best.diff")}</th>
                  <th className="py-1 pl-2 text-right font-medium">{t("best.allTime")}</th>
                </tr>
              </thead>
              <tbody>
                {TABLE_DURATIONS.map((d) => {
                  const c = at(cmp.currentCurve, d), p = at(cmp.previousCurve, d), a = at(best.allTime, d);
                  const diff = c && p ? c.paceSecPerKm - p.paceSecPerKm : null;
                  const pb = c && a && c.paceSecPerKm <= a.paceSecPerKm;
                  return (
                    <tr key={d} className="border-b border-border last:border-0">
                      <td className="py-1 pr-2">{durationLabel(d)}</td>
                      <td className="px-2 py-1 text-right font-medium">
                        {c ? <Link className={LINK} to={runPath(c.activityId, `t${c.durationS}`)} title={fmtDay(c.date)}>{paceOnly(fmt, c.paceSecPerKm)}</Link> : "–"}
                      </td>
                      <td className="px-2 py-1 text-right">{p ? paceOnly(fmt, p.paceSecPerKm) : "–"}</td>
                      <td className={`px-2 py-1 text-right ${diff != null && diff < 0 ? "text-success" : diff ? "text-muted-foreground" : ""}`}>{diff == null ? "–" : `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${Math.abs(diff)} s`}</td>
                      <td className="py-1 pl-2 text-right">{pb ? <Badge>{t("best.pb")}</Badge> : a ? <span className="text-muted-foreground">{paceOnly(fmt, a.paceSecPerKm)}</span> : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="py-6 text-center text-sm text-muted-foreground">{best.pending ? t("best.extracting") : t("best.empty")}</p>}
      {(gapNote || best.pending > 0) && (
        <p className="mt-2 text-xs text-muted-foreground">
          {gapNote}
          {best.pending > 0 && ` ${t("best.pending", { n: best.pending })}`}
        </p>
      )}
    </>
  );
}

export function CsBody({ cs, olderTest, thresholdPace }: { cs: CsView; olderTest: CsTest | null; thresholdPace: number | null | undefined }) {
  const fmt = useFmt();
  const since = cs.before ? cs.paceSecPerKm - cs.before.paceSecPerKm : null;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge>{cs.source === "auto" ? t("cs.auto") : t("cs.fromTest")}</Badge>
      </div>
      {/* Two columns: the card sits in half the page on Utveckling, where four paces side by side collide. */}
      <div className="grid grid-cols-2 gap-4">
        <Stat label={t("cs.title")} value={fmt.pace(cs.paceSecPerKm)} sub={`D′ ${Math.round(cs.dPrimeM)} m`} />
        <Stat label={t("cs.firstThreshold")} value={fmt.pace(cs.zones.firstThreshold.pace)} sub={`${paceOnly(fmt, cs.zones.firstThreshold.paceFast)}–${paceOnly(fmt, cs.zones.firstThreshold.paceSlow)}`} />
        <Stat label={t("cs.window")} value={<span className="whitespace-nowrap">{paceOnly(fmt, cs.zones.firstThreshold.pace)}<span className="mx-0.5 text-muted-foreground">→</span>{paceOnly(fmt, cs.zones.cs)}</span>} sub={t("cs.windowSub")} />
        {cs.before
          ? <Stat label={t("cs.before")} value={fmt.pace(cs.before.paceSecPerKm)} sub={since ? t("cs.sinceThen", { s: `${since < 0 ? "−" : "+"}${Math.abs(since)}` }) : t("cs.unchanged")} />
          : cs.testDate && <Stat label={t("cs.tested")} value={fmtDay(cs.testDate, { day: "numeric", month: "short" })} sub={t("cs.testWins")} />}
      </div>
      {cs.source === "auto" && cs.auto && (
        <div className="mt-3 rounded-md bg-muted p-3 text-sm">
          <div className="font-medium">{t("cs.fromEfforts", { n: cs.auto.efforts.length })}</div>
          <ul className="mt-1 space-y-0.5">
            {cs.auto.efforts.map((e) => (
              <li key={e.durationS}>
                {durationLabel(e.durationS)} · {fmt.pace(e.paceSecPerKm)} · <Link className={LINK} to={runPath(e.activityId, `t${e.durationS}`)}>{fmtDay(e.date)}</Link>
              </li>
            ))}
          </ul>
          {cs.auto.dPrimeM < LOW_D_PRIME_M && <div className="mt-1 text-xs text-warning">{t("cs.lowDPrime", { d: Math.round(cs.auto.dPrimeM), min: LOW_D_PRIME_M })}</div>}
          <div className="mt-1 text-xs text-muted-foreground">{cs.auto.r2 != null ? t("cs.fit", { r2: cs.auto.r2.toLocaleString(locale, { minimumFractionDigits: 3 }) }) : null} {t("cs.hardEfforts")}</div>
        </div>
      )}
      {cs.source === "test" && cs.auto && (
        <p className="mt-3 text-sm text-muted-foreground">{t("cs.autoWouldBe", { pace: fmt.pace(cs.auto.paceSecPerKm), date: fmtDay(cs.auto.newest, { day: "numeric", month: "short" }) })}</p>
      )}
      {olderTest && (
        <p className="mt-3 text-sm text-muted-foreground">{t("cs.olderTest", { date: fmtDay(olderTest.date, { day: "numeric", month: "short" }), pace: fmt.pace(olderTest.paceSecPerKm) })} <Link className="text-primary hover:underline" to="/settings/zones#critical-speed">{t("cs.addTest")}</Link></p>
      )}
      <p className={`mt-3 text-sm ${cs.comparison?.status === "above_cs" ? "text-warning" : "text-muted-foreground"}`}>
        {!cs.comparison
          ? t("cs.noThreshold")
          : cs.comparison.status === "above_cs"
            ? t("cs.aboveCs", { pace: fmt.pace(thresholdPace), s: Math.abs(cs.comparison.gapSecPerKm) })
            : cs.comparison.gapSecPerKm <= 0 ? t("cs.aboutCs") : t("cs.belowCs", { s: cs.comparison.gapSecPerKm })}
      </p>
    </>
  );
}

export function PredictionBody({ pred, goalSeconds, distanceKm }: { pred: RacePredictionData; goalSeconds: number | null; distanceKm: number }) {
  const fmt = useFmt();
  const cur = pred.current;
  const perKm = (s: number) => s / distanceKm;
  const ms = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
  // The line starts at the first week with a prediction.
  const first = pred.history.findIndex((h) => h.seconds != null);
  const hist = first < 0 ? [] : pred.history.slice(first);
  const series: LineSeries[] = [
    { key: "fartlek", label: t("pred.fartlek"), color: "var(--chart-1)", dots: true, points: hist.map((h) => ({ x: ms(h.date), y: h.seconds })) },
  ];
  /** Axis labels to the minute: 1:48 for a half, 19:30 for a 5 km. */
  const axis = (v: number) => (v >= 3600 ? `${Math.floor(v / 3600)}:${String(Math.round((v % 3600) / 60)).padStart(2, "0")}` : fmtClock(Math.round(v / 30) * 30));
  const gap = cur && goalSeconds ? cur.seconds - goalSeconds : null;
  return (
    <div className="mt-2 space-y-3">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label={t("pred.prediction")} value={cur ? fmtClock(cur.seconds) : "–"} sub={cur ? fmt.pace(perKm(cur.seconds)) : t("pred.noData")} />
        {goalSeconds != null && <Stat label={t("pred.goal")} value={fmtClock(goalSeconds)} sub={fmt.pace(perKm(goalSeconds))} />}
        {gap != null && <Stat label={gap > 0 ? t("pred.toGoal") : t("pred.underGoal")} value={fmtClock(Math.abs(gap))} sub={pred.trendPerWeek ? t("pred.perWeek", { s: `${pred.trendPerWeek < 0 ? "−" : "+"}${Math.abs(pred.trendPerWeek)}` }) : undefined} />}
        {pred.training.weeklyKm != null && <Stat label={t("pred.volume")} value={fmt.dist(pred.training.weeklyKm)} sub={t("pred.volumeSub")} />}
      </div>
      {hist.filter((h) => h.seconds != null).length > 1 && (
        <LineChart height={180} invert xFormat={(x) => new Date(x).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" })} yFormat={axis}
          refLines={goalSeconds ? [{ y: goalSeconds, label: t("races.goal", { time: fmtClock(goalSeconds) }) }] : []} series={series} />
      )}
      {cur?.estimates && <Estimates estimates={cur.estimates} chosen={cur.seconds} />}
      {cur && (
        <p className="text-xs text-muted-foreground">
          {cur.model === "cs" ? t("pred.modelCs")
            : cur.model === "marathon" ? t("pred.modelMarathon")
            : cur.model === "between" ? t("pred.modelBetween")
            : cur.from ? t("pred.modelRiegel", { duration: durationLabel(cur.from.durationS), km: (cur.from.distanceM / 1000).toLocaleString(locale, { maximumFractionDigits: 2 }), date: fmtDay(cur.from.date, { day: "numeric", month: "short" }) }) : null}
        </p>
      )}
    </div>
  );
}

/** The marathon's estimates, each with what it rests on, so the median can be checked by hand. */
function Estimates({ estimates, chosen }: { estimates: Estimate[]; chosen: number }) {
  const fmt = useFmt();
  const detail = (e: Estimate) => {
    if (e.model === "vickers") return t("pred.est.vickers", { km: fmt.dist(e.weeklyKm) });
    if (e.model === "durability") return t("pred.est.durability", { ratio: e.ratio.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), group: t(`pred.group.${e.group}`), pct: { low: 88, moderate: 86, high: 82 }[e.group], n: e.longRuns });
    return t("pred.est.tanda", { km: fmt.dist(e.weeklyKm), pace: fmt.pace(e.meanPaceSecPerKm) }) + (e.outsideValidated ? ` ${t("pred.est.tandaOutside")}` : "");
  };
  return (
    <div className="rounded-md bg-muted p-3 text-sm">
      <div className="font-medium">{t("pred.estimates", { time: fmtClock(chosen) })}</div>
      <ul className="mt-1 space-y-1">
        {estimates.map((e) => (
          <li key={e.model}>
            <span className="font-medium tabular-nums">{fmtClock(e.seconds)}</span> · {t(`pred.est.${e.model}.name`)}
            <div className="text-xs text-muted-foreground">{detail(e)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Garmin's running VO2max: the latest value, its change over 8 weeks and a year's trend. */
export function Vo2maxBody({ data, chart }: { data: Vo2maxData; chart?: Pick<LineChartProps, "xDomain" | "xBands" | "xLines" | "xFormat"> }) {
  if (!data.latest) return <p className="py-6 text-center text-sm text-muted-foreground">{t("vo2.empty")}</p>;
  const ms = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
  const c = data.change8w;
  return (
    <>
      <div className="mb-2 flex items-end gap-6">
        <Stat label={t("vo2.latest")} value={data.latest.value.toLocaleString(locale, { maximumFractionDigits: 1 })} sub={fmtDay(data.latest.date, { day: "numeric", month: "short" })} />
        {c != null && <Stat label={t("vo2.change")} value={`${c > 0 ? "+" : c < 0 ? "−" : "±"}${Math.abs(c).toLocaleString(locale, { maximumFractionDigits: 1 })}`} sub={t("vo2.changeSub")} />}
      </div>
      {data.points.length > 1 && (
        <LineChart height={140} directLabels={false} xFormat={(x) => new Date(x).toLocaleDateString(locale, { month: "short", timeZone: "UTC" })} {...chart} yFormat={(v) => v.toLocaleString(locale, { maximumFractionDigits: 1 })}
          series={[{ key: "vo2", label: "VO2max", color: "var(--chart-1)", points: data.points.map((p) => ({ x: ms(p.date), y: p.value })) }]} />
      )}
    </>
  );
}
