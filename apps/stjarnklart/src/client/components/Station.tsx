import { CLEAR, type Night } from "@/shared/night";
import { type Pass } from "@/shared/station";
import { clock, height, windIn } from "../format";
import { t } from "../i18n";

/** When it comes, where to look, and whether there will be clouds in the way (only known for tonight). */
export function PassLine({ p, night }: { p: Pass; night?: Night }) {
  const step = night?.steps[Math.round((p.top.t - night.steps[0]!.t) / 900_000)], cloudy = step?.cloud != null && step.cloud > CLEAR;
  const to = windIn(p.to.az), from = windIn(p.from.az);
  return (
    <>
      <b className="block font-semibold">{t("station.when", { at: clock(p.from.t), min: Math.max(1, Math.round((p.to.t - p.from.t) / 60_000)) })}</b>
      <span className="text-muted-foreground">{t("station.way", { from, to, height: height(p.top.alt) })}{p.fades && ` ${t("station.fades", { to })}`}{cloudy && ` ${t("station.cloudy")}`}</span>
    </>
  );
}
