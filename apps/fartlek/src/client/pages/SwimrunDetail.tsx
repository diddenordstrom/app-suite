import type { ReactNode } from "react";
import { Card, CardTitle } from "../ui";
import { SportIcon } from "../sport";
import { PlannedPart, DetailNote } from "../sportdetail";
import { useFmt } from "../prefs";
import { t } from "../i18n";
import type { ActivityDetail } from "../types";
import { segmentSums } from "@/shared/swimrun";
import { fmtDuration } from "@/shared/format";
import type { Segment } from "@/shared/types";

/*
 * A done swimrun (docs/decisions/fartlek-swimrun.md): the totals of each sport and of the change overs, how the load splits, and
 * the legs in the order they were done. A file whose legs couldn't be read says so.
 */
export function SwimrunDetail({ data, reload, log }: { data: ActivityDetail; reload: () => void; log: ReactNode }) {
  const fmt = useFmt(), a = data.activity, segments = a.segments ?? null, load = data.swimrun?.load ?? null, m = data.metrics.load;
  const sums = segments ? segmentSums(segments, a.durationS) : null;
  const pace = (s: Segment) => {
    if (s.sport === "transition" || !(s.distanceM > 0) || !(s.durationS > 0)) return "–";
    return s.sport === "run" ? fmt.pace((s.durationS * 1000) / s.distanceM) : fmt.pace100((s.durationS * 100) / s.distanceM);
  };
  const far = (s: Pick<Segment, "sport" | "distanceM">) => (s.sport === "run" ? fmt.dist(s.distanceM / 1000, 2) : s.sport === "swim" ? fmt.metres(s.distanceM) : "–");
  const name = (s: Segment["sport"]) => (s === "transition" ? t("swimrun.act.transition") : t(`swimrun.act.${s}`));
  const stat = (label: string, value: string, sub?: string) => (
    <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-2xl leading-7 font-bold tabular-nums">{value}</dd>{sub && <dd className="text-xs text-muted-foreground tabular-nums">{sub}</dd>}</div>
  );
  return (
    <>
      <DetailNote data={data} onChange={reload} />
      <Card className="space-y-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {stat(t("swimrun.act.run"), sums ? fmt.dist(sums.runM / 1000, 2) : "–", sums ? fmtDuration(sums.runS) : undefined)}
          {stat(t("swimrun.act.swim"), sums ? fmt.metres(sums.swimM) : "–", sums ? fmtDuration(sums.swimS) : undefined)}
          {stat(t("swimrun.act.transitions"), sums ? fmtDuration(sums.transitionS) : "–")}
          {stat(t("stat.time"), fmtDuration(a.durationS), a.avgHr ? `${Math.round(a.avgHr)} bpm` : undefined)}
          {stat(t("load.title"), String(m.load), load ? `${t("swimrun.act.run")} ${load.run} · ${t("swimrun.act.swim")} ${load.swim}` : undefined)}
        </dl>
        {(!segments || load?.estimated) && (
          <div className="space-y-1 border-t border-border pt-3 text-sm">
            {!segments && <p>{t("swimrun.act.unread")}</p>}
            {load?.estimated && <p className="text-muted-foreground">{t("swimrun.act.estimated")}</p>}
          </div>
        )}
      </Card>
      {segments && (
        <Card>
          <CardTitle>{t("swimrun.act.legs")}</CardTitle>
          <ol className="divide-y divide-border">
            {segments.map((s, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5 text-sm first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-center gap-2 font-medium">
                  {s.sport === "transition" ? <span aria-hidden className="size-4 shrink-0" /> : <SportIcon sport={s.sport} className="size-4" />}
                  <span className={s.sport === "transition" ? "font-normal text-muted-foreground" : undefined}>{name(s.sport)}{s.sport !== "transition" && <span className="tabular-nums"> {far(s)}</span>}</span>
                </div>
                <div className="text-right font-semibold tabular-nums">{fmtDuration(s.durationS)}</div>
                {s.sport !== "transition" && (
                  <div className="col-span-2 pl-6 text-xs tabular-nums text-muted-foreground">
                    {[pace(s), s.avgHr ? `${Math.round(s.avgHr)} bpm` : null, load ? t("load.badge", { load: load.legs[i] ?? 0 }) : null].filter((x) => x && x !== "–").join(" · ")}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}
      <PlannedPart data={data} onChange={reload} />
      {log}
    </>
  );
}
