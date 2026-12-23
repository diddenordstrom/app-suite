import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, CardTitle, cn, LiftCard, LineChart, SegmentedControl, Stat, type LineSeries } from "./ui";
import { fmtDay } from "./bits";
import { useApi } from "./http";
import { useFmt, useSettings } from "./prefs";
import { locale, t } from "./i18n";
import { durationLabel } from "./perf";
import { sportSettingsPath } from "./sportdetail";
import { activityPath } from "./transitions";
import { fmtNum } from "@/shared/format";
import { believableCp, type BikeCurveData, type PowerCurveSide } from "@/shared/sportpage";
import { ftpFromTest } from "@/shared/sporttest";

/** The rows shown before "Visa alla längder". */
const KEY_DURATIONS = [60, 300, 1200, 3600];
/** A best 20 minutes has to say this much more than the FTP in use before it is worth a line, W. */
const FTP_OFF = 3;

/** Utveckling's power curve for the bike. Only with cycling on and a ride with power. */
export function BikeCurveCard() {
  const { settings } = useSettings();
  const { data } = useApi<BikeCurveData>(settings.sports.includes("bike") ? "/sports/power-curve" : null);
  const { hash } = useLocation(), shown = !!data?.rides;
  // The page scrolls to a link's card when its own data is in; this card comes after.
  useEffect(() => { if (shown && hash === "#bike-power") document.getElementById("bike-power")?.scrollIntoView({ block: "start" }); }, [shown, hash]);
  if (!data || !data.rides || data.allTime.curve.length < 2) return null;
  return (
    <LiftCard id="bike-power" className="flex scroll-mt-4 flex-col gap-3" title={t("tri.activities.curve.title")} info={t("tri.activities.curve.info")}>
      {({ lifted, infoButton, infoText }) => <>
        <CardTitle className={cn("mb-0", lifted && "pr-10")}><span className="flex items-center gap-1">{t("tri.activities.curve.title")}{infoButton}</span></CardTitle>
        <BikeCurveBody data={data} perKg={settings.power.perKg} />
        {infoText}
      </>}
    </LiftCard>
  );
}

export function BikeCurveBody({ data, perKg }: { data: BikeCurveData; perKg: boolean }) {
  const fmt = useFmt();
  const [unit, setUnit] = useState<"w" | "kg">("w"), [all, setAll] = useState(false);
  const canKg = perKg && data.kg != null, kg = canKg && unit === "kg";
  type Effort = PowerCurveSide["curve"][number];
  const val = (e: Effort) => (kg ? e.wPerKg : e.watts), num = (v: number) => (kg ? fmtNum(v, 1, 2, locale) : String(Math.round(v)));
  const show = (e: Effort | undefined) => { const v = e && val(e); return v == null ? "–" : `${num(v)}\u00a0${kg ? "W/kg" : "W"}`; };
  const pts = (c: Effort[]) => c.flatMap((e) => { const y = val(e); return y == null ? [] : [{ x: Math.log(e.durationS), y }]; });
  const series: LineSeries[] = [
    { key: "all", label: t("power.trend.allTime"), color: "var(--period-before)", points: pts(data.allTime.curve) },
    { key: "recent", label: t("tri.activities.curve.recent"), color: "var(--sport-bike)", dots: true, points: pts(data.recent.curve) },
  ];
  // Critical power of the last 90 days, only when the efforts behind it can carry it.
  const cp = data.recent.cp, check = believableCp(cp), ftpLine = kg ? data.ftpPerKg : data.ftp;
  const best20 = data.recent.curve.find((e) => e.durationS === 1200), test20 = best20 ? ftpFromTest(best20.watts) : null, from20 = test20 && "ftp" in test20 ? test20.ftp : null;
  const at = (c: Effort[], s: number) => c.find((e) => e.durationS === s);
  const durations = data.allTime.curve.map((e) => e.durationS).filter((d) => all || KEY_DURATIONS.includes(d));
  const link = (e: Effort | undefined) => (e ? <Link className="hover:underline" title={fmtDay(e.date)} to={`${activityPath(e.activityId)}?hl=p${e.durationS}`}>{show(e)}</Link> : "–");
  return (
    <div className="flex flex-col gap-4">
      {canKg && <SegmentedControl aria-label={t("tri.activities.curve.unit")} className="self-start" value={unit} onChange={setUnit} options={[{ value: "w", label: "W" }, { value: "kg", label: "W/kg" }]} />}
      {check.ok && cp && (
        <div className="grid grid-cols-2 gap-4">
          <Stat label={t("power.trend.cp")} value={kg && cp.wPerKg != null ? `${fmtNum(cp.wPerKg, 1, 2, locale)} W/kg` : fmt.watts(cp.cp)} sub={t("tri.activities.curve.cpSub", { n: cp.efforts.length })} />
          <Stat label="W′" value={`${fmtNum(cp.wPrimeJ / 1000, 0, 1, locale)} kJ`} sub={t("tri.activities.curve.wPrime")} />
        </div>
      )}
      <LineChart height={190} xFormat={(x) => durationLabel(Math.exp(x))} yFormat={num} legend series={series}
        refLines={ftpLine ? [{ y: ftpLine, label: `FTP ${num(ftpLine)}` }] : []} />
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">{t("tri.activities.curve.title")}</caption>
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground [&>th]:py-1.5 [&>th]:pl-2 [&>th]:text-right [&>th]:font-medium">
            <th scope="col" className="!pl-0 !text-left">{t("best.duration")}</th><th scope="col">{t("tri.activities.curve.recent")}</th><th scope="col">{t("power.trend.allTime")}</th>
          </tr>
        </thead>
        <tbody>
          {durations.map((d) => (
            <tr key={d} className="border-b border-border/50 last:border-0 [&>td]:py-2.5 [&>td]:pl-2 [&>td]:text-right">
              <th scope="row" className="py-2.5 text-left font-normal text-muted-foreground">{durationLabel(d)}</th>
              <td className="font-semibold">{link(at(data.recent.curve, d))}</td><td>{link(at(data.allTime.curve, d))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button variant="ghost" className="h-11 self-start px-2 text-sm" aria-expanded={all} onClick={() => setAll((x) => !x)}>{t(all ? "tri.activities.curve.fewer" : "tri.activities.curve.every")}</Button>
      {!check.ok && <p className="text-sm text-muted-foreground">{t(`tri.activities.curve.no.${check.reason}`, {
        short: fmt.watts(cp?.efforts.find((e) => e.durationS === Math.min(...cp.efforts.map((x) => x.durationS)))?.watts), long: fmt.watts(cp?.efforts.find((e) => e.durationS === Math.max(...cp.efforts.map((x) => x.durationS)))?.watts),
        a: Math.round(Math.min(...(cp?.efforts ?? []).map((e) => e.durationS)) / 60), b: Math.round(Math.max(...(cp?.efforts ?? []).map((e) => e.durationS)) / 60),
      })}</p>}
      {best20 && from20 && (data.ftp == null || from20 >= data.ftp + FTP_OFF) && <p className="text-sm text-muted-foreground">
        {t(data.ftp == null ? "tri.activities.curve.ftpNone" : "tri.activities.curve.ftpLow", { best: fmt.watts(best20.watts), ftp: fmt.watts(from20), now: fmt.watts(data.ftp) })}{" "}
        <Link className="inline-block py-2 text-primary hover:underline" to={sportSettingsPath("bike")}>{t("tri.activities.curve.toFtp")}</Link></p>}
    </div>
  );
}
