import { useEffect, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Card, CardTitle, InfoTip, Stat } from "../ui";
import { Curves } from "../curves";
import { useFmt, useSettings } from "../prefs";
import { locale, t } from "../i18n";
import { durationLabel } from "../perf";
import { stepBands } from "../stepresults";
import { BrickRow, DetailNote, HeadCard, HrZones, PlannedPart, risingLabel, ThresholdOffer, ZoneBars } from "../sportdetail";
import type { ActivityDetail } from "../types";
import { fmtDuration, fmtNum, fmtPlanMin, toUserDist } from "@/shared/format";
import type { SportDetail } from "@/shared/sportpage";

/**
 * A ride's page (docs/decisions/fartlek-triathlon.md): watts first, against the FTP of the day, with everything the file didn't have
 * left out. `log` is the log every activity has.
 */
export function RideDetail({ data, detail, reload, log }: { data: ActivityDetail; detail: SportDetail & { ride: NonNullable<SportDetail["ride"]> }; reload: () => Promise<void>; log: ReactNode }) {
  const fmt = useFmt(), { settings } = useSettings();
  const a = data.activity, r = detail.ride, ftp = detail.threshold?.ftp ?? null;
  const power = a.avgPower != null, np = a.normPower ?? a.avgPower;
  const imperial = fmt.units === "imperial";
  const speed = (km: number, s: number) => `${fmtNum(toUserDist(km, fmt.units) / (s / 3600), 1, 1, locale)} ${imperial ? "mph" : "km/h"}`;
  const climb = (m: number) => `${Math.round(imperial ? m * 3.28084 : m)} ${imperial ? "ft" : "m"}`;

  // ?hl=p1200 marks the best 20 minutes in the curves, as a run's best efforts are marked.
  const [params] = useSearchParams(), hl = params.get("hl");
  const mark = r.efforts.find((e) => hl === `p${e.durationS}`) ?? null;
  const curves = useRef<HTMLDivElement>(null);
  const marked = mark?.durationS;
  useEffect(() => { if (marked) curves.current?.scrollIntoView({ block: "start" }); }, [marked]);
  const steps = data.planned?.match, stepList = steps?.ok ? steps.steps.filter((s) => s.flat.role === "work" && s.startS != null && s.endS != null) : [];
  const bands = [...stepBands(steps).map((b, i) => ({ ...b, pace: null, watts: stepList[i]?.judge === "power" ? stepList[i].target.watts ?? null : null })), ...(mark ? [{ from: mark.startS, to: mark.startS + mark.durationS, pace: null, highlight: true }] : [])];

  return (
    <>
      <HeadCard data={data} detail={detail} offer={!power ? (data.metrics.load.method === "hrTSS" && data.detailStatus === "done" ? t("tri.activities.noPower") : null) : !ftp ? <ThresholdOffer sport="bike" /> : null}>
        <Stat label={t("stat.time")} value={fmtPlanMin(a.durationS / 60)} />
        {a.distanceM > 0 && <Stat label={t("stat.distance")} value={fmt.dist(a.distanceM / 1000, 1)}
          sub={[speed(a.distanceM / 1000, a.durationS), a.elevationGain ? t("activity.elevSub", { elev: climb(a.elevationGain) }) : null].filter(Boolean).join(" · ")} />}
        {power && <Stat label={t("tri.activities.np")} info={t("tri.activities.npInfo")} value={fmt.watts(np)} sub={ftp ? t("tri.activities.ofFtp", { pct: Math.round((np! / ftp) * 100) }) : undefined} />}
        {power && <Stat label={t("tri.activities.avgPower")} value={fmt.watts(a.avgPower)} sub={r.maxPower ? t("tri.activities.max", { v: fmt.watts(r.maxPower) }) : undefined} />}
        {a.avgHr && <Stat label={t("stat.avgHr")} value={Math.round(a.avgHr)} sub={a.maxHr ? t("tri.activities.max", { v: Math.round(a.maxHr) }) : undefined} />}
        {r.rpm != null && <Stat label={t("stat.cadence")} value={r.rpm} sub={t("tri.activities.rpmSub")} />}
        <Stat label={t("load.title")} value={data.metrics.load.load} />
      </HeadCard>

      <DetailNote data={data} onChange={reload} />
      {data.brick && <BrickRow brick={data.brick} />}
      <PlannedPart data={data} onChange={reload} />

      {data.series.length > 0 && (
        <Card ref={curves} className="scroll-mt-4">
          <CardTitle>{t("activity.curves")}</CardTitle>
          {mark && <p className="mb-2 text-sm">{t("tri.activities.marked", { name: durationLabel(mark.durationS), watts: fmt.watts(mark.watts), at: fmtDuration(mark.startS) })}</p>}
          <Curves sport="bike" series={data.series} bands={bands} />
        </Card>
      )}

      <div className="grid gap-4 empty:hidden lg:grid-cols-2">
        {r.power && <ZoneBars title={t("tri.activities.zones.power")} secs={r.power.secs} label={risingLabel(r.power.bounds)} note={ftp && !settings.sportZones.bikePower ? t("tri.activities.powerFrom", { ftp: fmt.watts(ftp) }) : t("tri.activities.powerOwn")} />}
        <HrZones detail={detail} />
      </div>

      {r.efforts.length > 0 && (
        <Card>
          <CardTitle><span className="flex items-center gap-1">{t("tri.activities.best")}<InfoTip label={t("tri.activities.best")}>{t("tri.activities.bestInfo")}</InfoTip></span></CardTitle>
          <ul className="divide-y divide-border text-sm tabular-nums">
            {r.efforts.map((e) => (
              <li key={e.durationS}>
                <Link to={`?hl=p${e.durationS}`} replace preventScrollReset aria-current={mark === e || undefined} className="flex min-h-11 items-center gap-3 hover:underline">
                  <span className="w-16 text-muted-foreground">{durationLabel(e.durationS)}</span>
                  <span className="font-semibold">{fmt.watts(e.watts)}</span>
                  {ftp && <span className="whitespace-nowrap text-xs text-muted-foreground">{t("tri.activities.ofFtp", { pct: Math.round((e.watts / ftp) * 100) })}</span>}
                  {e.best && <Badge className="ml-auto whitespace-nowrap">{t(`tri.activities.best.${e.best}`)}</Badge>}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{t("tri.activities.bestHint")} <Link to="/stats#bike-power" className="text-primary underline">{t("tri.activities.toCurve")}</Link></p>
        </Card>
      )}

      {data.laps.length > 1 && <RideLaps data={data} speed={speed} climb={climb} />}
      {log}
    </>
  );
}

function RideLaps({ data, speed, climb }: { data: ActivityDetail; speed: (km: number, s: number) => string; climb: (m: number) => string }) {
  const fmt = useFmt(), { laps } = data;
  const has = (f: (l: (typeof laps)[number]) => unknown) => laps.some((l) => f(l) != null && f(l) !== 0);
  const km = has((l) => l.distanceM), watts = has((l) => l.avgPower), np = has((l) => l.normPower), rpm = has((l) => l.cadence), up = has((l) => l.elevGain);
  const unit = speed(1, 3600).split(" ")[1], bare = (s: string) => s.split(" ")[0];
  // On a phone what matters most stays: time, watts and heart rate, with speed for a ride without power.
  const wide = "hidden sm:table-cell";
  return (
    <Card className="overflow-x-auto">
      <CardTitle>{t("activity.laps")}</CardTitle>
      <table className="w-full text-sm tabular-nums">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr className="[&>th]:py-1.5 [&>th]:pl-3 [&>th]:text-right [&>th]:font-medium [&>th]:whitespace-nowrap">
            <th className="!pl-0 !text-left">#</th>
            {km && <th>{t("stat.distance")} <span className="font-normal">({fmt.unit})</span></th>}
            <th>{t("stat.time")}</th>
            {watts && <th>{t("tri.activities.col.watts")}</th>}
            {np && <th className={wide}>{t("tri.activities.col.np")}</th>}
            <th>{t("stat.hr")}</th>
            {rpm && <th className={wide}>{t("tri.activities.rpm")}</th>}
            {km && <th className={watts ? wide : undefined}>{unit}</th>}
            {up && <th className={wide}>{t("tri.activities.col.climb")}</th>}
          </tr>
        </thead>
        <tbody>
          {laps.map((l) => (
            <tr key={l.index} className="border-b border-border/50 last:border-0 [&>td]:py-2 [&>td]:pl-3 [&>td]:text-right [&>td]:whitespace-nowrap">
              <td className="!pl-0 !text-left text-muted-foreground">{l.index + 1}</td>
              {km && <td>{l.distanceM ? fmtNum(toUserDist(l.distanceM / 1000, fmt.units), 1, 1, locale) : "–"}</td>}
              <td>{fmtDuration(l.durationS)}</td>
              {watts && <td className="font-semibold">{l.avgPower ?? "–"}</td>}
              {np && <td className={wide}>{l.normPower ?? "–"}</td>}
              <td>{l.avgHr ? Math.round(l.avgHr) : "–"}</td>
              {rpm && <td className={wide}>{l.cadence || "–"}</td>}
              {km && <td className={watts ? wide : undefined}>{l.distanceM && l.durationS ? bare(speed(l.distanceM / 1000, l.durationS)) : "–"}</td>}
              {up && <td className={wide}>{l.elevGain != null ? `+${climb(l.elevGain)}` : "–"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
