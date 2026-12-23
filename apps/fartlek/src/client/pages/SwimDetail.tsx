import { useMemo, type ReactNode } from "react";
import { Badge, Card, CardTitle, cn, LineChart, Stat } from "../ui";
import { Curves } from "../curves";
import { useFmt, useSettings } from "../prefs";
import { t } from "../i18n";
import { BrickRow, DetailNote, HeadCard, HrZones, PlannedPart, ThresholdOffer, ZoneBars } from "../sportdetail";
import type { ActivityDetail } from "../types";
import { fmtDuration, fmtPace100, fmtPlanMin } from "@/shared/format";
import { bare100 } from "../sportzones";
import { groupSets, swimBandOf, type SportDetail, type SwimSetGroup } from "@/shared/sportpage";

type Swim = NonNullable<SportDetail["swim"]>;

/**
 * A swim's page (docs/decisions/fartlek-triathlon.md): swimming and resting told apart, the sets read from the rests at the wall and set
 * against CSS. Open water shows its pace as uncertain and judges nothing by it. `log` is the log every activity has.
 */
export function SwimDetail({ data, detail, reload, log }: { data: ActivityDetail; detail: SportDetail & { swim: Swim }; reload: () => Promise<void>; log: ReactNode }) {
  const fmt = useFmt(), { settings } = useSettings();
  const a = data.activity, s = detail.swim, css = detail.threshold?.css ?? null;
  const swum = a.swimS && !s.open ? a.swimS : null, rest = swum != null ? Math.max(0, a.durationS - swum) : null;
  const pace = a.distanceM > 0 ? (swum ?? a.durationS) / (a.distanceM / 100) : null;
  const far = fmt.metres(a.distanceM), about = (v: string) => (s.open ? t("tri.activities.about", { v }) : v);
  const pool = s.poolM == null ? null : t("tri.activities.pool", { size: s.unit === "yd" ? `${Math.round(s.poolM / 0.9144)} yd` : fmt.metres(s.poolM) });
  const zoneLabel = (b: readonly number[]) => (i: number) => (i === 0 ? `≥ ${bare100(b[0])}` : i === 4 ? `< ${bare100(b[3])}` : `${bare100(b[i])}–${bare100(b[i - 1])}`);
  const paceSub = s.open ? t("tri.activities.gps") : swum == null && a.distanceM > 0 ? t("tri.activities.restIn") : css && pace ? cssOff(pace - css) : undefined;

  return (
    <>
      <HeadCard data={data} detail={detail} offer={!css && !s.open ? <ThresholdOffer sport="swim" /> : null}>
        {a.distanceM > 0 && <Stat label={t("stat.distance")} value={about(far)} sub={pool ?? undefined} />}
        <Stat label={t(swum != null ? "tri.activities.swum" : "stat.time")} value={fmtPlanMin((swum ?? a.durationS) / 60)} sub={swum != null && rest! > 0 ? t("tri.activities.ofTotal", { time: fmtPlanMin(a.durationS / 60) }) : undefined} />
        {pace != null && <Stat label={t("stat.pace")} value={about(fmt.pace100(pace))} sub={paceSub} />}
        {a.avgHr && <Stat label={t("stat.avgHr")} value={Math.round(a.avgHr)} sub={a.maxHr ? t("tri.activities.max", { v: Math.round(a.maxHr) }) : undefined} />}
        {s.swolf != null && <Stat label="SWOLF" info={t("tri.activities.swolfInfo")} value={s.swolf} sub={t("tri.activities.strokes", { n: s.strokes! })} />}
        <Stat label={t("load.title")} value={data.metrics.load.load} />
      </HeadCard>
      {s.open && <p className="text-sm text-muted-foreground">{t("tri.activities.openWater")}</p>}

      <DetailNote data={data} onChange={reload} />
      {data.brick && <BrickRow brick={data.brick} />}
      <PlannedPart data={data} onChange={reload} />

      {rest != null && rest > 0 && <SwumAndRest swum={swum!} rest={rest} />}
      {s.sets.length > (s.open ? 1 : 0) && <Sets swim={s} css={css} />}
      {s.lengths.length > 1 && <Lengths swim={s} css={css} />}

      <div className="grid gap-4 empty:hidden lg:grid-cols-2">
        {s.pace && <ZoneBars title={t("tri.activities.zones.pace")} secs={s.pace.secs} label={zoneLabel(s.pace.bounds!)} note={css && !settings.sportZones.swimPace ? t("tri.activities.paceFrom", { css: fmt.pace100(css) }) : t("tri.activities.paceOwn")} />}
        <HrZones detail={detail} />
      </div>

      {data.series.some((p) => p.hr != null) && (
        <Card>
          <CardTitle>{t("activity.curves")}</CardTitle>
          <Curves sport="swim" series={data.series} />
        </Card>
      )}
      {log}
    </>
  );
}

/** "3 s långsammare än CSS": a distance, not a verdict. */
function cssOff(d: number): string {
  const n = Math.round(d);
  return n === 0 ? t("tri.activities.atCss") : t(n > 0 ? "tri.activities.slowerCss" : "tri.activities.fasterCss", { n: Math.abs(n) });
}

function SwumAndRest({ swum, rest }: { swum: number; rest: number }) {
  const share = (swum / (swum + rest)) * 100;
  return (
    <Card>
      <CardTitle>{t("tri.activities.swumRest")}</CardTitle>
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded">
        <div style={{ width: `${share}%`, background: "var(--sport-swim)" }} /><div className="flex-1" style={{ background: "var(--sport-swim-soft)" }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm tabular-nums">
        <span>{t("tri.activities.swumLine", { time: fmtDuration(swum), pct: Math.round(share) })}</span>
        <span className="text-muted-foreground">{t("tri.activities.restLine", { time: fmtDuration(rest) })}</span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("tri.activities.swumRestHint")}</p>
    </Card>
  );
}

/** The sets, those of the same length in a row together: what a swimmer writes on the board. */
function Sets({ swim, css }: { swim: Swim; css: number | null }) {
  const fmt = useFmt(), rows = useMemo(() => (swim.open ? swim.sets.map((x) => groupSets([x])[0]) : groupSets(swim.sets)), [swim]);
  const b = swim.bands;
  const name = (g: SwimSetGroup) => `${g.sets.length > 1 ? `${g.sets.length} × ` : ""}${swim.open ? t("tri.activities.about", { v: fmt.metres(g.metres) }) : fmt.metres(g.metres)}`;
  const stroke = (g: SwimSetGroup) => (g.drill ? null : g.stroke ? t(`tri.activities.stroke.${g.stroke}`) : null);
  return (
    <Card>
      <CardTitle>{t(swim.open ? "activity.laps" : "tri.activities.sets")}</CardTitle>
      <ol className="divide-y divide-border">
        {rows.map((g, i) => {
          const band = g.drill ? null : swimBandOf(g.pace100, b), paces = g.sets.map((x) => x.pace100).filter((p) => p != null);
          return (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5 text-sm first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="font-medium tabular-nums">{name(g)}{stroke(g) && <span className="font-normal text-muted-foreground"> · {stroke(g)}</span>}</div>
                <div className="text-xs tabular-nums text-muted-foreground">
                  {[g.restS ? t(g.sets.length > 1 ? "tri.activities.restBetween" : "tri.activities.restAfter", { time: restText(g.restS) }) : null, g.hr ? `${g.hr} bpm` : null].filter(Boolean).join(" · ")}
                </div>
                {g.sets.length > 1 && paces.length > 1 && <div className="text-xs tabular-nums text-muted-foreground">{t("tri.activities.each")} {paces.map((p) => bare100(p)).join(" · ")}</div>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="whitespace-nowrap font-semibold tabular-nums">{g.pace100 == null ? "–" : swim.open ? t("tri.activities.about", { v: fmt.pace100(g.pace100) }) : fmt.pace100(g.pace100)}</span>
                {g.drill ? <Badge>{t("tri.activities.drill")}</Badge> : band && <Badge className={cn(band === "threshold" && "font-semibold")}>{t(`tri.activities.band.${band}`)}</Badge>}
              </div>
            </li>
          );
        })}
      </ol>
      {b && css && <p className="mt-3 text-xs text-muted-foreground">{t("tri.activities.bandNote", { css: fmt.pace100(css), easy: bare100(b.easyFrom), fast: bare100(b.fastUnder) })}</p>}
    </Card>
  );
}

const restText = (s: number) => (s < 90 ? `${s} s` : fmtDuration(s));

/** Every length's pace; a gap where the swimmer stood at the wall. Drills on their own, as their pace says nothing about speed. */
function Lengths({ swim, css }: { swim: Swim; css: number | null }) {
  const rows = swim.lengths, drills = rows.some((r) => r.drill);
  // A null between two points breaks the line where there was a rest.
  const points = (drill: boolean) => rows.flatMap((r) => [...(r.rested ? [{ x: r.n - 0.5, y: null }] : []), { x: r.n, y: r.drill === drill ? r.pace100 : null }]);
  return (
    <Card>
      <CardTitle>{t("tri.activities.lengths", { n: rows.length })}</CardTitle>
      <LineChart height={190} invert yTime xDomain={[0.5, rows.length + 0.5]} xFormat={(x) => String(Math.min(rows.length, Math.max(1, Math.round(x))))} yFormat={bare100} legend={drills}
        refLines={css ? [{ y: css, label: "" }] : []}
        series={[
          { key: "swim", label: t("tri.sport.swim"), color: "var(--sport-swim)", dots: rows.length <= 60, points: points(false) },
          ...(drills ? [{ key: "drill", label: t("tri.activities.drills"), color: "var(--sport-gym)", dots: rows.length <= 60, points: points(true) }] : []),
        ]} />
      <p className="mt-2 text-xs text-muted-foreground">{[css && t("tri.activities.cssLine", { css: fmtPace100(css) }), t("tri.activities.lengthsHint")].filter(Boolean).join(" ")}</p>
      <div className="sr-only"><table>
        <caption>{t("tri.activities.lengths", { n: rows.length })}</caption>
        <thead><tr><th scope="col">#</th><th scope="col">{t("stat.pace")}</th><th scope="col">{t("tri.activities.strokesCol")}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.n}><th scope="row">{r.n}</th><td>{fmtPace100(r.pace100)}{r.drill ? ` ${t("tri.activities.drill")}` : ""}</td><td>{r.strokes ?? "–"}</td></tr>)}</tbody>
      </table></div>
    </Card>
  );
}
